import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import type { z } from 'zod';
import {
  companyInvoiceListQuerySchema,
  invoiceListQuerySchema,
  PAYABLE_INVOICE_STATUSES,
  type AgeingRow,
  type CreditNoteCreateInput,
  type InvoiceGenerateInput,
  type InvoiceStatus,
  type InvoiceView,
  type PageMeta,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { addDays, findPage, todayIn } from '../../core/database/query';
import { financialYearOf, SequenceService } from '../../core/database/sequence.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { LedgerService } from '../../core/finance/ledger.service';
import { OutboxService } from '../../core/outbox/outbox.service';
import { StorageService } from '../../core/storage/storage.service';
import { AssignmentsService } from '../allocation/assignments.service';
import { shiftMinutes } from '../allocation/domain/schedule';
import { CompaniesService, requireCompanyScope, siteFilterOf } from '../companies/companies.module';
import { AttendanceService } from '../execution/attendance.service';
import { JobsService } from '../jobs/jobs.module';
import { NotificationsService } from '../notifications/notifications.service';
import { QuotationsService } from '../quotations/quotations.module';
import {
  ageingBucket,
  attendanceBillingLines,
  creditNoteTax,
  withTax,
  type DraftLine,
  type PositionAttendance,
} from './domain';
import { renderInvoicePdf } from './invoice-pdf';
import {
  ALLOCATION_MODEL,
  BUSINESS_PAYMENT_MODEL,
  CREDIT_NOTE_MODEL,
  INVOICE_MODEL,
  type AllocationDoc,
  type BusinessPaymentDoc,
  type CreditNoteDoc,
  type InvoiceDoc,
} from './schemas';

const formatNo = (prefix: string, fy: string, seq: number) =>
  `${prefix}/${fy}/${String(seq).padStart(6, '0')}`;

/**
 * Invoices and credit notes (FR-INVC-01..05, FR-BIL-01..03). Numbers are gap-free per financial
 * year: the counter increments inside the issue transaction, so an aborted issue never burns one.
 * Issued invoices are immutable; corrections are credit notes; balances change only through
 * conditional increments.
 */
@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);

  constructor(
    @InjectModel(INVOICE_MODEL) private readonly invoices: Model<InvoiceDoc>,
    @InjectModel(CREDIT_NOTE_MODEL) private readonly creditNotes: Model<CreditNoteDoc>,
    @InjectModel(ALLOCATION_MODEL) private readonly allocations: Model<AllocationDoc>,
    @InjectModel(BUSINESS_PAYMENT_MODEL) private readonly payments: Model<BusinessPaymentDoc>,
    private readonly jobs: JobsService,
    private readonly companies: CompaniesService,
    private readonly quotations: QuotationsService,
    private readonly attendance: AttendanceService,
    private readonly assignments: AssignmentsService,
    private readonly ledger: LedgerService,
    private readonly sequences: SequenceService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly outbox: OutboxService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  /* ---------------------------------------------------------------- generation (FR-INVC-01, FR-BIL-01) */

  async generate(
    jobId: string,
    input: InvoiceGenerateInput,
    user: AuthUser | null,
    ctx: AuditContext,
  ): Promise<InvoiceDoc> {
    const job = await this.jobs.getDoc(jobId);
    if (job.status === 'DRAFT' || job.status === 'CANCELLED')
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        `Job ${job.jobNo} is ${job.status.toLowerCase()} and cannot be invoiced.`,
      );
    const company = await this.companies.getById(job.companyId);
    const [supplier, gstRateBp, sacCode] = await Promise.all([
      this.config.get('tax.supplier'),
      this.config.get('tax.defaultGstRateBp'),
      this.config.get('tax.defaultSacCode'),
    ]);
    const quotation = job.quotationId ? await this.quotations.getDoc(job.quotationId) : null;
    const placeOfSupply = quotation?.placeOfSupplyStateCode ?? company.billingAddress.stateCode;

    let lines: DraftLine[];
    let attendanceIds: Types.ObjectId[] = [];
    let attendanceDays: number | undefined;
    if (input.basis === 'MILESTONE') {
      if (!quotation)
        throw new DomainError(
          'NOTHING_TO_BILL',
          'This job has no accepted quotation, so it has no milestones.',
        );
      const terms = quotation.paymentTerms;
      const ref = input.milestoneRef ?? '';
      const pct =
        ref === 'ADVANCE' ? terms.advancePct : (terms.milestones.find((m) => m.label === ref)?.pct ?? 0);
      if (!pct)
        throw new DomainError('NOTHING_TO_BILL', `The quotation has no "${ref}" milestone.`, [
          { field: 'milestoneRef' },
        ]);
      const label = ref === 'ADVANCE' ? 'Advance' : ref;
      lines = quotation.lines.map((l) => ({
        description: `${label} (${pct}%): ${l.description}`,
        sacCode: l.sacCode,
        quantity: 1,
        unit: 'lot',
        ratePaise: Math.round((l.taxablePaise * pct) / 100),
        amountPaise: Math.round((l.taxablePaise * pct) / 100),
        gstRateBp: l.gstRateBp,
      }));
    } else {
      const from = input.from ?? '';
      const to = input.to ?? '';
      if (!from || !to || to < from)
        throw new DomainError('VALIDATION_FAILED', 'Choose a valid billing period.', [{ field: 'to' }]);
      const records = await this.attendance.billable(job._id, from, to);
      if (records.length === 0)
        throw new DomainError('NOTHING_TO_BILL', 'No client-approved attendance to bill in this period.');
      const assignments = await this.assignments.docsByIds(
        [...new Set(records.map((r) => r.assignmentId.toHexString()))].map((i) => new Types.ObjectId(i)),
      );
      const groups = new Map<string, PositionAttendance>();
      for (const r of records) {
        const a = assignments.get(r.assignmentId.toHexString());
        const pos = a ? job.positions.find((p) => p._id.equals(a.positionId)) : undefined;
        if (!pos) continue;
        const key = pos._id.toHexString();
        const g = groups.get(key) ?? {
          title: pos.title,
          unit: pos.billUnit,
          billRatePaise: pos.billRatePaise,
          days: 0,
          workedMinutes: 0,
          overtimeMinutes: 0,
          shiftMinutes: shiftMinutes(pos.shift),
        };
        g.days += 1;
        g.workedMinutes += r.workedMinutes ?? shiftMinutes(pos.shift);
        g.overtimeMinutes += r.overtimeMinutes ?? 0;
        groups.set(key, g);
      }
      const [monthDays, overtimeBp] = await Promise.all([
        this.config.get('billing.monthDays'),
        this.config.get('billing.overtimeMultiplierBp'),
      ]);
      lines = attendanceBillingLines([...groups.values()], {
        monthDays,
        overtimeBp,
        sacCode,
        gstRateBp,
        periodLabel: `${from} to ${to}`,
      });
      if (lines.length === 0)
        throw new DomainError(
          'NOTHING_TO_BILL',
          'Nothing billable by attendance in this period (fixed-price positions are billed by milestone).',
        );
      attendanceIds = records.map((r) => r._id);
      attendanceDays = records.length;
    }

    const totals = withTax(lines, supplier.stateCode, placeOfSupply);
    const a = company.billingAddress;
    const doc: Omit<InvoiceDoc, '_id' | 'createdAt'> = {
      companyId: company._id,
      siteId: job.siteId,
      jobId: job._id,
      ...(job.quotationId ? { quotationId: job.quotationId } : {}),
      basis: input.basis,
      ...(input.basis === 'MILESTONE'
        ? { milestoneRef: input.milestoneRef as string }
        : { period: { from: input.from as string, to: input.to as string } }),
      seller: {
        legalName: supplier.legalName,
        gstin: supplier.gstin,
        stateCode: supplier.stateCode,
        address: supplier.address,
      },
      buyer: {
        legalName: company.legalName,
        ...(company.gstin ? { gstin: company.gstin } : {}),
        stateCode: a.stateCode,
        address: [a.line1, a.line2, a.city, `${a.state} ${a.pincode}`].filter(Boolean).join(', '),
      },
      placeOfSupply,
      supplyType: totals.supplyType,
      lines: totals.lines,
      subtotalPaise: totals.subtotalPaise,
      taxPaise: totals.taxPaise,
      roundOffPaise: totals.roundOffPaise,
      totalPaise: totals.totalPaise,
      creditedPaise: 0,
      paidPaise: 0,
      balancePaise: totals.totalPaise,
      ...(attendanceDays !== undefined ? { attendanceDays } : {}),
      status: 'DRAFT',
      ...(user ? { createdBy: new Types.ObjectId(user.id) } : {}),
      version: 0,
    };
    try {
      return await this.txn.run(async (session) => {
        const [created] = await this.invoices.create([doc], { session });
        const inv = (created as unknown as { toObject(): InvoiceDoc }).toObject();
        if (attendanceIds.length) await this.attendance.markBilled(attendanceIds, inv._id, session);
        await this.audit.record(
          {
            actor: user ? actorFromUser(user) : { system: 'billing-run' },
            action: 'invoice.generate',
            entityType: 'Invoice',
            entityId: inv._id.toHexString(),
            after: { jobId, basis: input.basis, totalPaise: inv.totalPaise, days: attendanceDays ?? null },
            isFinancial: true,
            context: ctx,
          },
          session,
        );
        return inv;
      });
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError(
          'INVOICE_LOCKED',
          `The "${input.basis === 'MILESTONE' ? input.milestoneRef : ''}" milestone is already invoiced.`,
        );
      throw err;
    }
  }

  /** FR-BIL-02: draft attendance invoices for every job with approved, unbilled days in the period. */
  async billingRun(
    from: string,
    to: string,
    companyId: string | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ) {
    const jobIds = await this.attendance.jobsWithBillable(
      from,
      to,
      companyId ? new Types.ObjectId(companyId) : undefined,
    );
    const created: string[] = [];
    const skipped: Array<{ jobId: string; reason: string }> = [];
    for (const jobId of jobIds) {
      try {
        created.push(
          (
            await this.generate(jobId.toHexString(), { basis: 'ATTENDANCE', from, to }, user, ctx)
          )._id.toHexString(),
        );
      } catch (err) {
        skipped.push({ jobId: jobId.toHexString(), reason: err instanceof Error ? err.message : 'Failed' });
      }
    }
    return { created, skipped };
  }

  /* ---------------------------------------------------------------- lifecycle (FR-INVC-02/04) */

  async getDoc(id: string | Types.ObjectId, session?: ClientSession): Promise<InvoiceDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.invoices.findById(id, undefined, { session }).lean<InvoiceDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Invoice', String(id));
    return doc;
  }

  async updateDraft(
    id: string,
    input: { dueDate?: string; notes?: string },
    user: AuthUser,
  ): Promise<InvoiceDoc> {
    const inv = await this.getDoc(id);
    if (inv.status !== 'DRAFT')
      throw new DomainError('INVOICE_LOCKED', 'Issued invoices cannot be edited; use a credit note.');
    const updated = await this.invoices
      .findOneAndUpdate(
        { _id: inv._id, status: 'DRAFT', version: inv.version },
        { $set: input, $inc: { version: 1 } },
        { new: true },
      )
      .lean<InvoiceDoc>()
      .exec();
    if (!updated)
      throw new DomainError('CONCURRENT_MODIFICATION', 'The invoice changed at the same time. Reload.');
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'invoice.update',
      entityType: 'Invoice',
      entityId: id,
      after: input,
      isFinancial: true,
      context: {},
    });
    return updated;
  }

  async issue(id: string, user: AuthUser, ctx: AuditContext): Promise<InvoiceDoc> {
    const inv = await this.getDoc(id);
    if (inv.status !== 'DRAFT')
      throw new DomainError('INVALID_STATE_TRANSITION', 'Only draft invoices can be issued.');
    const company = await this.companies.getById(inv.companyId);
    const prefix = await this.config.get('invoice.prefix');
    const admins = await this.companies.adminUserIds(inv.companyId.toHexString());
    const issued = await this.txn.run(async (session) => {
      const fy = financialYearOf(new Date());
      const seq = await this.sequences.next(`invoice:${fy}`, session);
      const today = todayIn();
      const invoiceNo = formatNo(prefix, fy, seq);
      const updated = await this.invoices
        .findOneAndUpdate(
          { _id: inv._id, status: 'DRAFT', version: inv.version },
          {
            $set: {
              status: 'ISSUED',
              invoiceNo,
              financialYear: fy,
              issueDate: today,
              dueDate: inv.dueDate ?? addDays(today, company.commercialTerms.creditDays ?? 0),
              issuedBy: new Types.ObjectId(user.id),
            },
            $inc: { version: 1 },
          },
          { new: true, session },
        )
        .lean<InvoiceDoc>()
        .exec();
      if (!updated)
        throw new DomainError('CONCURRENT_MODIFICATION', 'The invoice changed at the same time. Reload.');
      await this.ledger.post(
        {
          book: 'BUSINESS',
          refType: 'INVOICE',
          refId: id,
          partyType: 'COMPANY',
          partyId: inv.companyId.toHexString(),
          narration: `Invoice ${invoiceNo}`,
          postedBy: user.id,
          lines: [
            { account: 'ACCOUNTS_RECEIVABLE', debitPaise: inv.totalPaise },
            { account: 'SERVICE_REVENUE', creditPaise: inv.subtotalPaise + inv.roundOffPaise },
            { account: 'GST_OUTPUT', creditPaise: inv.taxPaise },
          ],
        },
        session,
      );
      await this.notifications.request(
        {
          eventType: 'invoice.issued',
          priority: 'NORMAL',
          recipients: admins.map((userId) => ({ userId })),
          data: { invoiceNo, amount: (inv.totalPaise / 100).toFixed(2), dueDate: updated.dueDate ?? '', id },
        },
        session,
      );
      await this.outbox.add(
        {
          type: 'invoice.issued',
          aggregateType: 'Invoice',
          aggregateId: id,
          payload: { invoiceId: id, invoiceNo, totalPaise: inv.totalPaise },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'invoice.issue',
          entityType: 'Invoice',
          entityId: id,
          after: { invoiceNo },
          isFinancial: true,
          context: ctx,
        },
        session,
      );
      return updated;
    });
    return issued;
  }

  /** Drafts are cancelled; issued invoices with no money against them are voided (reversing entry). */
  async cancel(id: string, reason: string, user: AuthUser, ctx: AuditContext): Promise<InvoiceDoc> {
    const inv = await this.getDoc(id);
    const isDraft = inv.status === 'DRAFT';
    if (!isDraft && !(['ISSUED', 'OVERDUE'] as InvoiceStatus[]).includes(inv.status))
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        'Only drafts or unpaid issued invoices can be cancelled.',
      );
    if (!isDraft && (inv.paidPaise > 0 || inv.creditedPaise > 0))
      throw new DomainError(
        'INVOICE_LOCKED',
        'This invoice has payments or credit notes; issue a credit note instead.',
      );
    const to: InvoiceStatus = isDraft ? 'CANCELLED' : 'VOID';
    return this.txn.run(async (session) => {
      const updated = await this.invoices
        .findOneAndUpdate(
          { _id: inv._id, status: inv.status, version: inv.version, paidPaise: 0, creditedPaise: 0 },
          { $set: { status: to, cancelledReason: reason, balancePaise: 0 }, $inc: { version: 1 } },
          { new: true, session },
        )
        .lean<InvoiceDoc>()
        .exec();
      if (!updated)
        throw new DomainError('CONCURRENT_MODIFICATION', 'The invoice changed at the same time. Reload.');
      await this.attendance.releaseBilled(inv._id, session);
      if (!isDraft)
        await this.ledger.post(
          {
            book: 'BUSINESS',
            refType: 'INVOICE',
            refId: id,
            partyType: 'COMPANY',
            partyId: inv.companyId.toHexString(),
            narration: `Invoice ${inv.invoiceNo} voided: ${reason}`,
            postedBy: user.id,
            lines: [
              { account: 'SERVICE_REVENUE', debitPaise: inv.subtotalPaise + inv.roundOffPaise },
              { account: 'GST_OUTPUT', debitPaise: inv.taxPaise },
              { account: 'ACCOUNTS_RECEIVABLE', creditPaise: inv.totalPaise },
            ],
          },
          session,
        );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: `invoice.${to.toLowerCase()}`,
          entityType: 'Invoice',
          entityId: id,
          reason,
          isFinancial: true,
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  /** FR-INVC-05: a credit note reduces the balance; numbered in its own series. */
  async creditNote(
    id: string,
    input: CreditNoteCreateInput,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<CreditNoteDoc> {
    const inv = await this.getDoc(id);
    if (!PAYABLE_INVOICE_STATUSES.includes(inv.status))
      throw new DomainError('INVOICE_NOT_PAYABLE', 'Credit notes apply to issued invoices with a balance.');
    const tax = creditNoteTax(input.taxablePaise, inv.subtotalPaise, inv.taxPaise);
    const total = input.taxablePaise + tax;
    const prefix = await this.config.get('creditNote.prefix');
    return this.txn.run(async (session) => {
      const updated = await this.invoices
        .findOneAndUpdate(
          { _id: inv._id, status: { $in: PAYABLE_INVOICE_STATUSES }, balancePaise: { $gte: total } },
          { $inc: { creditedPaise: total, balancePaise: -total, version: 1 } },
          { new: true, session },
        )
        .lean<InvoiceDoc>()
        .exec();
      if (!updated)
        throw new DomainError(
          'AMOUNT_EXCEEDS_BALANCE',
          'The credit note is larger than the invoice balance.',
        );
      if (updated.balancePaise === 0)
        await this.invoices.updateOne({ _id: inv._id }, { $set: { status: 'PAID' } }, { session });
      const fy = financialYearOf(new Date());
      const seq = await this.sequences.next(`credit_note:${fy}`, session);
      const creditNoteNo = formatNo(prefix, fy, seq);
      const [doc] = await this.creditNotes.create(
        [
          {
            creditNoteNo,
            financialYear: fy,
            invoiceId: inv._id,
            companyId: inv.companyId,
            reason: input.reason,
            taxablePaise: input.taxablePaise,
            taxPaise: tax,
            totalPaise: total,
            status: 'ISSUED',
            issuedBy: new Types.ObjectId(user.id),
          },
        ],
        { session },
      );
      await this.ledger.post(
        {
          book: 'BUSINESS',
          refType: 'CREDIT_NOTE',
          refId: String(doc?._id),
          partyType: 'COMPANY',
          partyId: inv.companyId.toHexString(),
          narration: `Credit note ${creditNoteNo} on ${inv.invoiceNo}`,
          postedBy: user.id,
          lines: [
            { account: 'SERVICE_REVENUE', debitPaise: input.taxablePaise },
            { account: 'GST_OUTPUT', debitPaise: tax },
            { account: 'ACCOUNTS_RECEIVABLE', creditPaise: total },
          ],
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'invoice.credit_note',
          entityType: 'Invoice',
          entityId: id,
          after: { creditNoteNo, totalPaise: total },
          reason: input.reason,
          isFinancial: true,
          context: ctx,
        },
        session,
      );
      return (doc as unknown as { toObject(): CreditNoteDoc }).toObject();
    });
  }

  /* ---------------------------------------------------------------- balances (used by payments) */

  /** Applies money to an invoice; the filter guarantees the balance never goes negative. */
  async applyPayment(invoiceId: Types.ObjectId, amount: number, session: ClientSession): Promise<InvoiceDoc> {
    const updated = await this.invoices
      .findOneAndUpdate(
        { _id: invoiceId, status: { $in: PAYABLE_INVOICE_STATUSES }, balancePaise: { $gte: amount } },
        { $inc: { paidPaise: amount, balancePaise: -amount, version: 1 } },
        { new: true, session },
      )
      .lean<InvoiceDoc>()
      .exec();
    if (!updated)
      throw new DomainError('AMOUNT_EXCEEDS_BALANCE', 'The amount is more than the invoice balance.', [
        { invoiceId: invoiceId.toHexString() },
      ]);
    const status: InvoiceStatus =
      updated.balancePaise === 0 ? 'PAID' : updated.status === 'OVERDUE' ? 'OVERDUE' : 'PARTIALLY_PAID';
    if (status !== updated.status)
      await this.invoices.updateOne({ _id: invoiceId }, { $set: { status } }, { session });
    return { ...updated, status };
  }

  async reversePayment(invoiceId: Types.ObjectId, amount: number, session: ClientSession): Promise<void> {
    const updated = await this.invoices
      .findOneAndUpdate(
        { _id: invoiceId, paidPaise: { $gte: amount } },
        { $inc: { paidPaise: -amount, balancePaise: amount, version: 1 } },
        { new: true, session },
      )
      .lean<InvoiceDoc>()
      .exec();
    if (!updated)
      throw new DomainError('CONCURRENT_MODIFICATION', 'The invoice changed at the same time. Reload.');
    const status: InvoiceStatus =
      updated.dueDate && updated.dueDate < todayIn()
        ? 'OVERDUE'
        : updated.paidPaise > 0
          ? 'PARTIALLY_PAID'
          : 'ISSUED';
    await this.invoices.updateOne({ _id: invoiceId }, { $set: { status } }, { session });
  }

  /** Payable invoices of a company, oldest due first (allocation order). */
  async payableFor(
    companyId: Types.ObjectId,
    ids?: Types.ObjectId[],
    session?: ClientSession,
  ): Promise<InvoiceDoc[]> {
    return this.invoices
      .find(
        {
          companyId,
          status: { $in: PAYABLE_INVOICE_STATUSES },
          balancePaise: { $gt: 0 },
          ...(ids ? { _id: { $in: ids } } : {}),
        },
        undefined,
        { session },
      )
      .sort({ dueDate: 1, _id: 1 })
      .lean<InvoiceDoc[]>()
      .exec();
  }

  /* ---------------------------------------------------------------- overdue and reminders (FR-INVC-04, FR-BIL-03) */

  async markOverdueAndRemind(now = new Date()): Promise<{ overdue: number; reminded: number }> {
    const today = todayIn('Asia/Kolkata', now);
    const overdue = await this.invoices.updateMany(
      { status: { $in: ['ISSUED', 'PARTIALLY_PAID'] }, dueDate: { $lt: today }, balancePaise: { $gt: 0 } },
      { $set: { status: 'OVERDUE' }, $inc: { version: 1 } },
    );
    const [before, every] = await Promise.all([
      this.config.get('invoice.reminderDaysBeforeDue'),
      this.config.get('invoice.reminderEveryDaysOverdue'),
    ]);
    const dueSoon = before.map((d) => addDays(today, d));
    const candidates = await this.invoices
      .find({
        status: { $in: PAYABLE_INVOICE_STATUSES },
        balancePaise: { $gt: 0 },
        $or: [{ dueDate: { $in: dueSoon } }, { status: 'OVERDUE' }],
      })
      .limit(1000)
      .lean<InvoiceDoc[]>()
      .exec();
    let reminded = 0;
    for (const inv of candidates) {
      const last = inv.lastReminderAt ? todayIn('Asia/Kolkata', inv.lastReminderAt) : null;
      if (last === today) continue;
      if (inv.status === 'OVERDUE' && (every === 0 || (last && addDays(last, every) > today))) continue;
      const admins = await this.companies.adminUserIds(inv.companyId.toHexString());
      await this.txn.run(async (session) => {
        const res = await this.invoices.updateOne(
          { _id: inv._id, lastReminderAt: inv.lastReminderAt ?? null },
          { $set: { lastReminderAt: now } },
          { session },
        );
        if (res.modifiedCount === 0) return;
        await this.notifications.request(
          {
            eventType: inv.status === 'OVERDUE' ? 'invoice.overdue' : 'invoice.due_soon',
            priority: 'NORMAL',
            recipients: admins.map((userId) => ({ userId })),
            data: {
              invoiceNo: inv.invoiceNo ?? '',
              amount: (inv.balancePaise / 100).toFixed(2),
              dueDate: inv.dueDate ?? '',
              id: inv._id.toHexString(),
            },
          },
          session,
        );
        reminded += 1;
      });
    }
    if (overdue.modifiedCount || reminded)
      this.logger.log(`Invoices: ${overdue.modifiedCount} overdue, ${reminded} reminder(s)`);
    return { overdue: overdue.modifiedCount, reminded };
  }

  /* ---------------------------------------------------------------- reads */

  async adminList(
    q: z.infer<typeof invoiceListQuerySchema>,
  ): Promise<{ items: InvoiceView[]; meta: PageMeta }> {
    const filter: FilterQuery<InvoiceDoc> = {};
    if (q.status) filter.status = q.status;
    if (q.companyId) filter.companyId = new Types.ObjectId(q.companyId);
    if (q.jobId) filter.jobId = new Types.ObjectId(q.jobId);
    if (q.overdue === 'true') filter.status = 'OVERDUE';
    const { docs, meta } = await findPage(this.invoices, filter, q);
    return { items: await this.toViews(docs), meta };
  }

  private companyFilter(user: AuthUser): FilterQuery<InvoiceDoc> {
    const scope = requireCompanyScope(user);
    return {
      companyId: new Types.ObjectId(scope.companyId),
      status: { $nin: ['DRAFT', 'CANCELLED'] },
      ...siteFilterOf(scope),
    };
  }

  async listForCompany(
    user: AuthUser,
    q: z.infer<typeof companyInvoiceListQuerySchema>,
  ): Promise<{ items: InvoiceView[]; meta: PageMeta }> {
    const filter = this.companyFilter(user);
    if (q.status && q.status !== 'DRAFT') filter.status = q.status;
    if (q.payable === 'true') {
      filter.status = { $in: PAYABLE_INVOICE_STATUSES };
      filter.balancePaise = { $gt: 0 };
    }
    const { docs, meta } = await findPage(this.invoices, filter, q, { dueDate: 1, _id: 1 });
    return { items: await this.toViews(docs), meta };
  }

  async getForCompany(user: AuthUser, id: string): Promise<InvoiceDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.invoices
          .findOne({ _id: id, ...this.companyFilter(user) })
          .lean<InvoiceDoc>()
          .exec()
      : null;
    if (!doc) throw new NotFoundError('Invoice', id);
    return doc;
  }

  /** FR-REC-04: receivables ageing by company. */
  async ageing(asOf: string = todayIn()): Promise<AgeingRow[]> {
    const open = await this.invoices
      .find({ status: { $in: PAYABLE_INVOICE_STATUSES }, balancePaise: { $gt: 0 } })
      .lean<InvoiceDoc[]>()
      .exec();
    const names = await this.companies.namesByIds(
      [...new Set(open.map((i) => i.companyId.toHexString()))].map((i) => new Types.ObjectId(i)),
    );
    const rows = new Map<string, AgeingRow>();
    for (const inv of open) {
      const key = inv.companyId.toHexString();
      const row = rows.get(key) ?? {
        companyId: key,
        companyName: names.get(key) ?? '',
        current: 0,
        d1to30: 0,
        d31to60: 0,
        d61to90: 0,
        over90: 0,
        totalPaise: 0,
      };
      row[ageingBucket(inv.dueDate, asOf)] += inv.balancePaise;
      row.totalPaise += inv.balancePaise;
      rows.set(key, row);
    }
    return [...rows.values()].sort((a, b) => b.totalPaise - a.totalPaise);
  }

  async toViews(docs: InvoiceDoc[]): Promise<InvoiceView[]> {
    if (docs.length === 0) return [];
    const ids = docs.map((d) => d._id);
    const [names, jobNos, notes, allocs] = await Promise.all([
      this.companies.namesByIds(
        [...new Set(docs.map((d) => d.companyId.toHexString()))].map((i) => new Types.ObjectId(i)),
      ),
      this.jobs.numbersByIds(
        [...new Set(docs.map((d) => d.jobId.toHexString()))].map((i) => new Types.ObjectId(i)),
      ),
      this.creditNotes
        .find({ invoiceId: { $in: ids } })
        .lean<CreditNoteDoc[]>()
        .exec(),
      this.allocations
        .find({ invoiceId: { $in: ids }, reversedAt: { $exists: false } })
        .lean<AllocationDoc[]>()
        .exec(),
    ]);
    const paymentNos = new Map(
      (
        await this.payments
          .find({ _id: { $in: allocs.map((a) => a.paymentId) } }, { paymentNo: 1 })
          .lean<BusinessPaymentDoc[]>()
          .exec()
      ).map((p) => [p._id.toHexString(), p.paymentNo]),
    );
    return docs.map((d) => ({
      id: d._id.toHexString(),
      ...(d.invoiceNo ? { invoiceNo: d.invoiceNo, financialYear: d.financialYear } : {}),
      companyId: d.companyId.toHexString(),
      companyName: names.get(d.companyId.toHexString()) ?? '',
      jobId: d.jobId.toHexString(),
      jobNo: jobNos.get(d.jobId.toHexString()) ?? '',
      basis: d.basis,
      ...(d.milestoneRef ? { milestoneRef: d.milestoneRef } : {}),
      ...(d.period ? { period: d.period } : {}),
      seller: d.seller,
      buyer: d.buyer,
      placeOfSupply: d.placeOfSupply,
      supplyType: d.supplyType,
      lines: d.lines,
      subtotalPaise: d.subtotalPaise,
      taxPaise: d.taxPaise,
      roundOffPaise: d.roundOffPaise,
      totalPaise: d.totalPaise,
      creditedPaise: d.creditedPaise,
      paidPaise: d.paidPaise,
      balancePaise: d.balancePaise,
      ...(d.issueDate ? { issueDate: d.issueDate } : {}),
      ...(d.dueDate ? { dueDate: d.dueDate } : {}),
      ...(d.notes ? { notes: d.notes } : {}),
      status: d.status,
      ...(d.cancelledReason ? { cancelledReason: d.cancelledReason } : {}),
      ...(d.attendanceDays !== undefined ? { attendanceDays: d.attendanceDays } : {}),
      creditNotes: notes
        .filter((n) => n.invoiceId.equals(d._id))
        .map((n) => ({
          id: n._id.toHexString(),
          creditNoteNo: n.creditNoteNo,
          totalPaise: n.totalPaise,
          reason: n.reason,
          issuedAt: n.createdAt.toISOString(),
        })),
      payments: allocs
        .filter((a) => a.invoiceId.equals(d._id))
        .map((a) => ({
          paymentId: a.paymentId.toHexString(),
          paymentNo: paymentNos.get(a.paymentId.toHexString()) ?? '',
          amountPaise: a.amountPaise,
          at: a.allocatedAt.toISOString(),
        })),
      createdAt: d.createdAt.toISOString(),
      version: d.version,
    }));
  }

  async toView(doc: InvoiceDoc): Promise<InvoiceView> {
    const [v] = await this.toViews([doc]);
    return v as InvoiceView;
  }

  /* ---------------------------------------------------------------- PDF */

  async pdfUrl(inv: InvoiceDoc): Promise<{ url: string }> {
    let key = inv.pdf && inv.pdf.rev === inv.version ? inv.pdf.key : undefined;
    if (!key) {
      const job = await this.jobs.getDoc(inv.jobId);
      key = `exports/${new Types.ObjectId().toHexString()}`;
      await this.storage.putBuffer(key, renderInvoicePdf(inv, job.jobNo), 'application/pdf');
      await this.invoices.updateOne(
        { _id: inv._id, version: inv.version },
        { $set: { pdf: { key, rev: inv.version } } },
      );
    }
    const ttl = await this.config.get('documents.downloadUrlTtlSeconds');
    return {
      url: await this.storage.presignDownload(key, ttl, {
        fileName: `${(inv.invoiceNo ?? 'draft-invoice').replace(/\//g, '-')}.pdf`,
        inline: true,
      }),
    };
  }
}
