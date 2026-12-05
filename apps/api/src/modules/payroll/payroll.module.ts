import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Module,
  Param,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { Schema, Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import {
  payrollHoldSchema,
  payrollMarkPaidSchema,
  payrollRunCreateSchema,
  payrollRunListQuerySchema,
  PAYROLL_LINE_STATUSES,
  PAYROLL_RUN_STATUSES,
  type PageMeta,
  type PayrollLineStatus,
  type PayrollLineView,
  type PayrollRunCreateInput,
  type PayrollRunStatus,
  type PayrollRunView,
  type VendorPayrollStatement,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { CurrentUser, PlatformOnly, RequirePermissions } from '../../core/auth/decorators';
import { vendorIdsOf } from '../../core/auth/guards';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { findPage } from '../../core/database/query';
import { SequenceService } from '../../core/database/sequence.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { LedgerService } from '../../core/finance/ledger.service';
import { ReqContext } from '../../core/http/request-context';
import { PagedResult } from '../../core/http/response-envelope.interceptor';
import { ApiZodBody, ApiZodQuery, createZodDto } from '../../core/http/zod';
import { Idempotent, IdempotencyInterceptor } from '../../core/idempotency/idempotency.interceptor';
import { MARGIN, SimplePdf } from '../../core/pdf/simple-pdf';
import { OutboxService } from '../../core/outbox/outbox.service';
import { StorageService } from '../../core/storage/storage.service';
import { AllocationModule } from '../allocation/allocation.module';
import { AssignmentsService, type PayrollAssignment } from '../allocation/assignments.service';
import { shiftMinutes } from '../allocation/domain/schedule';
import { ProviderDirectory } from '../allocation/providers.service';
import { AttendanceService } from '../execution/attendance.service';
import { ExecutionModule } from '../execution/execution.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { NotificationsService } from '../notifications/notifications.service';
import { rupees } from '../quotations/quotation-pdf';
import { computePayrollLine, wageFor } from './domain';

/* ================================================================ schemas (DATABASE §15.4) */

export const PAYROLL_RUN_MODEL = 'PayrollRun';
export const PAYROLL_LINE_MODEL = 'PayrollLine';

interface RunDoc {
  _id: Types.ObjectId;
  runNo: string;
  periodFrom: string;
  periodTo: string;
  scope: { companyId?: Types.ObjectId; jobId?: Types.ObjectId };
  status: PayrollRunStatus;
  totals: {
    grossPaise: number;
    deductionsPaise: number;
    netPaise: number;
    lines: number;
    attendanceDays: number;
  };
  preparedBy: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  version: number;
  createdAt: Date;
}

interface LineDoc {
  _id: Types.ObjectId;
  runId: Types.ObjectId;
  payeeType: 'PROFESSIONAL' | 'VENDOR';
  payeeId: Types.ObjectId;
  payeeName: string;
  personId: Types.ObjectId;
  personName: string;
  assignmentIds: Types.ObjectId[];
  attendanceIds: Types.ObjectId[];
  days: number;
  workedMinutes: number;
  overtimeMinutes: number;
  wagePaise: number;
  overtimePaise: number;
  allowances: Array<{ code: string; name: string; amountPaise: number }>;
  deductions: Array<{ code: string; name: string; amountPaise: number }>;
  grossPaise: number;
  netPaise: number;
  status: PayrollLineStatus;
  paidOn?: string;
  transactionRef?: string;
  holdReason?: string;
  version: number;
}

const runSchema = new Schema<RunDoc>(
  {
    runNo: { type: String, required: true },
    periodFrom: { type: String, required: true },
    periodTo: { type: String, required: true },
    scope: {
      type: new Schema({ companyId: Schema.Types.ObjectId, jobId: Schema.Types.ObjectId }, { _id: false }),
      default: {},
    },
    status: { type: String, enum: PAYROLL_RUN_STATUSES, required: true },
    totals: { type: Schema.Types.Mixed, required: true },
    preparedBy: { type: Schema.Types.ObjectId, required: true },
    approvedBy: Schema.Types.ObjectId,
    approvedAt: Date,
    version: { type: Number, default: 0 },
  },
  { collection: 'payroll_runs', timestamps: true, versionKey: false },
);
runSchema.index({ runNo: 1 }, { unique: true });
runSchema.index({ status: 1, periodTo: -1 });

const lineSchema = new Schema<LineDoc>(
  {
    runId: { type: Schema.Types.ObjectId, required: true },
    payeeType: { type: String, required: true },
    payeeId: { type: Schema.Types.ObjectId, required: true },
    payeeName: { type: String, required: true },
    personId: { type: Schema.Types.ObjectId, required: true },
    personName: { type: String, required: true },
    assignmentIds: { type: [Schema.Types.ObjectId], default: [] },
    attendanceIds: { type: [Schema.Types.ObjectId], default: [] },
    days: Number,
    workedMinutes: Number,
    overtimeMinutes: Number,
    wagePaise: Number,
    overtimePaise: Number,
    allowances: { type: Schema.Types.Mixed, default: () => [] },
    deductions: { type: Schema.Types.Mixed, default: () => [] },
    grossPaise: Number,
    netPaise: Number,
    status: { type: String, enum: PAYROLL_LINE_STATUSES, required: true },
    paidOn: String,
    transactionRef: String,
    holdReason: String,
    version: { type: Number, default: 0 },
  },
  { collection: 'payroll_lines', timestamps: true, versionKey: false },
);
lineSchema.index({ runId: 1 });
lineSchema.index({ payeeId: 1, createdAt: -1 });
lineSchema.index({ personId: 1 });

/* ================================================================ service */

/**
 * Payroll (FR-PAY-01..06, ARCHITECTURE §11.3). A run takes approved attendance in the period that
 * no run has paid, computes one line per person and payee, and marks those days with the run in
 * the same transaction (conditional on not being marked) so a day is never paid twice. Approval
 * is maker-checker and posts to the PAYROLL book; lines are paid one by one with a reference.
 * Vendor workers are paid to their vendor. Only the payroll assignment view is read: no billing rates.
 */
@Injectable()
export class PayrollService {
  constructor(
    @InjectModel(PAYROLL_RUN_MODEL) private readonly runs: Model<RunDoc>,
    @InjectModel(PAYROLL_LINE_MODEL) private readonly lines: Model<LineDoc>,
    private readonly attendance: AttendanceService,
    private readonly assignments: AssignmentsService,
    private readonly providers: ProviderDirectory,
    private readonly ledger: LedgerService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly outbox: OutboxService,
    private readonly sequences: SequenceService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  async create(input: PayrollRunCreateInput, user: AuthUser, ctx: AuditContext): Promise<RunDoc> {
    const [monthDays, overtimeBp, components, prefix] = await Promise.all([
      this.config.get('payroll.monthDays'),
      this.config.get('payroll.overtimeMultiplierBp'),
      this.config.get('payroll.components'),
      this.config.get('payroll.prefix'),
    ]);
    const scope = {
      ...(input.companyId ? { companyId: new Types.ObjectId(input.companyId) } : {}),
      ...(input.jobId ? { jobId: new Types.ObjectId(input.jobId) } : {}),
    };
    return this.txn.run(async (session) => {
      const records = await this.attendance.payable(input.periodFrom, input.periodTo, scope, session);
      if (records.length === 0)
        throw new DomainError('NOTHING_TO_PAY', 'No approved, unpaid attendance in this period.');
      const views = await this.assignments.payrollViewsByIds(
        [...new Set(records.map((r) => r.assignmentId.toHexString()))].map((i) => new Types.ObjectId(i)),
      );
      const vendors = await this.providers.vendorsByIds(
        [...new Set([...views.values()].flatMap((a) => (a.vendorId ? [a.vendorId.toHexString()] : [])))].map(
          (i) => new Types.ObjectId(i),
        ),
      );

      // Per assignment first (rates may differ), then summed per person and payee.
      const perAssignment = new Map<
        string,
        { a: PayrollAssignment; ids: Types.ObjectId[]; days: number; worked: number; overtime: number }
      >();
      for (const r of records) {
        const a = views.get(r.assignmentId.toHexString());
        if (!a) continue;
        const g = perAssignment.get(r.assignmentId.toHexString()) ?? {
          a,
          ids: [],
          days: 0,
          worked: 0,
          overtime: 0,
        };
        g.ids.push(r._id);
        g.days += 1;
        g.worked += r.workedMinutes ?? shiftMinutes(a.schedule.shift);
        g.overtime += r.overtimeMinutes ?? 0;
        perAssignment.set(r.assignmentId.toHexString(), g);
      }
      const byPayee = new Map<
        string,
        Omit<
          LineDoc,
          '_id' | 'runId' | 'allowances' | 'deductions' | 'grossPaise' | 'netPaise' | 'status' | 'version'
        >
      >();
      for (const g of perAssignment.values()) {
        const { a } = g;
        const payeeType = a.vendorId ? 'VENDOR' : 'PROFESSIONAL';
        const payeeId = (a.vendorId ?? a.professionalId) as Types.ObjectId;
        const vendor = a.vendorId ? vendors.get(a.vendorId.toHexString()) : undefined;
        const key = `${payeeType}:${payeeId.toHexString()}:${a.personId.toHexString()}`;
        const pay = wageFor(
          {
            days: g.days,
            workedMinutes: g.worked,
            overtimeMinutes: g.overtime,
            payRatePaise: a.payRatePaise ?? 0,
            payUnit: a.payUnit ?? 'DAY',
            shiftMinutes: shiftMinutes(a.schedule.shift),
          },
          { monthDays, overtimeBp },
        );
        const line = byPayee.get(key) ?? {
          payeeType,
          payeeId,
          payeeName: vendor ? (vendor.tradeName ?? vendor.legalName) : a.assigneeName,
          personId: a.personId,
          personName: a.assigneeName,
          assignmentIds: [],
          attendanceIds: [],
          days: 0,
          workedMinutes: 0,
          overtimeMinutes: 0,
          wagePaise: 0,
          overtimePaise: 0,
        };
        line.assignmentIds.push(a._id);
        line.attendanceIds.push(...g.ids);
        line.days += g.days;
        line.workedMinutes += g.worked;
        line.overtimeMinutes += g.overtime;
        line.wagePaise += pay.wagePaise;
        line.overtimePaise += pay.overtimePaise;
        byPayee.set(key, line);
      }
      const lineDocs = [...byPayee.values()].map((l) => {
        const c = computePayrollLine(
          { wagePaise: l.wagePaise, overtimePaise: l.overtimePaise, days: l.days },
          components,
        );
        return {
          ...l,
          allowances: c.allowances,
          deductions: c.deductions,
          grossPaise: c.grossPaise,
          netPaise: c.netPaise,
          status: 'PENDING' as const,
        };
      });
      const runNo = await this.sequences.formatted('payroll_run', prefix, 6, session);
      const totals = {
        grossPaise: lineDocs.reduce((a, l) => a + l.grossPaise, 0),
        deductionsPaise: lineDocs.reduce((a, l) => a + (l.grossPaise - l.netPaise), 0),
        netPaise: lineDocs.reduce((a, l) => a + l.netPaise, 0),
        lines: lineDocs.length,
        attendanceDays: records.length,
      };
      const [created] = await this.runs.create(
        [
          {
            runNo,
            periodFrom: input.periodFrom,
            periodTo: input.periodTo,
            scope,
            status: 'CALCULATED',
            totals,
            preparedBy: new Types.ObjectId(user.id),
          },
        ],
        { session },
      );
      const run = (created as unknown as { toObject(): RunDoc }).toObject();
      await this.lines.insertMany(
        lineDocs.map((l) => ({ ...l, runId: run._id })),
        { session },
      );
      // Exactly-once: fails (and rolls back) if another run marked any of these days meanwhile.
      await this.attendance.markPaid(
        records.map((r) => r._id),
        run._id,
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'payroll.calculate',
          entityType: 'PayrollRun',
          entityId: run._id.toHexString(),
          after: { runNo, ...totals },
          isFinancial: true,
          context: ctx,
        },
        session,
      );
      return run;
    });
  }

  async getRun(id: string | Types.ObjectId, session?: ClientSession): Promise<RunDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.runs.findById(id, undefined, { session }).lean<RunDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Payroll run', String(id));
    return doc;
  }

  async approve(id: string, user: AuthUser, ctx: AuditContext): Promise<RunDoc> {
    const run = await this.getRun(id);
    if (run.preparedBy.toHexString() === user.id)
      throw new DomainError(
        'MAKER_CHECKER_VIOLATION',
        'You prepared this payroll, so someone else must approve it.',
      );
    return this.txn.run(async (session) => {
      const updated = await this.runs
        .findOneAndUpdate(
          { _id: run._id, status: 'CALCULATED', version: run.version },
          {
            $set: { status: 'APPROVED', approvedBy: new Types.ObjectId(user.id), approvedAt: new Date() },
            $inc: { version: 1 },
          },
          { new: true, session },
        )
        .lean<RunDoc>()
        .exec();
      if (!updated)
        throw new DomainError('INVALID_STATE_TRANSITION', 'Only a calculated payroll can be approved.');
      await this.ledger.post(
        {
          book: 'PAYROLL',
          refType: 'PAYROLL_RUN',
          refId: id,
          narration: `Payroll ${run.runNo} (${run.periodFrom} to ${run.periodTo})`,
          postedBy: user.id,
          lines: [
            { account: 'WAGES_EXPENSE', debitPaise: run.totals.grossPaise },
            { account: 'WAGES_PAYABLE', creditPaise: run.totals.netPaise },
            { account: 'PAYROLL_DEDUCTIONS', creditPaise: run.totals.deductionsPaise },
          ],
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'payroll.approve',
          entityType: 'PayrollRun',
          entityId: id,
          isFinancial: true,
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  async cancel(id: string, user: AuthUser, ctx: AuditContext): Promise<RunDoc> {
    const run = await this.getRun(id);
    return this.txn.run(async (session) => {
      const updated = await this.runs
        .findOneAndUpdate(
          { _id: run._id, status: 'CALCULATED', version: run.version },
          { $set: { status: 'CANCELLED' }, $inc: { version: 1 } },
          { new: true, session },
        )
        .lean<RunDoc>()
        .exec();
      if (!updated)
        throw new DomainError('INVALID_STATE_TRANSITION', 'Only a calculated payroll can be cancelled.');
      await this.attendance.releasePayroll(run._id, session);
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'payroll.cancel',
          entityType: 'PayrollRun',
          entityId: id,
          isFinancial: true,
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  private async getLine(id: string, session?: ClientSession): Promise<LineDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.lines.findById(id, undefined, { session }).lean<LineDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Payroll line', id);
    return doc;
  }

  /** FR-PAY-03: a paid line records the date and the transaction reference. */
  async markPaid(
    lineId: string,
    input: { paidOn: string; transactionRef: string },
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<LineDoc> {
    const line = await this.getLine(lineId);
    const run = await this.getRun(line.runId);
    if (run.status !== 'APPROVED' && run.status !== 'PARTIALLY_PAID')
      throw new DomainError('PAYROLL_NOT_APPROVED', 'The payroll run must be approved before paying.');
    return this.txn.run(async (session) => {
      const updated = await this.lines
        .findOneAndUpdate(
          { _id: line._id, status: 'PENDING', version: line.version },
          {
            $set: { status: 'PAID', paidOn: input.paidOn, transactionRef: input.transactionRef },
            $inc: { version: 1 },
          },
          { new: true, session },
        )
        .lean<LineDoc>()
        .exec();
      if (!updated) throw new DomainError('INVALID_STATE_TRANSITION', 'Only a pending line can be paid.');
      if (line.netPaise > 0)
        await this.ledger.post(
          {
            book: 'PAYROLL',
            refType: 'PAYROLL_LINE',
            refId: lineId,
            partyType: line.payeeType,
            partyId: line.payeeId.toHexString(),
            narration: `Wages paid to ${line.payeeName} (${run.runNo}), ref ${input.transactionRef}`,
            postedBy: user.id,
            lines: [
              { account: 'WAGES_PAYABLE', debitPaise: line.netPaise },
              { account: 'BANK', creditPaise: line.netPaise },
            ],
          },
          session,
        );
      const pending = await this.lines
        .countDocuments({ runId: run._id, status: { $ne: 'PAID' } })
        .session(session);
      await this.runs.updateOne(
        { _id: run._id },
        { $set: { status: pending === 0 ? 'PAID' : 'PARTIALLY_PAID' }, $inc: { version: 1 } },
        { session },
      );
      const recipients = await this.payeeUsers(line);
      await this.notifications.request(
        {
          eventType: 'payroll.paid',
          priority: 'NORMAL',
          recipients: recipients.map((userId) => ({ userId })),
          data: {
            name: line.personName,
            amount: (line.netPaise / 100).toFixed(2),
            period: `${run.periodFrom} to ${run.periodTo}`,
            reference: input.transactionRef,
          },
        },
        session,
      );
      await this.outbox.add(
        {
          type: 'payroll.line_paid',
          aggregateType: 'PayrollLine',
          aggregateId: lineId,
          payload: { lineId, runId: run._id.toHexString(), netPaise: line.netPaise },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'payroll.line_paid',
          entityType: 'PayrollLine',
          entityId: lineId,
          after: input,
          isFinancial: true,
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  async hold(lineId: string, reason: string | null, user: AuthUser, ctx: AuditContext): Promise<LineDoc> {
    const line = await this.getLine(lineId);
    const from: PayrollLineStatus = reason ? 'PENDING' : 'ON_HOLD';
    const to: PayrollLineStatus = reason ? 'ON_HOLD' : 'PENDING';
    const updated = await this.lines
      .findOneAndUpdate(
        { _id: line._id, status: from },
        reason
          ? { $set: { status: to, holdReason: reason }, $inc: { version: 1 } }
          : { $set: { status: to }, $unset: { holdReason: 1 }, $inc: { version: 1 } },
        { new: true },
      )
      .lean<LineDoc>()
      .exec();
    if (!updated)
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        reason ? 'Only a pending line can be held.' : 'This line is not on hold.',
      );
    await this.audit.record({
      actor: actorFromUser(user),
      action: reason ? 'payroll.line_hold' : 'payroll.line_release',
      entityType: 'PayrollLine',
      entityId: lineId,
      ...(reason ? { reason } : {}),
      isFinancial: true,
      context: ctx,
    });
    return updated;
  }

  private async payeeUsers(line: LineDoc): Promise<string[]> {
    if (line.payeeType === 'VENDOR')
      return (await this.providers.vendorAdminUserIds(line.payeeId)).map(String);
    const p = (await this.providers.professionalsByIds([line.payeeId])).get(line.payeeId.toHexString());
    return p ? [p.userId.toHexString()] : [];
  }

  /* ---------------------------------------------------------------- reads */

  async list(q: {
    page: number;
    pageSize: number;
    status?: PayrollRunStatus;
  }): Promise<{ items: PayrollRunView[]; meta: PageMeta }> {
    const { docs, meta } = await findPage(this.runs, q.status ? { status: q.status } : {}, q);
    return { items: docs.map(runView), meta };
  }

  async linesOf(runId: string): Promise<PayrollLineView[]> {
    const run = await this.getRun(runId);
    const docs = await this.lines
      .find({ runId: run._id })
      .sort({ payeeName: 1, personName: 1 })
      .lean<LineDoc[]>()
      .exec();
    return docs.map((l) => lineView(l, run));
  }

  /** The employee earnings tab (FR-EMP-05): a professional's own lines. */
  async mine(user: AuthUser): Promise<PayrollLineView[]> {
    const p = await this.providers.professionalOfUser(user.id);
    if (!p) throw new DomainError('PROVIDER_PROFILE_MISSING', 'Create your profile first.');
    return this.linesFor({ payeeType: 'PROFESSIONAL', payeeId: p._id });
  }

  /** FR-PAY-04: what the platform owes a vendor, per worker. */
  async vendorStatement(user: AuthUser): Promise<VendorPayrollStatement> {
    const [vendorId] = vendorIdsOf(user);
    if (user.userType !== 'VENDOR' || !vendorId)
      throw new DomainError('PROVIDER_PROFILE_MISSING', 'Create your vendor profile first.');
    const lines = await this.linesFor({ payeeType: 'VENDOR', payeeId: new Types.ObjectId(vendorId) });
    const byRun = new Map<string, VendorPayrollStatement['runs'][number]>();
    for (const l of lines) {
      const r = byRun.get(l.runId) ?? {
        runId: l.runId,
        runNo: l.runNo ?? '',
        periodFrom: l.periodFrom ?? '',
        periodTo: l.periodTo ?? '',
        netPaise: 0,
        paidPaise: 0,
        lines: [],
      };
      r.netPaise += l.netPaise;
      if (l.status === 'PAID') r.paidPaise += l.netPaise;
      r.lines.push(l);
      byRun.set(l.runId, r);
    }
    return { runs: [...byRun.values()] };
  }

  private async linesFor(filter: FilterQuery<LineDoc>): Promise<PayrollLineView[]> {
    const docs = await this.lines.find(filter).sort({ createdAt: -1 }).limit(200).lean<LineDoc[]>().exec();
    const runs = new Map(
      (
        await this.runs
          .find({
            _id: { $in: docs.map((d) => d.runId) },
            status: { $in: ['APPROVED', 'PARTIALLY_PAID', 'PAID'] },
          })
          .lean<RunDoc[]>()
          .exec()
      ).map((r) => [r._id.toHexString(), r]),
    );
    // Payees see lines only once the run is approved.
    return docs
      .filter((d) => runs.has(d.runId.toHexString()))
      .map((d) => lineView(d, runs.get(d.runId.toHexString()) as RunDoc));
  }

  /** A payslip for one line; payees may download only their own. */
  async payslipUrl(lineId: string, user: AuthUser | null): Promise<{ url: string }> {
    const line = await this.getLine(lineId);
    const run = await this.getRun(line.runId);
    if (user) {
      const mine =
        line.payeeType === 'PROFESSIONAL'
          ? (await this.providers.professionalOfUser(user.id))?._id.equals(line.payeeId)
          : vendorIdsOf(user).includes(line.payeeId.toHexString());
      if (!mine || run.status === 'CALCULATED' || run.status === 'CANCELLED')
        throw new NotFoundError('Payslip', lineId);
    }
    const pdf = new SimplePdf(`Payslip ${run.runNo}`);
    pdf.text(MARGIN, 841.89 - 60, 'PAYSLIP', 20, 'bold');
    pdf.y = 841.89 - 90;
    pdf.keyValues([
      ['Name', line.personName],
      ...(line.payeeType === 'VENDOR'
        ? ([['Paid to', `${line.payeeName} (vendor)`]] as Array<[string, string]>)
        : []),
      ['Period', `${run.periodFrom} to ${run.periodTo}`],
      ['Payroll run', run.runNo],
      ['Days worked', String(line.days)],
      ['Hours worked', (line.workedMinutes / 60).toFixed(1)],
      ['Overtime hours', (line.overtimeMinutes / 60).toFixed(1)],
    ]);
    pdf.heading('Earnings');
    pdf.keyValues([
      ['Wage', rupees(line.wagePaise)],
      ['Overtime', rupees(line.overtimePaise)],
      ...line.allowances.map((a) => [a.name, rupees(a.amountPaise)] as [string, string]),
      ['Gross', rupees(line.grossPaise)],
    ]);
    if (line.deductions.length) {
      pdf.heading('Deductions');
      pdf.keyValues(line.deductions.map((d) => [d.name, rupees(d.amountPaise)] as [string, string]));
    }
    pdf.heading('Net pay');
    pdf.keyValues([
      ['Net', rupees(line.netPaise)],
      [
        'Status',
        line.status === 'PAID'
          ? `Paid on ${line.paidOn} (ref ${line.transactionRef})`
          : line.status.replace('_', ' ').toLowerCase(),
      ],
    ]);
    const key = `exports/${new Types.ObjectId().toHexString()}`;
    await this.storage.putBuffer(key, pdf.toBuffer(), 'application/pdf');
    const ttl = await this.config.get('documents.downloadUrlTtlSeconds');
    return {
      url: await this.storage.presignDownload(key, ttl, {
        fileName: `payslip-${run.runNo}-${line.personName.replace(/\W+/g, '-')}.pdf`,
        inline: true,
      }),
    };
  }
}

function runView(r: RunDoc): PayrollRunView {
  return {
    id: r._id.toHexString(),
    runNo: r.runNo,
    periodFrom: r.periodFrom,
    periodTo: r.periodTo,
    scope: {
      ...(r.scope?.companyId ? { companyId: r.scope.companyId.toHexString() } : {}),
      ...(r.scope?.jobId ? { jobId: r.scope.jobId.toHexString() } : {}),
    },
    status: r.status,
    totals: r.totals,
    preparedBy: r.preparedBy.toHexString(),
    ...(r.approvedBy ? { approvedBy: r.approvedBy.toHexString() } : {}),
    ...(r.approvedAt ? { approvedAt: r.approvedAt.toISOString() } : {}),
    createdAt: r.createdAt.toISOString(),
    version: r.version,
  };
}

function lineView(l: LineDoc, run: RunDoc): PayrollLineView {
  return {
    id: l._id.toHexString(),
    runId: l.runId.toHexString(),
    runNo: run.runNo,
    periodFrom: run.periodFrom,
    periodTo: run.periodTo,
    payeeType: l.payeeType,
    payeeId: l.payeeId.toHexString(),
    payeeName: l.payeeName,
    personName: l.personName,
    assignmentIds: l.assignmentIds.map(String),
    days: l.days,
    workedMinutes: l.workedMinutes,
    overtimeMinutes: l.overtimeMinutes,
    wagePaise: l.wagePaise,
    overtimePaise: l.overtimePaise,
    allowances: l.allowances,
    deductions: l.deductions,
    grossPaise: l.grossPaise,
    netPaise: l.netPaise,
    status: l.status,
    ...(l.paidOn ? { paidOn: l.paidOn } : {}),
    ...(l.transactionRef ? { transactionRef: l.transactionRef } : {}),
    ...(l.holdReason ? { holdReason: l.holdReason } : {}),
  };
}

/* ================================================================ controllers */

class CreateDto extends createZodDto(payrollRunCreateSchema) {}
class ListDto extends createZodDto(payrollRunListQuerySchema) {}
class PaidDto extends createZodDto(payrollMarkPaidSchema) {}
class HoldDto extends createZodDto(payrollHoldSchema) {}

@ApiTags('Payroll (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin')
export class AdminPayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @Post('payroll-runs')
  @RequirePermissions('payroll.prepare')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(CreateDto)
  async create(
    @Body() dto: CreateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<PayrollRunView> {
    return runView(await this.payroll.create(dto, user, ctx));
  }

  @Get('payroll-runs')
  @RequirePermissions('payroll.read')
  @ApiZodQuery(ListDto)
  async list(@Query() q: ListDto): Promise<PagedResult<PayrollRunView>> {
    const { items, meta } = await this.payroll.list(q);
    return new PagedResult(items, meta);
  }

  @Get('payroll-runs/:id')
  @RequirePermissions('payroll.read')
  async get(@Param('id') id: string): Promise<PayrollRunView> {
    return runView(await this.payroll.getRun(id));
  }

  @Get('payroll-runs/:id/lines')
  @RequirePermissions('payroll.read')
  lines(@Param('id') id: string): Promise<PayrollLineView[]> {
    return this.payroll.linesOf(id);
  }

  @Post('payroll-runs/:id/approve')
  @HttpCode(200)
  @RequirePermissions('payroll.approve')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  async approve(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<PayrollRunView> {
    return runView(await this.payroll.approve(id, user, ctx));
  }

  @Post('payroll-runs/:id/cancel')
  @HttpCode(200)
  @RequirePermissions('payroll.prepare')
  async cancel(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<PayrollRunView> {
    return runView(await this.payroll.cancel(id, user, ctx));
  }

  @Post('payroll-lines/:id/mark-paid')
  @HttpCode(200)
  @RequirePermissions('payroll.pay')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(PaidDto)
  async markPaid(
    @Param('id') id: string,
    @Body() dto: PaidDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<{ id: string; status: string }> {
    const l = await this.payroll.markPaid(id, dto, user, ctx);
    return { id, status: l.status };
  }

  @Post('payroll-lines/:id/hold')
  @HttpCode(200)
  @RequirePermissions('payroll.pay')
  @ApiZodBody(HoldDto)
  async hold(
    @Param('id') id: string,
    @Body() dto: HoldDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<{ id: string; status: string }> {
    return { id, status: (await this.payroll.hold(id, dto.reason, user, ctx)).status };
  }

  @Post('payroll-lines/:id/release')
  @HttpCode(200)
  @RequirePermissions('payroll.pay')
  async release(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<{ id: string; status: string }> {
    return { id, status: (await this.payroll.hold(id, null, user, ctx)).status };
  }

  @Get('payroll-lines/:id/payslip-url')
  @RequirePermissions('payroll.read')
  payslip(@Param('id') id: string): Promise<{ url: string }> {
    return this.payroll.payslipUrl(id, null);
  }
}

@ApiTags('Payroll')
@ApiBearerAuth()
@Controller()
export class MyPayrollController {
  constructor(private readonly payroll: PayrollService) {}

  /** Employee earnings (FR-EMP-05). */
  @Get('payroll/me')
  @RequirePermissions('profile.self')
  mine(@CurrentUser() user: AuthUser): Promise<PayrollLineView[]> {
    return this.payroll.mine(user);
  }

  @Get('vendors/me/payroll')
  @RequirePermissions('vendor.manage')
  vendor(@CurrentUser() user: AuthUser): Promise<VendorPayrollStatement> {
    return this.payroll.vendorStatement(user);
  }

  @Get('payroll/lines/:id/payslip-url')
  payslip(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<{ url: string }> {
    return this.payroll.payslipUrl(id, user);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PAYROLL_RUN_MODEL, schema: runSchema },
      { name: PAYROLL_LINE_MODEL, schema: lineSchema },
    ]),
    AllocationModule,
    ExecutionModule,
    NotificationsModule,
  ],
  controllers: [AdminPayrollController, MyPayrollController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}
