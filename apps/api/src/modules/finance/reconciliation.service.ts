import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';
import { Types, type Connection, type FilterQuery, type Model } from 'mongoose';
import type { z } from 'zod';
import {
  reconItemListQuerySchema,
  type BankStatementInput,
  type PageMeta,
  type ReconItemView,
  type ReconResult,
  type ReconRunView,
  type ReconSource,
  type StatementField,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { isPlatformUser } from '../../core/auth/guards';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { addDays, findPage, todayIn } from '../../core/database/query';
import { SequenceService } from '../../core/database/sequence.service';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { PaymentGateway } from '../../core/finance/payment-gateway';
import { DocumentsService } from '../documents/documents.service';
import {
  matchBankLine,
  parseAmountToPaise,
  parseCsv,
  parseStatementDate,
  type DateFormat,
  type MatchCandidate,
} from './domain';
import {
  BANK_LINE_MODEL,
  BUSINESS_PAYMENT_MODEL,
  RECON_ITEM_MODEL,
  RECON_RUN_MODEL,
  type BankLineDoc,
  type BusinessPaymentDoc,
  type ReconItemDoc,
  type ReconRunDoc,
} from './schemas';

/** The registration payment fields reconciliation reads (that collection belongs to Registrations). */
interface RegistrationPaymentRow {
  _id: Types.ObjectId;
  mode: 'ONLINE' | 'OFFLINE';
  amountPaise: number;
  status: string;
  gateway?: { orderId: string; paymentId?: string };
  offline?: { reference: string; paidOn: string };
  createdAt: Date;
}

interface LocalPayment {
  domain: 'REGISTRATION' | 'BUSINESS';
  paymentId: Types.ObjectId;
  amountPaise: number;
  status: string;
}

const EXCEPTIONS: ReconResult[] = ['MISSING_LOCAL', 'MISSING_EXTERNAL', 'AMOUNT_MISMATCH', 'STATUS_MISMATCH'];
const SUCCESSFUL = ['SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED'];
const IST = (date: string) => new Date(`${date}T00:00:00+05:30`);

/**
 * Payment reconciliation (FR-REC-01..05). Gateway runs compare Razorpay's payments with both local
 * books (registration and business) by payment id; bank runs import a CSV/XLSX statement and match
 * credits to verified offline payments by reference, then by amount within a date tolerance.
 * Every run keeps its items, which are matched by hand or resolved with a note.
 */
@Injectable()
export class ReconciliationService implements OnModuleInit {
  constructor(
    @InjectModel(RECON_RUN_MODEL) private readonly runs: Model<ReconRunDoc>,
    @InjectModel(RECON_ITEM_MODEL) private readonly items: Model<ReconItemDoc>,
    @InjectModel(BANK_LINE_MODEL) private readonly lines: Model<BankLineDoc>,
    @InjectModel(BUSINESS_PAYMENT_MODEL) private readonly payments: Model<BusinessPaymentDoc>,
    @InjectConnection() private readonly connection: Connection,
    private readonly gateway: PaymentGateway,
    private readonly documents: DocumentsService,
    private readonly sequences: SequenceService,
    private readonly config: BusinessConfigService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    // Back-office uploads (bank statements, staff payment proofs) belong to the uploading staff user.
    this.documents.registerOwner('PLATFORM', {
      isOwner: async (user, ownerId) => isPlatformUser(user) && ownerId === user.id,
    });
  }

  private get registrationPayments() {
    return this.connection.collection<RegistrationPaymentRow>('registration_payments');
  }

  private async startRun(
    source: ReconSource,
    from: string,
    to: string,
    by: string | undefined,
    extra: Partial<ReconRunDoc> = {},
  ) {
    const runNo = await this.sequences.formatted(
      'reconciliation_run',
      await this.config.get('reconciliation.prefix'),
      6,
    );
    const [doc] = await this.runs.create([
      {
        runNo,
        source,
        period: { from, to },
        status: 'RUNNING',
        counts: { total: 0, matched: 0, unmatched: 0, exceptions: 0, resolved: 0 },
        ...(by ? { startedBy: new Types.ObjectId(by) } : {}),
        startedAt: new Date(),
        ...extra,
      },
    ]);
    return (doc as unknown as { toObject(): ReconRunDoc }).toObject();
  }

  private async refreshCounts(runId: Types.ObjectId): Promise<void> {
    const rows = await this.items
      .aggregate<{
        _id: ReconResult;
        n: number;
        resolved: number;
      }>([
        { $match: { runId } },
        {
          $group: {
            _id: '$result',
            n: { $sum: 1 },
            resolved: { $sum: { $cond: [{ $ifNull: ['$resolution', false] }, 1, 0] } },
          },
        },
      ])
      .exec();
    const by = (r: ReconResult[]) => rows.filter((x) => r.includes(x._id)).reduce((a, x) => a + x.n, 0);
    await this.runs.updateOne(
      { _id: runId },
      {
        $set: {
          counts: {
            total: rows.reduce((a, x) => a + x.n, 0),
            matched: by(['MATCHED']),
            unmatched: by(['UNMATCHED']),
            exceptions: by(EXCEPTIONS),
            resolved: rows.reduce((a, x) => a + x.resolved, 0),
          },
        },
      },
    );
  }

  private async markBusiness(
    paymentIds: Types.ObjectId[],
    status: 'MATCHED' | 'EXCEPTION',
    itemIds?: Map<string, Types.ObjectId>,
  ) {
    for (const id of paymentIds)
      await this.payments.updateOne(
        { _id: id },
        {
          $set: {
            reconciliation: {
              status,
              ...(itemIds?.get(id.toHexString()) ? { itemId: itemIds.get(id.toHexString()) } : {}),
            },
          },
        },
      );
  }

  /* ---------------------------------------------------------------- gateway (FR-REC-01, FR-REC-05) */

  async gatewayRun(
    from: string,
    to: string,
    user: AuthUser | null,
    ctx: AuditContext = {},
  ): Promise<ReconRunDoc> {
    const run = await this.startRun('RAZORPAY_PAYMENTS', from, to, user?.id);
    try {
      const start = IST(from);
      const end = IST(addDays(to, 1));
      const external = await this.gateway.listPayments(start, end);
      const ids = external.map((e) => e.id);
      const [biz, reg] = await Promise.all([
        this.payments
          .find({
            mode: 'ONLINE',
            $or: [
              { 'gateway.paymentId': { $in: ids } },
              { status: { $in: SUCCESSFUL }, createdAt: { $gte: start, $lt: end } },
            ],
          })
          .lean<BusinessPaymentDoc[]>()
          .exec(),
        this.registrationPayments
          .find({
            mode: 'ONLINE',
            $or: [
              { 'gateway.paymentId': { $in: ids } },
              { status: { $in: SUCCESSFUL }, createdAt: { $gte: start, $lt: end } },
            ],
          })
          .toArray(),
      ]);
      const local = new Map<string, LocalPayment & { gatewayId?: string }>();
      for (const p of biz)
        local.set(`B:${p._id.toHexString()}`, {
          domain: 'BUSINESS',
          paymentId: p._id,
          amountPaise: p.amountPaise,
          status: p.status,
          ...(p.gateway?.paymentId ? { gatewayId: p.gateway.paymentId } : {}),
        });
      for (const p of reg)
        local.set(`R:${p._id.toHexString()}`, {
          domain: 'REGISTRATION',
          paymentId: p._id,
          amountPaise: p.amountPaise,
          status: p.status,
          ...(p.gateway?.paymentId ? { gatewayId: p.gateway.paymentId } : {}),
        });
      const byGatewayId = new Map(
        [...local.values()].filter((l) => l.gatewayId).map((l) => [l.gatewayId as string, l]),
      );
      const seen = new Set<string>();
      const docs: Array<Omit<ReconItemDoc, '_id'>> = [];
      for (const e of external) {
        const l = byGatewayId.get(e.id);
        const base = {
          runId: run._id,
          externalRef: e.id,
          externalAmountPaise: e.amountPaise,
          externalDate: todayIn('Asia/Kolkata', e.createdAt),
          externalStatus: e.status,
        };
        if (!l) {
          // A failed attempt with no local record is normal; only captured money must exist locally.
          if (e.status === 'captured') docs.push({ ...base, result: 'MISSING_LOCAL' });
          continue;
        }
        seen.add(l.paymentId.toHexString());
        const localOk = SUCCESSFUL.includes(l.status);
        const result: ReconResult =
          l.amountPaise !== e.amountPaise
            ? 'AMOUNT_MISMATCH'
            : (e.status === 'captured' || e.status === 'refunded') !== localOk
              ? 'STATUS_MISMATCH'
              : 'MATCHED';
        docs.push({
          ...base,
          local: { domain: l.domain, paymentId: l.paymentId, amountPaise: l.amountPaise, status: l.status },
          result,
          ...(result === 'MATCHED' ? { matchMethod: 'AUTO_REF' as const } : {}),
        });
      }
      for (const l of local.values())
        if (!seen.has(l.paymentId.toHexString()) && SUCCESSFUL.includes(l.status))
          docs.push({
            runId: run._id,
            local: { domain: l.domain, paymentId: l.paymentId, amountPaise: l.amountPaise, status: l.status },
            result: 'MISSING_EXTERNAL',
          });
      const inserted = docs.length ? await this.items.insertMany(docs) : [];
      const itemIds = new Map(
        inserted.flatMap((d) =>
          d.local?.domain === 'BUSINESS' ? [[d.local.paymentId.toHexString(), d._id as Types.ObjectId]] : [],
        ) as Array<[string, Types.ObjectId]>,
      );
      await this.markBusiness(
        docs
          .filter((d) => d.local?.domain === 'BUSINESS' && d.result === 'MATCHED')
          .map((d) => d.local?.paymentId as Types.ObjectId),
        'MATCHED',
        itemIds,
      );
      await this.markBusiness(
        docs
          .filter((d) => d.local?.domain === 'BUSINESS' && d.result !== 'MATCHED')
          .map((d) => d.local?.paymentId as Types.ObjectId),
        'EXCEPTION',
        itemIds,
      );
      await this.refreshCounts(run._id);
      await this.runs.updateOne({ _id: run._id }, { $set: { status: 'COMPLETED', completedAt: new Date() } });
      await this.audit.record({
        actor: user ? actorFromUser(user) : { system: 'reconciliation:daily' },
        action: 'reconciliation.gateway_run',
        entityType: 'ReconciliationRun',
        entityId: run._id.toHexString(),
        after: { from, to, external: external.length, items: docs.length },
        isFinancial: true,
        context: ctx,
      });
    } catch (err) {
      await this.runs.updateOne(
        { _id: run._id },
        {
          $set: {
            status: 'FAILED',
            error: err instanceof Error ? err.message : 'Failed',
            completedAt: new Date(),
          },
        },
      );
      throw err;
    }
    return this.getRun(run._id);
  }

  /** The daily job: yesterday's gateway payments (IST). */
  async dailyGatewayRun(): Promise<void> {
    const yesterday = addDays(todayIn(), -1);
    const done = await this.runs.exists({
      source: 'RAZORPAY_PAYMENTS',
      'period.from': yesterday,
      'period.to': yesterday,
      startedBy: { $exists: false },
      status: 'COMPLETED',
    });
    if (!done) await this.gatewayRun(yesterday, yesterday, null);
  }

  /* ---------------------------------------------------------------- bank statements (FR-REC-02) */

  private async readRows(buffer: Buffer, mime: string): Promise<unknown[][]> {
    if (mime === 'text/csv') return parseCsv(buffer.toString('utf8'));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) return [];
    const rows: unknown[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const values = (row.values as unknown[]).slice(1).map((v) => {
        if (v && typeof v === 'object' && !(v instanceof Date)) {
          const o = v as { result?: unknown; text?: unknown; richText?: Array<{ text: string }> };
          if (o.richText) return o.richText.map((r) => r.text).join('');
          return o.result ?? o.text ?? '';
        }
        return v ?? '';
      });
      rows.push(values);
    });
    return rows;
  }

  async importStatement(input: BankStatementInput, user: AuthUser, ctx: AuditContext): Promise<ReconRunDoc> {
    const { buffer, mime } = await this.documents.contentOf(
      input.statementDocId,
      'PLATFORM',
      user.id,
      'BANK_STATEMENT',
    );
    let rows: unknown[][];
    try {
      rows = await this.readRows(buffer, mime);
    } catch {
      throw new DomainError(
        'STATEMENT_UNREADABLE',
        'The statement could not be read. Upload a CSV or XLSX file.',
      );
    }
    const header = (rows[0] ?? []).map((h) => String(h).trim().toLowerCase());
    const col = (f: StatementField) => {
      const name = input.columnMapping[f];
      return name ? header.indexOf(name.trim().toLowerCase()) : -1;
    };
    const missing = (
      ['date', ...(input.columnMapping.amount ? ['amount'] : ['credit'])] as StatementField[]
    ).filter((f) => col(f) < 0);
    if (missing.length)
      throw new DomainError(
        'STATEMENT_UNREADABLE',
        `Columns not found in the file: ${missing.map((f) => input.columnMapping[f]).join(', ')}.`,
        [{ field: 'columnMapping' }],
      );
    const fmt = (input.dateFormat ?? 'DD/MM/YYYY') as DateFormat;
    const parsed: Array<Omit<BankLineDoc, '_id' | 'runId' | 'status'>> = [];
    // Dedup on the raw row (not the mapped fields), so re-importing with another mapping adds nothing;
    // identical rows within one file are numbered so genuine repeats are kept.
    const seen = new Map<string, number>();
    rows.slice(1).forEach((r, i) => {
      const cell = (f: StatementField) => (col(f) >= 0 ? r[col(f)] : undefined);
      const date = parseStatementDate(cell('date') as string | Date, fmt);
      let credit = 0;
      let debit = 0;
      if (input.columnMapping.amount) {
        const amt = parseAmountToPaise(cell('amount') as string | number);
        if (amt !== null && amt >= 0) credit = amt;
        else if (amt !== null) debit = -amt;
      } else {
        credit = Math.abs(parseAmountToPaise(cell('credit') as string | number) ?? 0);
        debit = Math.abs(parseAmountToPaise(cell('debit') as string | number) ?? 0);
      }
      if (!date || (credit === 0 && debit === 0)) return;
      const description = String(cell('description') ?? '')
        .trim()
        .slice(0, 500);
      const reference = String(cell('reference') ?? '')
        .trim()
        .slice(0, 100);
      const balance = parseAmountToPaise(cell('balance') as string | number);
      const raw = r.map((c) => (c instanceof Date ? c.toISOString() : String(c ?? '').trim())).join('');
      const n = (seen.get(raw) ?? 0) + 1;
      seen.set(raw, n);
      parsed.push({
        lineNo: i + 2,
        txnDate: date,
        description,
        ...(reference ? { reference } : {}),
        creditPaise: credit,
        debitPaise: debit,
        ...(balance !== null ? { balancePaise: balance } : {}),
        hash: createHash('sha256').update(`${raw}#${n}`).digest('hex'),
      });
    });
    if (parsed.length === 0)
      throw new DomainError('STATEMENT_UNREADABLE', 'No transactions were found with this column mapping.');

    const run = await this.startRun('BANK_STATEMENT', input.from, input.to, user.id, {
      statementDocId: new Types.ObjectId(input.statementDocId),
      columnMapping: input.columnMapping,
    });
    const existing = new Set(
      (
        await this.lines
          .find({ hash: { $in: parsed.map((p) => p.hash) } }, { hash: 1 })
          .lean<BankLineDoc[]>()
          .exec()
      ).map((l) => l.hash),
    );
    const fresh = parsed.filter((p) => !existing.has(p.hash));
    const saved = fresh.length
      ? ((await this.lines.insertMany(
          fresh.map((p) => ({ ...p, runId: run._id, status: p.creditPaise > 0 ? 'UNMATCHED' : 'IGNORED' })),
        )) as unknown as BankLineDoc[])
      : [];

    // Candidates: verified offline money, in both books, near the period and not matched before.
    const tol = await this.config.get('reconciliation.dateToleranceDays');
    const lo = addDays(input.from, -tol);
    const hi = addDays(input.to, tol);
    const [biz, reg, matchedBefore] = await Promise.all([
      this.payments
        .find({
          mode: 'OFFLINE',
          status: { $in: SUCCESSFUL },
          'offline.paidOn': { $gte: lo, $lte: hi },
          'reconciliation.status': { $ne: 'MATCHED' },
        })
        .lean<BusinessPaymentDoc[]>()
        .exec(),
      this.registrationPayments
        .find({ mode: 'OFFLINE', status: { $in: SUCCESSFUL }, 'offline.paidOn': { $gte: lo, $lte: hi } })
        .toArray(),
      this.items.distinct('local.paymentId', { result: 'MATCHED', 'local.domain': 'REGISTRATION' }),
    ]);
    const done = new Set(matchedBefore.map(String));
    const candidates = new Map<string, MatchCandidate & LocalPayment>();
    for (const p of biz)
      candidates.set(`B:${p._id.toHexString()}`, {
        key: `B:${p._id.toHexString()}`,
        reference: p.offline?.reference ?? '',
        amountPaise: p.amountPaise,
        date: p.offline?.paidOn ?? '',
        domain: 'BUSINESS',
        paymentId: p._id,
        status: p.status,
      });
    for (const p of reg)
      if (!done.has(p._id.toHexString()))
        candidates.set(`R:${p._id.toHexString()}`, {
          key: `R:${p._id.toHexString()}`,
          reference: p.offline?.reference ?? '',
          amountPaise: p.amountPaise,
          date: p.offline?.paidOn ?? '',
          domain: 'REGISTRATION',
          paymentId: p._id,
          status: p.status,
        });

    const docs: Array<Omit<ReconItemDoc, '_id'>> = [];
    const matchedBiz: Types.ObjectId[] = [];
    for (const line of saved.filter((l) => l.creditPaise > 0)) {
      const m = matchBankLine(line, [...candidates.values()], tol);
      const base = {
        runId: run._id,
        bankLineId: line._id,
        ...(line.reference ? { externalRef: line.reference } : {}),
        externalAmountPaise: line.creditPaise,
        externalDate: line.txnDate,
        description: line.description,
      };
      const c = m ? candidates.get(m.key) : undefined;
      if (m && c) {
        candidates.delete(m.key);
        docs.push({
          ...base,
          local: { domain: c.domain, paymentId: c.paymentId, amountPaise: c.amountPaise, status: c.status },
          result: 'MATCHED',
          matchMethod: m.method,
        });
        await this.lines.updateOne({ _id: line._id }, { $set: { status: 'MATCHED' } });
        if (c.domain === 'BUSINESS') matchedBiz.push(c.paymentId);
      } else docs.push({ ...base, result: 'UNMATCHED' });
    }
    // Verified payments in the period that the bank never shows.
    for (const c of candidates.values())
      if (c.date >= input.from && c.date <= input.to)
        docs.push({
          runId: run._id,
          externalRef: c.reference,
          local: { domain: c.domain, paymentId: c.paymentId, amountPaise: c.amountPaise, status: c.status },
          result: 'MISSING_EXTERNAL',
        });
    if (docs.length) await this.items.insertMany(docs);
    await this.markBusiness(matchedBiz, 'MATCHED');
    await this.refreshCounts(run._id);
    await this.runs.updateOne({ _id: run._id }, { $set: { status: 'COMPLETED', completedAt: new Date() } });
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'reconciliation.bank_statement',
      entityType: 'ReconciliationRun',
      entityId: run._id.toHexString(),
      after: {
        lines: parsed.length,
        imported: saved.length,
        duplicates: parsed.length - fresh.length,
        matched: matchedBiz.length,
      },
      isFinancial: true,
      context: ctx,
    });
    return this.getRun(run._id);
  }

  /* ---------------------------------------------------------------- manual work (FR-REC-02/03) */

  async match(
    itemId: string,
    input: { domain: 'REGISTRATION' | 'BUSINESS'; paymentId: string },
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<ReconItemDoc> {
    const item = await this.getItem(itemId);
    if (item.result === 'MATCHED')
      throw new DomainError('INVALID_STATE_TRANSITION', 'This item is already matched.');
    const id = new Types.ObjectId(input.paymentId);
    const p =
      input.domain === 'BUSINESS'
        ? await this.payments.findById(id).lean<BusinessPaymentDoc>().exec()
        : await this.registrationPayments.findOne({ _id: id });
    if (!p) throw new NotFoundError('Payment', input.paymentId);
    const updated = await this.items
      .findOneAndUpdate(
        { _id: item._id, result: { $ne: 'MATCHED' } },
        {
          $set: {
            local: { domain: input.domain, paymentId: id, amountPaise: p.amountPaise, status: p.status },
            result: 'MATCHED',
            matchMethod: 'MANUAL',
            resolution: {
              status: 'RESOLVED',
              note: 'Matched by hand',
              by: new Types.ObjectId(user.id),
              at: new Date(),
            },
          },
        },
        { new: true },
      )
      .lean<ReconItemDoc>()
      .exec();
    if (!updated)
      throw new DomainError('CONCURRENT_MODIFICATION', 'This item changed at the same time. Reload.');
    if (item.bankLineId)
      await this.lines.updateOne({ _id: item.bankLineId }, { $set: { status: 'MATCHED' } });
    if (input.domain === 'BUSINESS')
      await this.markBusiness([id], 'MATCHED', new Map([[id.toHexString(), item._id]]));
    await this.refreshCounts(item.runId);
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'reconciliation.match',
      entityType: 'ReconciliationItem',
      entityId: itemId,
      after: input,
      isFinancial: true,
      context: ctx,
    });
    return updated;
  }

  async resolve(itemId: string, note: string, user: AuthUser, ctx: AuditContext): Promise<ReconItemDoc> {
    const item = await this.getItem(itemId);
    const updated = await this.items
      .findOneAndUpdate(
        { _id: item._id },
        {
          $set: { resolution: { status: 'RESOLVED', note, by: new Types.ObjectId(user.id), at: new Date() } },
        },
        { new: true },
      )
      .lean<ReconItemDoc>()
      .exec();
    await this.refreshCounts(item.runId);
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'reconciliation.resolve',
      entityType: 'ReconciliationItem',
      entityId: itemId,
      reason: note,
      isFinancial: true,
      context: ctx,
    });
    return updated as ReconItemDoc;
  }

  /* ---------------------------------------------------------------- reads */

  async getRun(id: string | Types.ObjectId): Promise<ReconRunDoc> {
    const doc = Types.ObjectId.isValid(id) ? await this.runs.findById(id).lean<ReconRunDoc>().exec() : null;
    if (!doc) throw new NotFoundError('Reconciliation run', String(id));
    return doc;
  }

  private async getItem(id: string): Promise<ReconItemDoc> {
    const doc = Types.ObjectId.isValid(id) ? await this.items.findById(id).lean<ReconItemDoc>().exec() : null;
    if (!doc) throw new NotFoundError('Reconciliation item', id);
    return doc;
  }

  async listRuns(q: { page: number; pageSize: number }): Promise<{ items: ReconRunView[]; meta: PageMeta }> {
    const { docs, meta } = await findPage(this.runs, {}, q, { startedAt: -1, _id: -1 });
    return { items: docs.map(runView), meta };
  }

  async listItems(
    runId: string,
    q: z.infer<typeof reconItemListQuerySchema>,
  ): Promise<{ items: ReconItemView[]; meta: PageMeta }> {
    const run = await this.getRun(runId);
    const filter: FilterQuery<ReconItemDoc> = { runId: run._id };
    if (q.result) filter.result = q.result;
    if (q.open === 'true') {
      filter.result = q.result ?? { $ne: 'MATCHED' };
      filter.resolution = { $exists: false };
    }
    const { docs, meta } = await findPage(this.items, filter, q, { _id: 1 });
    const bizNos = new Map(
      (
        await this.payments
          .find(
            {
              _id: { $in: docs.flatMap((d) => (d.local?.domain === 'BUSINESS' ? [d.local.paymentId] : [])) },
            },
            { paymentNo: 1 },
          )
          .lean<BusinessPaymentDoc[]>()
          .exec()
      ).map((p) => [p._id.toHexString(), p.paymentNo]),
    );
    return {
      items: docs.map((d) => ({
        id: d._id.toHexString(),
        runId: d.runId.toHexString(),
        ...(d.externalRef ? { externalRef: d.externalRef } : {}),
        ...(d.externalAmountPaise !== undefined ? { externalAmountPaise: d.externalAmountPaise } : {}),
        ...(d.externalDate ? { externalDate: d.externalDate } : {}),
        ...(d.externalStatus ? { externalStatus: d.externalStatus } : {}),
        ...(d.description ? { description: d.description } : {}),
        ...(d.local
          ? {
              local: {
                domain: d.local.domain,
                paymentId: d.local.paymentId.toHexString(),
                ...(bizNos.get(d.local.paymentId.toHexString())
                  ? { paymentNo: bizNos.get(d.local.paymentId.toHexString()) }
                  : {}),
                amountPaise: d.local.amountPaise,
                status: d.local.status,
              },
            }
          : {}),
        result: d.result,
        ...(d.matchMethod ? { matchMethod: d.matchMethod } : {}),
        ...(d.resolution
          ? { resolution: { note: d.resolution.note, at: new Date(d.resolution.at).toISOString() } }
          : {}),
      })),
      meta,
    };
  }
}

export function runView(d: ReconRunDoc): ReconRunView {
  return {
    id: d._id.toHexString(),
    runNo: d.runNo,
    source: d.source,
    period: d.period,
    status: d.status,
    counts: d.counts,
    ...(d.startedBy ? { startedBy: d.startedBy.toHexString() } : {}),
    startedAt: d.startedAt.toISOString(),
    ...(d.completedAt ? { completedAt: d.completedAt.toISOString() } : {}),
    ...(d.error ? { error: d.error } : {}),
  };
}
