import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Types, type Connection } from 'mongoose';
import {
  REPORT_DEFINITIONS,
  type AdminKpisView,
  type ProviderType,
  type ReportCell,
  type ReportColumnView,
  type ReportDefinition,
  type ReportFilter,
  type ReportKey,
  type ReportResult,
} from '@bijliwala/contracts';
import type { AuthUser } from '../../core/auth/auth.types';
import { addressInAreas, GeoScopeService, type GeoAreas } from '../../core/auth/geo-scope.service';
import { hasPermission } from '../../core/auth/guards';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { ForbiddenError, NotFoundError } from '../../core/errors/domain-error';

type Row = Record<string, ReportCell>;
type Filter = Record<string, unknown>;

const TZ = 'Asia/Kolkata';
const DAY_MS = 86_400_000;
const PAID_PAYMENT = ['SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED'];
const OPEN_INVOICE = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'];
const LIVE_JOB = ['OPEN', 'MATCHING', 'ALLOCATING', 'PARTIALLY_STAFFED', 'STAFFED', 'IN_PROGRESS'];
const OPEN_COMPLAINT = ['OPEN', 'IN_PROGRESS', 'REOPENED'];

/** Today's date in IST as YYYY-MM-DD. */
export function istToday(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** Start of an IST calendar day as an instant. */
export function istStart(date: string): Date {
  return new Date(`${date}T00:00:00+05:30`);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Months (YYYY-MM) from the month of `from` to the month of `to`, inclusive. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const endKey = to.slice(0, 7);
  for (let guard = 0; guard < 600; guard++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    out.push(key);
    if (key >= endKey) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * Ageing bucket of an invoice: 0 = not yet due, then one bucket per configured bound and a last
 * bucket beyond the largest bound.
 */
export function ageingBucket(dueDate: string | undefined, today: string, bounds: number[]): number {
  if (!dueDate || dueDate >= today) return 0;
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / DAY_MS);
  const i = bounds.findIndex((b) => days <= b);
  return i === -1 ? bounds.length + 1 : i + 1;
}

export function pct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}

/** Sums of number and money columns. */
export function totalsOf(columns: ReportColumnView[], rows: Row[]): Row {
  const out: Row = {};
  for (const c of columns) {
    if (c.kind === 'number' || c.kind === 'money')
      out[c.key] = rows.reduce((a, r) => a + (typeof r[c.key] === 'number' ? (r[c.key] as number) : 0), 0);
  }
  return out;
}

const col = (key: string, label: string, kind: ReportColumnView['kind'] = 'number'): ReportColumnView => ({
  key,
  label,
  kind,
});

const oid = (id: string) => new Types.ObjectId(id);

/** Resolved inputs shared by every report query. */
export interface ReportContext {
  filter: ReportFilter;
  from: string;
  to: string;
  fromAt: Date;
  /** Exclusive end instant (start of the day after `to`). */
  toAt: Date;
  areas: GeoAreas;
  user: AuthUser;
  limit: number;
}

interface ReportOutput {
  columns: ReportColumnView[];
  rows: Row[];
  chart?: ReportResult['chart'];
  /** Totals are omitted for reports whose rows overlap (e.g. per-provider rankings are fine). */
  noTotals?: boolean;
  totals?: Row;
}

/**
 * Read-only report queries (FR-RPT-01..14, SRS §8.4, §18.5). Every query applies the common
 * filters and the caller's STATE/CITY limits for `report.read` (FR-DEP-02), so a location-scoped
 * admin only ever aggregates records in their area. Money is integer paise.
 */
@Injectable()
export class ReportsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly geo: GeoScopeService,
    private readonly config: BusinessConfigService,
  ) {}

  private col(name: string) {
    return this.connection.collection(name);
  }

  /** Reports the user may run: `report.read` plus each report's extra permission (FR-DEP-03). */
  catalogue(user: AuthUser): ReportDefinition[] {
    return REPORT_DEFINITIONS.filter((d) => !d.extraPermission || hasPermission(user, d.extraPermission));
  }

  assertAllowed(user: AuthUser, key: string): ReportDefinition {
    const def = REPORT_DEFINITIONS.find((d) => d.key === key);
    if (!def) throw new NotFoundError('Report', key);
    if (def.extraPermission && !hasPermission(user, def.extraPermission)) throw new ForbiddenError();
    return def;
  }

  context(user: AuthUser, filter: ReportFilter, limit: number, now = new Date()): ReportContext {
    const to = filter.to ?? istToday(now);
    // Default: the last twelve months, from the first day of the month eleven months back.
    const from = filter.from ?? `${monthsBetween(addDays(to, -334), to)[0]}-01`;
    return {
      filter,
      from,
      to,
      fromAt: istStart(from),
      toAt: istStart(addDays(to, 1)),
      areas: this.geo.areasFor(user, 'report.read', { stateId: filter.stateId, cityId: filter.cityId }),
      user,
      limit,
    };
  }

  async run(user: AuthUser, key: ReportKey, filter: ReportFilter, limit: number): Promise<ReportResult> {
    const def = this.assertAllowed(user, key);
    const ctx = this.context(user, filter, limit);
    const out = await this.query(key, ctx);
    const truncated = out.rows.length > limit;
    const rows = truncated ? out.rows.slice(0, limit) : out.rows;
    return {
      key,
      title: def.title,
      generatedAt: new Date().toISOString(),
      filters: { ...filter, from: ctx.from, to: ctx.to },
      columns: out.columns,
      rows,
      ...(out.noTotals ? {} : { totals: out.totals ?? totalsOf(out.columns, out.rows) }),
      truncated,
      ...(out.chart ? { chart: out.chart } : {}),
      ...(this.geo.isLimited(user, 'report.read') ? { locationLimited: true } : {}),
    };
  }

  private query(key: ReportKey, ctx: ReportContext): Promise<ReportOutput> {
    switch (key) {
      case 'registration-funnel':
        return this.registrationFunnel(ctx);
      case 'registration-revenue':
        return this.registrationRevenue(ctx);
      case 'job-fulfilment':
        return this.jobFulfilment(ctx);
      case 'provider-utilisation':
        return this.providerUtilisation(ctx);
      case 'attendance-summary':
        return this.attendanceSummary(ctx);
      case 'receivables':
        return this.receivables(ctx);
      case 'reconciliation-exceptions':
        return this.reconciliationExceptions(ctx);
      case 'complaints':
        return this.complaints(ctx);
      case 'employees':
        return this.employees(ctx);
      case 'clients':
        return this.clients(ctx);
      case 'deployment':
        return this.deployment(ctx);
      case 'revenue-payouts':
        return this.revenuePayouts(ctx);
      case 'advertising':
        return this.advertising(ctx);
      case 'by-location':
        return this.byLocation(ctx);
    }
  }

  /* ---------------------------------------------------------------- shared filters */

  private createdIn(ctx: ReportContext, field = 'createdAt'): Filter {
    return { [field]: { $gte: ctx.fromAt, $lt: ctx.toAt } };
  }

  private providerTypes(ctx: ReportContext): ProviderType[] {
    return ctx.filter.providerType ? [ctx.filter.providerType] : ['PROFESSIONAL', 'VENDOR'];
  }

  /** Professionals or vendors matching the category and location filters. */
  private providerMatch(ctx: ReportContext, type: ProviderType): Filter {
    const and: Filter[] = [];
    if (ctx.filter.categoryId) and.push({ categoryIds: oid(ctx.filter.categoryId) });
    const geo =
      type === 'PROFESSIONAL' ? this.geo.professionalFilter(ctx.areas) : this.geo.vendorFilter(ctx.areas);
    if (Object.keys(geo).length) and.push(geo);
    return and.length ? { $and: and } : {};
  }

  private providerCollection(type: ProviderType): string {
    return type === 'PROFESSIONAL' ? 'professionals' : 'vendors';
  }

  /** Records that belong to a site and a company: company filter plus location by site. */
  private async siteScoped(
    ctx: ReportContext,
    siteField = 'siteId',
    companyField = 'companyId',
  ): Promise<Filter> {
    const and: Filter[] = [];
    if (ctx.filter.companyId) and.push({ [companyField]: oid(ctx.filter.companyId) });
    const geo = await this.geo.siteFilter(ctx.areas, siteField);
    if (Object.keys(geo).length) and.push(geo);
    return and.length ? { $and: and } : {};
  }

  /** Records that belong to a company: company filter plus location by the client's places. */
  private async companyScoped(ctx: ReportContext, companyField = 'companyId'): Promise<Filter> {
    const and: Filter[] = [];
    if (ctx.filter.companyId) and.push({ [companyField]: oid(ctx.filter.companyId) });
    const geo = await this.geo.companyFilter(ctx.areas, companyField);
    if (Object.keys(geo).length) and.push(geo);
    return and.length ? { $and: and } : {};
  }

  private async names(collection: string, ids: unknown[], field: string): Promise<Map<string, string>> {
    const unique = [...new Map(ids.filter(Boolean).map((i) => [String(i), i])).values()];
    if (!unique.length) return new Map();
    const docs = await this.col(collection)
      .find({ _id: { $in: unique as Types.ObjectId[] } }, { projection: { [field]: 1 } })
      .toArray();
    return new Map(docs.map((d) => [String(d._id), String(d[field] ?? '')]));
  }

  /* ---------------------------------------------------------------- FR-RPT-01 */

  private async registrationFunnel(ctx: ReportContext): Promise<ReportOutput> {
    const rows: Row[] = [];
    for (const type of this.providerTypes(ctx)) {
      const [agg] = await this.col(this.providerCollection(type))
        .aggregate<{
          signUps: number;
          profiles: number;
          paid: number;
          submitted: number;
          approved: number;
        }>([
          { $match: { $and: [this.createdIn(ctx), this.providerMatch(ctx, type)] } },
          {
            $lookup: {
              from: 'provider_registrations',
              let: { pid: '$_id' },
              pipeline: [
                { $match: { $expr: { $eq: ['$providerId', '$$pid'] }, providerType: type } },
                { $project: { payment: 1, verification: 1 } },
                { $limit: 1 },
              ],
              as: 'reg',
            },
          },
          { $set: { reg: { $first: '$reg' } } },
          {
            $group: {
              _id: null,
              signUps: { $sum: 1 },
              profiles: { $sum: { $cond: [{ $ne: ['$status', 'DRAFT'] }, 1, 0] } },
              paid: {
                $sum: {
                  $cond: [
                    { $in: ['$reg.payment.status', ['PAID', 'WAIVED', 'PARTIALLY_REFUNDED', 'REFUNDED']] },
                    1,
                    0,
                  ],
                },
              },
              submitted: {
                $sum: {
                  $cond: [
                    {
                      $in: [
                        '$reg.verification.status',
                        ['PENDING', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED'],
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              approved: { $sum: { $cond: [{ $eq: ['$reg.verification.status', 'APPROVED'] }, 1, 0] } },
            },
          },
        ])
        .toArray();
      const a = agg ?? { signUps: 0, profiles: 0, paid: 0, submitted: 0, approved: 0 };
      rows.push({
        providerType: type === 'PROFESSIONAL' ? 'Technicians' : 'Vendors',
        signUps: a.signUps,
        profiles: a.profiles,
        paid: a.paid,
        submitted: a.submitted,
        approved: a.approved,
        conversion: pct(a.approved, a.signUps),
      });
    }
    return {
      columns: [
        col('providerType', 'Provider type', 'text'),
        col('signUps', 'Sign-ups'),
        col('profiles', 'Profiles completed'),
        col('paid', 'Paid or waived'),
        col('submitted', 'Submitted for verification'),
        col('approved', 'Approved'),
        col('conversion', 'Sign-up to approval', 'percent'),
      ],
      rows,
      chart: {
        labelKey: 'providerType',
        valueKeys: ['signUps', 'profiles', 'paid', 'submitted', 'approved'],
      },
    };
  }

  /* ---------------------------------------------------------------- FR-RPT-02 */

  private async registrationRevenue(ctx: ReportContext): Promise<ReportOutput> {
    const match: Filter = { ...this.createdIn(ctx), status: { $in: PAID_PAYMENT } };
    if (ctx.filter.providerType) match.providerType = ctx.filter.providerType;
    const agg = await this.col('registration_payments')
      .aggregate<{
        _id: { month: string; plan: string };
        payments: number;
        collected: number;
        refunded: number;
      }>([
        { $match: match },
        {
          $lookup: {
            from: 'provider_registrations',
            localField: 'registrationId',
            foreignField: '_id',
            as: 'reg',
          },
        },
        { $set: { reg: { $first: '$reg' } } },
        {
          $group: {
            _id: {
              month: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: TZ } },
              plan: { $ifNull: ['$reg.planSnapshot.name', 'No plan'] },
            },
            payments: { $sum: 1 },
            collected: { $sum: { $ifNull: ['$capturedPaise', '$amountPaise'] } },
            refunded: { $sum: { $ifNull: ['$refundedPaise', 0] } },
          },
        },
        { $sort: { '_id.month': 1, '_id.plan': 1 } },
      ])
      .toArray();
    return {
      columns: [
        col('month', 'Month', 'text'),
        col('plan', 'Plan', 'text'),
        col('payments', 'Payments'),
        col('collected', 'Collected', 'money'),
        col('refunded', 'Refunded', 'money'),
        col('net', 'Net', 'money'),
      ],
      rows: agg.map((a) => ({
        month: a._id.month,
        plan: a._id.plan,
        payments: a.payments,
        collected: a.collected,
        refunded: a.refunded,
        net: a.collected - a.refunded,
      })),
      chart: { labelKey: 'month', valueKeys: ['net'] },
    };
  }

  /* ---------------------------------------------------------------- FR-RPT-03 */

  private async jobFulfilment(ctx: ReportContext): Promise<ReportOutput> {
    const and: Filter[] = [this.createdIn(ctx), { status: { $ne: 'DRAFT' } }, await this.siteScoped(ctx)];
    if (ctx.filter.categoryId) and.push({ categoryId: oid(ctx.filter.categoryId) });
    const jobs = await this.col('jobs')
      .aggregate<{
        _id: Types.ObjectId;
        jobNo: string;
        title: string;
        status: string;
        companyId: Types.ObjectId;
        createdAt: Date;
        required: number;
        confirmed: number;
        staffedAt?: Date;
        sent: number;
        responded: number;
      }>([
        { $match: { $and: and } },
        { $sort: { createdAt: -1 } },
        { $limit: ctx.limit + 1 },
        {
          $lookup: {
            from: 'invitations',
            let: { jid: '$_id' },
            pipeline: [
              { $match: { $expr: { $eq: ['$jobId', '$$jid'] } } },
              {
                $group: {
                  _id: null,
                  sent: { $sum: 1 },
                  responded: {
                    $sum: {
                      $cond: [{ $in: ['$status', ['RESPONDED_INTERESTED', 'RESPONDED_DECLINED']] }, 1, 0],
                    },
                  },
                },
              },
            ],
            as: 'inv',
          },
        },
        {
          $project: {
            jobNo: 1,
            title: 1,
            status: 1,
            companyId: 1,
            createdAt: 1,
            required: { $sum: '$positions.required' },
            confirmed: { $sum: '$positions.confirmed' },
            staffedAt: {
              $min: {
                $map: {
                  input: { $filter: { input: '$statusHistory', cond: { $eq: ['$$this.to', 'STAFFED'] } } },
                  in: '$$this.at',
                },
              },
            },
            sent: { $ifNull: [{ $first: '$inv.sent' }, 0] },
            responded: { $ifNull: [{ $first: '$inv.responded' }, 0] },
          },
        },
      ])
      .toArray();
    const companies = await this.names(
      'companies',
      jobs.map((j) => j.companyId),
      'legalName',
    );
    return {
      columns: [
        col('jobNo', 'Job', 'text'),
        col('title', 'Title', 'text'),
        col('company', 'Client', 'text'),
        col('status', 'Status', 'text'),
        col('required', 'Positions required'),
        col('confirmed', 'Confirmed'),
        col('fillRate', 'Filled', 'percent'),
        col('hoursToStaff', 'Hours to fully staff'),
        col('invitations', 'Invitations sent'),
        col('responses', 'Responses'),
        col('responseRate', 'Response rate', 'percent'),
      ],
      rows: jobs.map((j) => ({
        jobNo: j.jobNo,
        title: j.title,
        company: companies.get(String(j.companyId)) ?? '',
        status: j.status,
        required: j.required,
        confirmed: j.confirmed,
        fillRate: pct(j.confirmed, j.required),
        hoursToStaff: j.staffedAt
          ? Math.round(
              ((new Date(j.staffedAt).getTime() - new Date(j.createdAt).getTime()) / 3_600_000) * 10,
            ) / 10
          : null,
        invitations: j.sent,
        responses: j.responded,
        responseRate: pct(j.responded, j.sent),
      })),
      chart: { labelKey: 'jobNo', valueKeys: ['required', 'confirmed'] },
    };
  }

  /* ---------------------------------------------------------------- FR-RPT-04 */

  private async providerUtilisation(ctx: ReportContext): Promise<ReportOutput> {
    const rows: Row[] = [];
    for (const type of this.providerTypes(ctx)) {
      const idField = type === 'PROFESSIONAL' ? 'professionalId' : 'vendorId';
      const providers = await this.col(this.providerCollection(type))
        .find(
          { $and: [{ status: { $in: ['APPROVED', 'SUSPENDED'] } }, this.providerMatch(ctx, type)] },
          { projection: { fullName: 1, legalName: 1, employeeNo: 1, status: 1, performance: 1 } },
        )
        .toArray();
      if (!providers.length) continue;
      const usage = await this.col('attendance_records')
        .aggregate<{
          _id: Types.ObjectId;
          present: number;
          noShows: number;
          minutes: number;
          assignments: unknown[];
        }>([
          {
            $match: {
              [idField]: { $in: providers.map((p) => p._id) },
              date: { $gte: ctx.from, $lte: ctx.to },
            },
          },
          {
            $group: {
              _id: `$${idField}`,
              present: { $sum: { $cond: [{ $ifNull: ['$checkIn', false] }, 1, 0] } },
              noShows: { $sum: { $cond: ['$noShow', 1, 0] } },
              minutes: { $sum: { $ifNull: ['$workedMinutes', 0] } },
              assignments: { $addToSet: '$assignmentId' },
            },
          },
        ])
        .toArray();
      const byId = new Map(usage.map((u) => [String(u._id), u]));
      for (const p of providers) {
        const u = byId.get(String(p._id));
        const perf = (p.performance ?? {}) as { score?: number; ratingAvg?: number; ratingCount?: number };
        rows.push({
          provider: String(p.fullName ?? p.legalName ?? ''),
          providerType: type === 'PROFESSIONAL' ? 'Technician' : 'Vendor',
          employeeNo: (p.employeeNo as string | undefined) ?? null,
          status: String(p.status),
          assignments: u?.assignments.length ?? 0,
          daysWorked: u?.present ?? 0,
          hoursWorked: u ? Math.round((u.minutes / 60) * 10) / 10 : 0,
          noShows: u?.noShows ?? 0,
          ratingAvg: perf.ratingCount ? Math.round((perf.ratingAvg ?? 0) * 10) / 10 : null,
          score: typeof perf.score === 'number' ? Math.round(perf.score * 10) / 10 : null,
        });
      }
    }
    rows.sort((a, b) => (b.daysWorked as number) - (a.daysWorked as number));
    return {
      columns: [
        col('provider', 'Provider', 'text'),
        col('providerType', 'Type', 'text'),
        col('employeeNo', 'Employee ID', 'text'),
        col('status', 'Status', 'text'),
        col('assignments', 'Assignments'),
        col('daysWorked', 'Days worked'),
        col('hoursWorked', 'Hours worked'),
        col('noShows', 'No-shows'),
        col('ratingAvg', 'Average rating'),
        col('score', 'Performance score'),
      ],
      rows,
      chart: { labelKey: 'provider', valueKeys: ['daysWorked'] },
      noTotals: false,
      totals: totalsOf(
        [col('assignments', ''), col('daysWorked', ''), col('hoursWorked', ''), col('noShows', '')],
        rows,
      ),
    };
  }

  /* ---------------------------------------------------------------- FR-RPT-05 */

  private async attendanceSummary(ctx: ReportContext): Promise<ReportOutput> {
    const agg = await this.col('attendance_records')
      .aggregate<{
        _id: Types.ObjectId;
        siteId: Types.ObjectId;
        companyId: Types.ObjectId;
        records: number;
        present: number;
        late: number;
        noShows: number;
        minutes: number;
        overtime: number;
        people: unknown[];
      }>([
        { $match: { $and: [{ date: { $gte: ctx.from, $lte: ctx.to } }, await this.siteScoped(ctx)] } },
        {
          $group: {
            _id: '$jobId',
            siteId: { $first: '$siteId' },
            companyId: { $first: '$companyId' },
            records: { $sum: 1 },
            present: { $sum: { $cond: [{ $ifNull: ['$checkIn', false] }, 1, 0] } },
            late: { $sum: { $cond: ['$late', 1, 0] } },
            noShows: { $sum: { $cond: ['$noShow', 1, 0] } },
            minutes: { $sum: { $ifNull: ['$workedMinutes', 0] } },
            overtime: { $sum: { $ifNull: ['$overtimeMinutes', 0] } },
            people: { $addToSet: '$personId' },
          },
        },
        { $sort: { present: -1 } },
      ])
      .toArray();
    const [jobs, sites, companies] = await Promise.all([
      this.names(
        'jobs',
        agg.map((a) => a._id),
        'jobNo',
      ),
      this.names(
        'company_sites',
        agg.map((a) => a.siteId),
        'name',
      ),
      this.names(
        'companies',
        agg.map((a) => a.companyId),
        'legalName',
      ),
    ]);
    return {
      columns: [
        col('company', 'Client', 'text'),
        col('site', 'Site', 'text'),
        col('job', 'Job', 'text'),
        col('people', 'People'),
        col('present', 'Present (person-days)'),
        col('late', 'Late'),
        col('noShows', 'No-shows'),
        col('attendanceRate', 'Attendance', 'percent'),
        col('hours', 'Hours worked'),
        col('overtimeHours', 'Overtime hours'),
      ],
      rows: agg.map((a) => ({
        company: companies.get(String(a.companyId)) ?? '',
        site: sites.get(String(a.siteId)) ?? '',
        job: jobs.get(String(a._id)) ?? '',
        people: a.people.length,
        present: a.present,
        late: a.late,
        noShows: a.noShows,
        attendanceRate: pct(a.present, a.present + a.noShows),
        hours: Math.round((a.minutes / 60) * 10) / 10,
        overtimeHours: Math.round((a.overtime / 60) * 10) / 10,
      })),
      chart: { labelKey: 'job', valueKeys: ['present', 'noShows'] },
    };
  }

  /* ---------------------------------------------------------------- FR-RPT-06 */

  private async receivables(ctx: ReportContext): Promise<ReportOutput> {
    const scope = await this.companyScoped(ctx);
    const bounds = [...(await this.config.get('report.receivablesAgeingBucketsDays'))].sort((a, b) => a - b);
    const today = istToday();
    const [invoices, payments, refunds] = await Promise.all([
      this.col('invoices')
        .find(
          { $and: [{ status: { $in: OPEN_INVOICE }, balancePaise: { $gt: 0 } }, scope] },
          { projection: { companyId: 1, balancePaise: 1, dueDate: 1 } },
        )
        .toArray(),
      this.col('business_payments')
        .aggregate<{ _id: { c: Types.ObjectId; mode: string }; amount: number }>([
          { $match: { $and: [this.createdIn(ctx), { status: { $in: PAID_PAYMENT } }, scope] } },
          {
            $group: {
              _id: { c: '$companyId', mode: '$mode' },
              amount: { $sum: { $ifNull: ['$capturedPaise', '$amountPaise'] } },
            },
          },
        ])
        .toArray(),
      this.col('business_refunds')
        .aggregate<{ _id: Types.ObjectId; amount: number }>([
          { $match: { $and: [this.createdIn(ctx), { status: 'PROCESSED' }, scope] } },
          { $group: { _id: '$companyId', amount: { $sum: '$amountPaise' } } },
        ])
        .toArray(),
    ]);
    const bucketKeys = ['current', ...bounds.map((_, i) => `b${i + 1}`), `b${bounds.length + 1}`];
    const rowsById = new Map<string, Row>();
    const rowFor = (id: unknown): Row => {
      const key = String(id);
      let r = rowsById.get(key);
      if (!r) {
        r = { companyId: key, outstanding: 0, collectedOnline: 0, collectedOffline: 0, refunds: 0 };
        for (const b of bucketKeys) r[b] = 0;
        rowsById.set(key, r);
      }
      return r;
    };
    for (const inv of invoices) {
      const r = rowFor(inv.companyId);
      const bal = Number(inv.balancePaise ?? 0);
      r.outstanding = (r.outstanding as number) + bal;
      const b = bucketKeys[ageingBucket(inv.dueDate as string | undefined, today, bounds)]!;
      r[b] = (r[b] as number) + bal;
    }
    for (const p of payments) {
      const r = rowFor(p._id.c);
      const k = p._id.mode === 'ONLINE' ? 'collectedOnline' : 'collectedOffline';
      r[k] = (r[k] as number) + p.amount;
    }
    for (const f of refunds) {
      const r = rowFor(f._id);
      r.refunds = (r.refunds as number) + f.amount;
    }
    const companies = await this.names(
      'companies',
      [...rowsById.keys()].map((k) => oid(k)),
      'legalName',
    );
    const rows = [...rowsById.values()]
      .map(({ companyId, ...r }): Row => ({ company: companies.get(String(companyId)) ?? '', ...r }))
      .sort((a, b) => Number(b.outstanding) - Number(a.outstanding));
    const bucketLabels = [
      'Not yet due',
      ...bounds.map((b, i) => `${i === 0 ? 1 : bounds[i - 1]! + 1}–${b} days overdue`),
      `Over ${bounds[bounds.length - 1]} days overdue`,
    ];
    return {
      columns: [
        col('company', 'Client', 'text'),
        col('outstanding', 'Outstanding', 'money'),
        ...bucketKeys.map((k, i) => col(k, bucketLabels[i]!, 'money')),
        col('collectedOnline', 'Collected online', 'money'),
        col('collectedOffline', 'Collected offline', 'money'),
        col('refunds', 'Refunds', 'money'),
      ],
      rows,
      chart: { labelKey: 'company', valueKeys: ['outstanding'] },
    };
  }

  /* ---------------------------------------------------------------- FR-RPT-07 */

  private async reconciliationExceptions(ctx: ReportContext): Promise<ReportOutput> {
    const runs = await this.col('reconciliation_runs')
      .find(this.createdIn(ctx, 'startedAt'), { projection: { runNo: 1, source: 1, startedAt: 1 } })
      .toArray();
    const byRun = new Map(runs.map((r) => [String(r._id), r]));
    const items = await this.col('reconciliation_items')
      .find(
        {
          runId: { $in: runs.map((r) => r._id) },
          result: { $ne: 'MATCHED' },
          'resolution.status': { $ne: 'RESOLVED' },
        },
        { sort: { _id: -1 }, limit: ctx.limit + 1 },
      )
      .toArray();
    return {
      columns: [
        col('runNo', 'Run', 'text'),
        col('source', 'Source', 'text'),
        col('runDate', 'Run date', 'date'),
        col('result', 'Difference', 'text'),
        col('domain', 'Book', 'text'),
        col('externalRef', 'External reference', 'text'),
        col('externalDate', 'External date', 'date'),
        col('externalAmount', 'External amount', 'money'),
        col('localAmount', 'Our amount', 'money'),
        col('description', 'Description', 'text'),
      ],
      rows: items.map((i) => {
        const run = byRun.get(String(i.runId));
        const local = i.local as { domain?: string; amountPaise?: number } | undefined;
        return {
          runNo: (run?.runNo as string) ?? '',
          source: (run?.source as string) ?? '',
          runDate: run?.startedAt ? istToday(run.startedAt as Date) : null,
          result: String(i.result),
          domain: local?.domain ?? null,
          externalRef: (i.externalRef as string) ?? null,
          externalDate: (i.externalDate as string) ?? null,
          externalAmount: (i.externalAmountPaise as number) ?? null,
          localAmount: local?.amountPaise ?? null,
          description: (i.description as string) ?? null,
        };
      }),
      noTotals: true,
    };
  }

  /* ---------------------------------------------------------------- FR-RPT-08 */

  private async complaints(ctx: ReportContext): Promise<ReportOutput> {
    const now = new Date();
    const agg = await this.col('complaints')
      .aggregate<{
        _id: string;
        total: number;
        open: number;
        overdue: number;
        resolved: number;
        withinSla: number;
      }>([
        { $match: { $and: [this.createdIn(ctx), await this.companyScoped(ctx)] } },
        {
          $group: {
            _id: '$category',
            total: { $sum: 1 },
            open: { $sum: { $cond: [{ $in: ['$status', OPEN_COMPLAINT] }, 1, 0] } },
            overdue: {
              $sum: {
                $cond: [{ $and: [{ $in: ['$status', OPEN_COMPLAINT] }, { $lt: ['$slaDueAt', now] }] }, 1, 0],
              },
            },
            resolved: { $sum: { $cond: [{ $in: ['$status', ['RESOLVED', 'CLOSED']] }, 1, 0] } },
            withinSla: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $in: ['$status', ['RESOLVED', 'CLOSED']] },
                      { $lte: ['$resolution.at', '$slaDueAt'] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
        { $sort: { total: -1 } },
      ])
      .toArray();
    const rows = agg.map((a) => ({
      category: a._id,
      total: a.total,
      open: a.open,
      overdue: a.overdue,
      resolved: a.resolved,
      withinSla: a.withinSla,
      slaCompliance: pct(a.withinSla, a.resolved),
    }));
    const columns = [
      col('category', 'Category', 'text'),
      col('total', 'Complaints'),
      col('open', 'Open'),
      col('overdue', 'Open past SLA'),
      col('resolved', 'Resolved'),
      col('withinSla', 'Resolved within SLA'),
      col('slaCompliance', 'SLA compliance', 'percent'),
    ];
    const totals = totalsOf(columns, rows);
    totals.slaCompliance = pct(totals.withinSla as number, totals.resolved as number);
    return { columns, rows, totals, chart: { labelKey: 'category', valueKeys: ['open', 'resolved'] } };
  }

  /* ---------------------------------------------------------------- FR-RPT-09 */

  private async employees(ctx: ReportContext): Promise<ReportOutput> {
    const rows: Row[] = [];
    for (const type of this.providerTypes(ctx)) {
      const c = this.col(this.providerCollection(type));
      const match = this.providerMatch(ctx, type);
      const [registered, approvedInPeriod, approvedTotal, providerIds] = await Promise.all([
        c.countDocuments({ $and: [this.createdIn(ctx), match] }),
        c.countDocuments({ $and: [this.createdIn(ctx, 'approvedAt'), match] }),
        c.countDocuments({ $and: [{ status: 'APPROVED' }, match] }),
        Object.keys(match).length ? c.distinct('_id', match) : Promise.resolve(null),
      ]);
      const idField = type === 'PROFESSIONAL' ? 'professionalId' : 'vendorId';
      const active = await this.col('assignments').distinct('personId', {
        status: { $in: ['CONFIRMED', 'ACTIVE'] },
        [idField]: providerIds ? { $in: providerIds } : { $exists: true },
      });
      rows.push({
        providerType: type === 'PROFESSIONAL' ? 'Technicians' : 'Vendors',
        registered,
        approvedInPeriod,
        approvedTotal,
        activeManpower: active.length,
      });
    }
    return {
      columns: [
        col('providerType', 'Provider type', 'text'),
        col('registered', 'Registered in period'),
        col('approvedInPeriod', 'Approved in period'),
        col('approvedTotal', 'Approved (all time, current)'),
        col('activeManpower', 'Active manpower now'),
      ],
      rows,
      chart: { labelKey: 'providerType', valueKeys: ['registered', 'approvedInPeriod', 'activeManpower'] },
    };
  }

  /* ---------------------------------------------------------------- FR-RPT-10 */

  private async clients(ctx: ReportContext): Promise<ReportOutput> {
    const byMonth = async (collection: string, match: Filter, dateField = 'createdAt') => {
      const agg = await this.col(collection)
        .aggregate<{ _id: string; n: number }>([
          { $match: match },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m', date: `$${dateField}`, timezone: TZ } },
              n: { $sum: 1 },
            },
          },
        ])
        .toArray();
      return new Map(agg.map((a) => [a._id, a.n]));
    };
    const companyMatch: Filter[] = [this.createdIn(ctx)];
    if (ctx.filter.companyId) companyMatch.push({ _id: oid(ctx.filter.companyId) });
    const companyGeo = await this.geo.companyFilter(ctx.areas, '_id');
    if (Object.keys(companyGeo).length) companyMatch.push(companyGeo);

    const enquiryMatch: Filter[] = [this.createdIn(ctx)];
    if (ctx.filter.companyId) enquiryMatch.push({ companyId: oid(ctx.filter.companyId) });
    const enquiryGeo = await this.geo.enquiryFilter(ctx.areas);
    if (Object.keys(enquiryGeo).length) enquiryMatch.push(enquiryGeo);

    const siteScope = await this.siteScoped(ctx);
    const [clients, requirements, sent, accepted, started] = await Promise.all([
      byMonth('companies', { $and: companyMatch }),
      byMonth('enquiries', { $and: enquiryMatch }),
      byMonth('quotations', { $and: [this.createdIn(ctx, 'sentAt'), siteScope] }, 'sentAt'),
      byMonth(
        'quotations',
        { $and: [this.createdIn(ctx, 'decision.at'), { status: 'ACCEPTED' }, siteScope] },
        'decision.at',
      ),
      byMonth('jobs', { $and: [this.createdIn(ctx), { status: { $ne: 'DRAFT' } }, siteScope] }),
    ]);
    const months = monthsBetween(ctx.from, ctx.to);
    const active = await Promise.all(
      months.map((m) =>
        this.col('jobs').countDocuments({
          $and: [
            { status: { $nin: ['DRAFT', 'CANCELLED'] } },
            { 'schedule.startDate': { $lte: lastDayOfMonth(m) } },
            { 'schedule.endDate': { $gte: `${m}-01` } },
            siteScope,
          ],
        }),
      ),
    );
    const rows = months.map((m, i) => ({
      month: m,
      newClients: clients.get(m) ?? 0,
      requirements: requirements.get(m) ?? 0,
      quotationsSent: sent.get(m) ?? 0,
      quotationsAccepted: accepted.get(m) ?? 0,
      acceptanceRate: pct(accepted.get(m) ?? 0, sent.get(m) ?? 0),
      projectsStarted: started.get(m) ?? 0,
      projectsActive: active[i] ?? 0,
    }));
    const columns = [
      col('month', 'Month', 'text'),
      col('newClients', 'New clients'),
      col('requirements', 'Requirements received'),
      col('quotationsSent', 'Quotations sent'),
      col('quotationsAccepted', 'Quotations accepted'),
      col('acceptanceRate', 'Acceptance rate', 'percent'),
      col('projectsStarted', 'Projects created'),
      col('projectsActive', 'Projects active in month'),
    ];
    const totals = totalsOf(columns, rows);
    delete totals.projectsActive; // a running level, not a sum
    totals.acceptanceRate = pct(totals.quotationsAccepted as number, totals.quotationsSent as number);
    return {
      columns,
      rows,
      totals,
      chart: { labelKey: 'month', valueKeys: ['requirements', 'quotationsSent', 'quotationsAccepted'] },
    };
  }

  /* ---------------------------------------------------------------- FR-RPT-11 */

  private async deployment(ctx: ReportContext): Promise<ReportOutput> {
    const agg = await this.col('attendance_records')
      .aggregate<{
        _id: string;
        people: unknown[];
        present: number;
        late: number;
        noShows: number;
        minutes: number;
      }>([
        { $match: { $and: [{ date: { $gte: ctx.from, $lte: ctx.to } }, await this.siteScoped(ctx)] } },
        {
          $group: {
            _id: { $substrBytes: ['$date', 0, 7] },
            people: { $addToSet: { $cond: [{ $ifNull: ['$checkIn', false] }, '$personId', '$$REMOVE'] } },
            present: { $sum: { $cond: [{ $ifNull: ['$checkIn', false] }, 1, 0] } },
            late: { $sum: { $cond: ['$late', 1, 0] } },
            noShows: { $sum: { $cond: ['$noShow', 1, 0] } },
            minutes: { $sum: { $ifNull: ['$workedMinutes', 0] } },
          },
        },
      ])
      .toArray();
    const byMonth = new Map(agg.map((a) => [a._id, a]));
    const rows = monthsBetween(ctx.from, ctx.to).map((m) => {
      const a = byMonth.get(m);
      return {
        month: m,
        deployed: a?.people.length ?? 0,
        present: a?.present ?? 0,
        late: a?.late ?? 0,
        noShows: a?.noShows ?? 0,
        attendanceRate: a ? pct(a.present, a.present + a.noShows) : null,
        hours: a ? Math.round((a.minutes / 60) * 10) / 10 : 0,
      };
    });
    const columns = [
      col('month', 'Month', 'text'),
      col('deployed', 'People deployed'),
      col('present', 'Person-days present'),
      col('late', 'Late arrivals'),
      col('noShows', 'No-shows'),
      col('attendanceRate', 'Attendance', 'percent'),
      col('hours', 'Hours worked'),
    ];
    const totals = totalsOf(columns, rows);
    delete totals.deployed; // the same person works in many months
    totals.attendanceRate = pct(
      totals.present as number,
      (totals.present as number) + (totals.noShows as number),
    );
    return { columns, rows, totals, chart: { labelKey: 'month', valueKeys: ['present', 'noShows'] } };
  }

  /* ---------------------------------------------------------------- FR-RPT-12 */

  private async revenuePayouts(ctx: ReportContext): Promise<ReportOutput> {
    const scope = await this.companyScoped(ctx);
    const monthOf = (field: string) => ({
      $dateToString: { format: '%Y-%m', date: `$${field}`, timezone: TZ },
    });
    const [invoiced, collected] = await Promise.all([
      this.col('invoices')
        .aggregate<{ _id: string; total: number; balance: number }>([
          {
            $match: {
              $and: [
                {
                  status: { $nin: ['DRAFT', 'CANCELLED', 'VOID'] },
                  issueDate: { $gte: ctx.from, $lte: ctx.to },
                },
                scope,
              ],
            },
          },
          {
            $group: {
              _id: { $substrBytes: ['$issueDate', 0, 7] },
              total: { $sum: '$totalPaise' },
              balance: { $sum: '$balancePaise' },
            },
          },
        ])
        .toArray(),
      this.col('business_payments')
        .aggregate<{ _id: string; amount: number }>([
          { $match: { $and: [this.createdIn(ctx), { status: { $in: PAID_PAYMENT } }, scope] } },
          {
            $group: {
              _id: monthOf('createdAt'),
              amount: { $sum: { $ifNull: ['$capturedPaise', '$amountPaise'] } },
            },
          },
        ])
        .toArray(),
    ]);

    // Payroll lines carry no client or place: limit them through their assignments.
    const lineAnd: Filter[] = [{ status: 'PAID', paidOn: { $gte: ctx.from, $lte: ctx.to } }];
    if (ctx.filter.companyId || ctx.areas.length) {
      const assignmentIds = await this.col('assignments').distinct('_id', await this.siteScoped(ctx));
      lineAnd.push({ assignmentIds: { $in: assignmentIds } });
    }
    const payouts = await this.col('payroll_lines')
      .aggregate<{ _id: { m: string; t: string }; net: number }>([
        { $match: { $and: lineAnd } },
        {
          $group: {
            _id: { m: { $substrBytes: ['$paidOn', 0, 7] }, t: '$payeeType' },
            net: { $sum: '$netPaise' },
          },
        },
      ])
      .toArray();
    const inv = new Map(invoiced.map((a) => [a._id, a]));
    const col2 = new Map(collected.map((a) => [a._id, a.amount]));
    const pay = new Map(payouts.map((p) => [`${p._id.m}|${p._id.t}`, p.net]));
    const rows = monthsBetween(ctx.from, ctx.to).map((m) => ({
      month: m,
      invoiced: inv.get(m)?.total ?? 0,
      collected: col2.get(m) ?? 0,
      outstanding: inv.get(m)?.balance ?? 0,
      employeePayouts: pay.get(`${m}|PROFESSIONAL`) ?? 0,
      vendorPayments: pay.get(`${m}|VENDOR`) ?? 0,
    }));
    return {
      columns: [
        col('month', 'Month', 'text'),
        col('invoiced', 'Invoiced', 'money'),
        col('collected', 'Collected', 'money'),
        col('outstanding', 'Still outstanding (of invoiced)', 'money'),
        col('employeePayouts', 'Employee payouts', 'money'),
        col('vendorPayments', 'Vendor payments', 'money'),
      ],
      rows,
      chart: { labelKey: 'month', valueKeys: ['invoiced', 'collected', 'employeePayouts', 'vendorPayments'] },
    };
  }

  /* ---------------------------------------------------------------- FR-RPT-13 */

  private async advertising(ctx: ReportContext): Promise<ReportOutput> {
    const payments = await this.col('ad_payments')
      .aggregate<{ _id: Types.ObjectId; paid: number; refunded: number }>([
        { $match: { status: 'SUCCESS', paidAt: { $gte: ctx.fromAt, $lt: ctx.toAt } } },
        {
          $group: {
            _id: '$campaignId',
            paid: { $sum: '$amountPaise' },
            refunded: { $sum: '$refundedPaise' },
          },
        },
      ])
      .toArray();
    const campaigns = await this.col('advertiser_campaigns')
      .find(
        {
          deletedAt: null,
          $or: [
            { _id: { $in: payments.map((p) => p._id) } },
            { startDate: { $lte: ctx.to }, endDate: { $gte: ctx.from }, adCampaignId: { $exists: true } },
          ],
        },
        {
          projection: {
            campaignNo: 1,
            name: 1,
            advertiserId: 1,
            status: 1,
            startDate: 1,
            endDate: 1,
            adCampaignId: 1,
          },
        },
      )
      .toArray();
    const stats = await this.col('ad_daily_stats')
      .aggregate<{ _id: Types.ObjectId; impressions: number; clicks: number }>([
        {
          $match: {
            campaignId: { $in: campaigns.flatMap((c) => (c.adCampaignId ? [c.adCampaignId] : [])) },
            date: { $gte: ctx.from, $lte: ctx.to },
          },
        },
        {
          $group: { _id: '$campaignId', impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' } },
        },
      ])
      .toArray();
    const advertisers = await this.names(
      'advertisers',
      campaigns.map((c) => c.advertiserId),
      'brandName',
    );
    const payBy = new Map(payments.map((p) => [String(p._id), p]));
    const statBy = new Map(stats.map((s) => [String(s._id), s]));
    const rows = campaigns
      .map((c) => {
        const p = payBy.get(String(c._id));
        const s = c.adCampaignId ? statBy.get(String(c.adCampaignId)) : undefined;
        return {
          campaignNo: String(c.campaignNo),
          campaign: String(c.name ?? ''),
          advertiser: advertisers.get(String(c.advertiserId)) ?? '',
          status: String(c.status),
          period: `${c.startDate} to ${c.endDate}`,
          paid: p?.paid ?? 0,
          refunded: p?.refunded ?? 0,
          net: (p?.paid ?? 0) - (p?.refunded ?? 0),
          impressions: s?.impressions ?? 0,
          clicks: s?.clicks ?? 0,
          ctr: s ? pct(s.clicks, s.impressions) : null,
        };
      })
      .sort((a, b) => b.net - a.net);
    const columns = [
      col('campaignNo', 'Campaign', 'text'),
      col('campaign', 'Name', 'text'),
      col('advertiser', 'Advertiser', 'text'),
      col('status', 'Status', 'text'),
      col('period', 'Runs', 'text'),
      col('paid', 'Paid', 'money'),
      col('refunded', 'Refunded', 'money'),
      col('net', 'Net revenue', 'money'),
      col('impressions', 'Impressions'),
      col('clicks', 'Clicks'),
      col('ctr', 'Click-through rate', 'percent'),
    ];
    const totals = totalsOf(columns, rows);
    totals.ctr = pct(totals.clicks as number, totals.impressions as number);
    return { columns, rows, totals, chart: { labelKey: 'campaignNo', valueKeys: ['net'] } };
  }

  /* ---------------------------------------------------------------- FR-RPT-14 */

  private async byLocation(ctx: ReportContext): Promise<ReportOutput> {
    const byCity =
      ctx.filter.groupBy === 'city' ||
      (!!ctx.filter.stateId && ctx.filter.groupBy !== 'state') ||
      !!ctx.filter.cityId;
    const key = byCity ? 'cityId' : 'stateId';
    const groupAddress = async (collection: string, field: string, match: Filter) => {
      const agg = await this.col(collection)
        .aggregate<{ _id: unknown; n: number }>([
          { $match: { $and: [match, addressInAreas([field], ctx.areas)] } },
          { $group: { _id: { $toString: `$${field}.${key}` }, n: { $sum: 1 } } },
        ])
        .toArray();
      return new Map(agg.filter((a) => a._id && a._id !== 'null').map((a) => [String(a._id), a.n]));
    };

    // Sites carry the place of everything that happens at them.
    const sites = await this.col('company_sites')
      .find(addressInAreas(['address'], ctx.areas), { projection: { [`address.${key}`]: 1 } })
      .toArray();
    const placeOfSite = new Map(
      sites.flatMap((s) => {
        const v = (s.address as Record<string, unknown> | undefined)?.[key];
        return v ? [[String(s._id), String(v)] as [string, string]] : [];
      }),
    );
    const siteIds = sites.map((s) => s._id);
    const groupBySite = async (collection: string, match: Filter, countDistinct?: string) => {
      const agg = await this.col(collection)
        .aggregate<{ _id: Types.ObjectId; n: number }>([
          { $match: { $and: [match, { siteId: { $in: siteIds } }] } },
          countDistinct
            ? { $group: { _id: { s: '$siteId', d: `$${countDistinct}` } } }
            : { $group: { _id: { s: '$siteId' }, n: { $sum: 1 } } },
          { $group: { _id: '$_id.s', n: { $sum: countDistinct ? 1 : '$n' } } },
        ])
        .toArray();
      const out = new Map<string, number>();
      for (const a of agg) {
        const place = placeOfSite.get(String(a._id));
        if (place) out.set(place, (out.get(place) ?? 0) + a.n);
      }
      return out;
    };

    const [techs, vendors, clients, requirements, projects, presentDays] = await Promise.all([
      groupAddress('professionals', 'address', { status: 'APPROVED' }),
      groupAddress('vendors', 'registeredAddress', { status: 'APPROVED' }),
      groupAddress('companies', 'billingAddress', { status: 'ACTIVE' }),
      groupBySite('enquiries', this.createdIn(ctx)),
      groupBySite('jobs', { status: { $in: LIVE_JOB } }),
      groupBySite('attendance_records', {
        date: { $gte: ctx.from, $lte: ctx.to },
        checkIn: { $exists: true },
      }),
    ]);
    const places = new Set<string>([
      ...techs.keys(),
      ...vendors.keys(),
      ...clients.keys(),
      ...requirements.keys(),
      ...projects.keys(),
      ...presentDays.keys(),
    ]);
    const ids = [...places].filter((p) => Types.ObjectId.isValid(p)).map((p) => oid(p));
    const names = await this.names(byCity ? 'cities' : 'states', ids, 'name');
    const rows = [...places]
      .map((p) => ({
        location: names.get(p) ?? 'Unknown',
        technicians: techs.get(p) ?? 0,
        vendors: vendors.get(p) ?? 0,
        clients: clients.get(p) ?? 0,
        requirements: requirements.get(p) ?? 0,
        activeProjects: projects.get(p) ?? 0,
        presentDays: presentDays.get(p) ?? 0,
      }))
      .sort((a, b) => a.location.localeCompare(b.location));
    return {
      columns: [
        col('location', byCity ? 'City' : 'State', 'text'),
        col('technicians', 'Approved technicians'),
        col('vendors', 'Approved vendors'),
        col('clients', 'Active clients (billing address)'),
        col('requirements', 'Requirements in period'),
        col('activeProjects', 'Active projects'),
        col('presentDays', 'Person-days present in period'),
      ],
      rows,
      chart: { labelKey: 'location', valueKeys: ['technicians', 'activeProjects', 'presentDays'] },
    };
  }

  /* ---------------------------------------------------------------- dashboard KPI tiles */

  /** Admin dashboard tiles (Phase 10), limited to the caller's locations for `report.read`. */
  async adminKpis(user: AuthUser): Promise<AdminKpisView> {
    const areas = this.geo.areasFor(user, 'report.read');
    const today = istToday();
    const monthStart = istStart(`${today.slice(0, 7)}-01`);
    const [siteScope, companyScope, enquiryScope] = await Promise.all([
      this.geo.siteFilter(areas),
      this.geo.companyFilter(areas),
      this.geo.enquiryFilter(areas),
    ]);
    const companyIdScope = await this.geo.companyFilter(areas, '_id');
    const [techs, vendors, clients, enquiries, projects, manpower, present] = await Promise.all([
      this.col('professionals').countDocuments({
        $and: [{ status: 'APPROVED' }, this.geo.professionalFilter(areas)],
      }),
      this.col('vendors').countDocuments({ $and: [{ status: 'APPROVED' }, this.geo.vendorFilter(areas)] }),
      this.col('companies').countDocuments({ $and: [{ status: 'ACTIVE' }, companyIdScope] }),
      this.col('enquiries').countDocuments({
        $and: [{ status: { $in: ['NEW', 'IN_REVIEW'] } }, enquiryScope],
      }),
      this.col('jobs').countDocuments({ $and: [{ status: { $in: LIVE_JOB } }, siteScope] }),
      this.col('assignments').distinct('personId', {
        $and: [
          { status: { $in: ['CONFIRMED', 'ACTIVE'] } },
          { 'schedule.startDate': { $lte: today }, 'schedule.endDate': { $gte: today } },
          siteScope,
        ],
      }),
      this.col('attendance_records').countDocuments({
        $and: [{ date: today, checkIn: { $exists: true } }, siteScope],
      }),
    ]);
    const view: AdminKpisView = {
      generatedAt: new Date().toISOString(),
      locationLimited: areas.length > 0,
      approvedTechnicians: techs,
      approvedVendors: vendors,
      activeClients: clients,
      openEnquiries: enquiries,
      activeProjects: projects,
      activeManpower: manpower.length,
      presentToday: present,
    };
    if (hasPermission(user, 'invoice.read')) {
      const [outstanding, collected] = await Promise.all([
        this.col('invoices')
          .aggregate<{ v: number }>([
            { $match: { $and: [{ status: { $in: OPEN_INVOICE } }, companyScope] } },
            { $group: { _id: null, v: { $sum: '$balancePaise' } } },
          ])
          .toArray(),
        this.col('business_payments')
          .aggregate<{ v: number }>([
            {
              $match: {
                $and: [{ status: { $in: PAID_PAYMENT }, createdAt: { $gte: monthStart } }, companyScope],
              },
            },
            { $group: { _id: null, v: { $sum: { $ifNull: ['$capturedPaise', '$amountPaise'] } } } },
          ])
          .toArray(),
      ]);
      view.outstandingPaise = outstanding[0]?.v ?? 0;
      view.collectedThisMonthPaise = collected[0]?.v ?? 0;
    }
    return view;
  }
}
