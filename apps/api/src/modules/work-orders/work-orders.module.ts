import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Injectable,
  Logger,
  Module,
  Param,
  Patch,
  Post,
  Query,
  UseInterceptors,
  type OnModuleInit,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { Schema, Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import type { z } from 'zod';
import {
  canTransitionWorkOrder,
  companyWorkOrderListQuerySchema,
  DEPLOYABLE_WORK_ORDER_STATUSES,
  WORK_ORDER_STATUSES,
  workOrderListQuerySchema,
  workOrderReasonSchema,
  workOrderSignSchema,
  workOrderUpdateSchema,
  type BillUnit,
  type PageMeta,
  type PaymentTerms,
  type QuotationSchedule,
  type Signatory,
  type WorkOrderSignInput,
  type WorkOrderStatus,
  type WorkOrderUpdateInput,
  type WorkOrderView,
} from '@bijliwala/contracts';
import {
  actorFromUser,
  AuditService,
  type AuditActor,
  type AuditContext,
} from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { CurrentUser, GeoScoped, PlatformOnly, RequirePermissions } from '../../core/auth/decorators';
import { GeoScopeService } from '../../core/auth/geo-scope.service';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { findPage } from '../../core/database/query';
import { SequenceService } from '../../core/database/sequence.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { parseIfMatch } from '../../core/http/if-match';
import { ReqContext } from '../../core/http/request-context';
import { PagedResult } from '../../core/http/response-envelope.interceptor';
import { ApiZodBody, ApiZodQuery, createZodDto } from '../../core/http/zod';
import { Idempotent, IdempotencyInterceptor } from '../../core/idempotency/idempotency.interceptor';
import { DomainEventBus } from '../../core/outbox/event-bus';
import { OutboxService } from '../../core/outbox/outbox.service';
import { StorageService } from '../../core/storage/storage.service';
import { CatalogModule, CatalogService } from '../catalog/catalog.module';
import {
  CompaniesModule,
  CompaniesService,
  requireCompanyScope,
  siteFilterOf,
} from '../companies/companies.module';
import { JobsModule, JobsService, type JobDoc } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { NotificationsService } from '../notifications/notifications.service';
import { RolesService } from '../users/roles.service';
import { UsersModule } from '../users/users.module';
import { renderWorkOrderPdf } from './work-order-pdf';

/* ================================================================ schema (DATABASE §15.4) */

export const WORK_ORDER_MODEL = 'WorkOrder';

export interface WorkOrderLineDoc {
  skillId: Types.ObjectId;
  description: string;
  headcount: number;
  billRatePaise: number;
  unit: BillUnit;
  dutyHours: number;
}

export interface WorkOrderDoc {
  _id: Types.ObjectId;
  workOrderNo: string;
  /** Amendment number (1 = original). */
  version: number;
  isLatest: boolean;
  supersedesId?: Types.ObjectId;
  companyId: Types.ObjectId;
  siteId: Types.ObjectId;
  jobId: Types.ObjectId;
  quotationId?: Types.ObjectId;
  enquiryId?: Types.ObjectId;
  status: WorkOrderStatus;
  terms: {
    lines: WorkOrderLineDoc[];
    contractStart: string;
    contractEnd: string;
    paymentTerms: string;
    overtimeTerms: string;
    replacementTerms: string;
    responsibilities: string;
    taxes: string;
    signatories: Signatory[];
  };
  issuedAt?: Date;
  issuedBy?: Types.ObjectId;
  clientSignature?: {
    userId: Types.ObjectId;
    name: string;
    designation: string;
    at: Date;
    ip?: string;
    userAgent?: string;
  };
  cancellation?: { by: Types.ObjectId; at: Date; reason: string };
  pdf?: { key: string; rev: number; generatedAt: Date };
  createdBy?: Types.ObjectId;
  /** Optimistic concurrency counter (If-Match). */
  rev: number;
  createdAt: Date;
}

const workOrderSchema = new Schema<WorkOrderDoc>(
  {
    workOrderNo: { type: String, required: true },
    version: { type: Number, required: true },
    isLatest: { type: Boolean, required: true },
    supersedesId: Schema.Types.ObjectId,
    companyId: { type: Schema.Types.ObjectId, required: true },
    siteId: { type: Schema.Types.ObjectId, required: true },
    jobId: { type: Schema.Types.ObjectId, required: true },
    quotationId: Schema.Types.ObjectId,
    enquiryId: Schema.Types.ObjectId,
    status: { type: String, enum: WORK_ORDER_STATUSES, required: true },
    terms: { type: Schema.Types.Mixed, required: true },
    issuedAt: Date,
    issuedBy: Schema.Types.ObjectId,
    clientSignature: {
      type: new Schema(
        {
          userId: Schema.Types.ObjectId,
          name: String,
          designation: String,
          at: Date,
          ip: String,
          userAgent: String,
        },
        { _id: false },
      ),
    },
    cancellation: {
      type: new Schema({ by: Schema.Types.ObjectId, at: Date, reason: String }, { _id: false }),
    },
    pdf: { type: new Schema({ key: String, rev: Number, generatedAt: Date }, { _id: false }) },
    createdBy: Schema.Types.ObjectId,
    rev: { type: Number, default: 0 },
  },
  { collection: 'work_orders', timestamps: true, versionKey: false },
);
workOrderSchema.index({ workOrderNo: 1, version: 1 }, { unique: true });
workOrderSchema.index({ jobId: 1, status: 1 });
workOrderSchema.index({ companyId: 1, createdAt: -1 });
// Exactly one current version per job: amendments flip the old one and insert the new one atomically.
workOrderSchema.index(
  { jobId: 1 },
  { unique: true, partialFilterExpression: { isLatest: true }, name: 'one_latest_per_job' },
);

/** What a quotation acceptance hands over (FR-WO-01). */
export interface WorkOrderFromQuotation {
  job: JobDoc;
  quotation: {
    id: Types.ObjectId;
    enquiryId: Types.ObjectId;
    schedule: QuotationSchedule;
    paymentTerms: PaymentTerms;
    lines: Array<{
      skillId: Types.ObjectId;
      description: string;
      headcount: number;
      unit: BillUnit;
      ratePaise: number;
    }>;
    taxSummary: string;
  };
}

/** Daily duty hours of a shift, including shifts that cross midnight. */
export function dutyHoursOf(shift: { startMin: number; endMin: number }): number {
  const minutes =
    shift.endMin > shift.startMin ? shift.endMin - shift.startMin : 1440 - shift.startMin + shift.endMin;
  return Math.round((minutes / 60) * 100) / 100;
}

export function describePaymentTerms(t: PaymentTerms): string {
  const parts: string[] = [];
  if (t.advancePct > 0) parts.push(`Advance of ${t.advancePct}% on acceptance.`);
  for (const m of t.milestones)
    parts.push(
      `${m.label}: ${m.pct}%${m.due === 'DATE' && m.dueDate ? ` on ${m.dueDate}` : ` ${m.due.toLowerCase().replace(/_/g, ' ')}`}.`,
    );
  return parts.join(' ');
}

/* ================================================================ service */

@Injectable()
export class WorkOrdersService implements OnModuleInit {
  private readonly logger = new Logger(WorkOrdersService.name);

  constructor(
    @InjectModel(WORK_ORDER_MODEL) private readonly orders: Model<WorkOrderDoc>,
    private readonly jobs: JobsService,
    private readonly companies: CompaniesService,
    private readonly catalog: CatalogService,
    private readonly roles: RolesService,
    private readonly notifications: NotificationsService,
    private readonly outbox: OutboxService,
    private readonly bus: DomainEventBus,
    private readonly storage: StorageService,
    private readonly sequences: SequenceService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    // A completed job completes its signed work order (FR-WO-02).
    this.bus.subscribe('job.status_changed', 'work-orders.job-completed', async (event) => {
      const p = event.payload as { jobId?: string; to?: string };
      if (p.to !== 'COMPLETED' || !p.jobId) return;
      await this.orders.updateOne(
        { jobId: new Types.ObjectId(p.jobId), isLatest: true, status: { $in: ['CLIENT_SIGNED', 'ACTIVE'] } },
        { $set: { status: 'COMPLETED' }, $inc: { rev: 1 } },
      );
    });
  }

  /* ---------------------------------------------------------------- views */

  async toViews(docs: WorkOrderDoc[]): Promise<WorkOrderView[]> {
    if (docs.length === 0) return [];
    const [{ skills }, names, jobNos] = await Promise.all([
      this.catalog.nameLookups(),
      this.companies.namesByIds(docs.map((d) => d.companyId)),
      this.jobs.numbersByIds(docs.map((d) => d.jobId)),
    ]);
    return docs.map((d) => ({
      id: d._id.toHexString(),
      workOrderNo: d.workOrderNo,
      version: d.version,
      isLatest: d.isLatest,
      ...(d.supersedesId ? { supersedesId: d.supersedesId.toHexString() } : {}),
      companyId: d.companyId.toHexString(),
      companyName: names.get(d.companyId.toHexString()) ?? '',
      jobId: d.jobId.toHexString(),
      jobNo: jobNos.get(d.jobId.toHexString()) ?? '',
      ...(d.quotationId ? { quotationId: d.quotationId.toHexString() } : {}),
      ...(d.enquiryId ? { enquiryId: d.enquiryId.toHexString() } : {}),
      status: d.status,
      terms: {
        ...d.terms,
        lines: d.terms.lines.map((l) => ({
          skillId: l.skillId.toHexString(),
          skillName: skills.get(l.skillId.toHexString())?.name ?? '',
          description: l.description,
          headcount: l.headcount,
          billRatePaise: l.billRatePaise,
          unit: l.unit,
          dutyHours: l.dutyHours,
        })),
      },
      totalHeadcount: d.terms.lines.reduce((a, l) => a + l.headcount, 0),
      ...(d.issuedAt ? { issuedAt: d.issuedAt.toISOString() } : {}),
      ...(d.clientSignature
        ? {
            clientSignature: {
              name: d.clientSignature.name,
              designation: d.clientSignature.designation,
              at: d.clientSignature.at.toISOString(),
              ...(d.clientSignature.ip ? { ip: d.clientSignature.ip } : {}),
            },
          }
        : {}),
      ...(d.cancellation
        ? { cancellation: { at: d.cancellation.at.toISOString(), reason: d.cancellation.reason } }
        : {}),
      hasPdf: !!d.pdf && d.pdf.rev === d.rev,
      createdAt: d.createdAt.toISOString(),
      rev: d.rev,
    }));
  }

  async toView(doc: WorkOrderDoc): Promise<WorkOrderView> {
    const [v] = await this.toViews([doc]);
    return v as WorkOrderView;
  }

  async getDoc(id: string | Types.ObjectId, session?: ClientSession): Promise<WorkOrderDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.orders.findById(id, undefined, { session }).lean<WorkOrderDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Work order', String(id));
    return doc;
  }

  /** The current version for a job, if any. */
  async latestForJob(jobId: Types.ObjectId, session?: ClientSession): Promise<WorkOrderDoc | null> {
    return this.orders.findOne({ jobId, isLatest: true }, undefined, { session }).lean<WorkOrderDoc>().exec();
  }

  /**
   * BR-WO-01 / FR-CLR-06: deployment needs a work order the client has signed. Called inside the
   * allocation approval transaction, so a cancellation or amendment racing it is seen.
   */
  async requireDeployable(jobId: Types.ObjectId, session: ClientSession): Promise<WorkOrderDoc> {
    const wo = await this.latestForJob(jobId, session);
    if (!wo || !DEPLOYABLE_WORK_ORDER_STATUSES.includes(wo.status))
      throw new DomainError(
        'WORK_ORDER_NOT_SIGNED',
        wo
          ? `Work order ${wo.workOrderNo} is ${wo.status.toLowerCase().replace(/_/g, ' ')}; the client must sign it before anyone is deployed.`
          : 'This job has no work order yet. Create and issue one, and have the client sign it, before deploying staff.',
      );
    return wo;
  }

  /** The first approved allocation moves a signed work order to ACTIVE. */
  async markActive(wo: WorkOrderDoc, session: ClientSession): Promise<void> {
    if (wo.status !== 'CLIENT_SIGNED') return;
    await this.orders.updateOne(
      { _id: wo._id, status: 'CLIENT_SIGNED' },
      { $set: { status: 'ACTIVE' }, $inc: { rev: 1 } },
      { session },
    );
  }

  /* ---------------------------------------------------------------- creation (FR-WO-01) */

  /** Called inside the quotation-accept transaction (DATABASE §15.7). */
  async createFromQuotation(
    data: WorkOrderFromQuotation,
    actor: AuditActor,
    session: ClientSession,
  ): Promise<WorkOrderDoc> {
    const q = data.quotation;
    const hours = dutyHoursOf(q.schedule.shift);
    return this.insertDraft(
      {
        job: data.job,
        quotationId: q.id,
        enquiryId: q.enquiryId,
        terms: {
          lines: q.lines.map((l) => ({
            skillId: l.skillId,
            description: l.description,
            headcount: l.headcount,
            billRatePaise: l.ratePaise,
            unit: l.unit,
            dutyHours: hours,
          })),
          contractStart: q.schedule.startDate,
          contractEnd: q.schedule.endDate,
          paymentTerms: describePaymentTerms(q.paymentTerms),
          overtimeTerms: '',
          replacementTerms: '',
          responsibilities: '',
          taxes: q.taxSummary,
          signatories: [],
        },
      },
      actor,
      session,
    );
  }

  /** For jobs created manually or before work orders existed: a draft from the job's positions. */
  async createForJob(jobId: string, user: AuthUser, ctx: AuditContext): Promise<WorkOrderDoc> {
    const job = await this.jobs.getDoc(jobId);
    if (job.status === 'CANCELLED' || job.status === 'COMPLETED')
      throw new DomainError('INVALID_STATE_TRANSITION', 'Closed jobs cannot get a new work order.');
    const actor = actorFromUser(user);
    return this.txn.run(async (session) => {
      const existing = await this.latestForJob(job._id, session);
      if (existing && existing.status !== 'CANCELLED')
        throw new DomainError(
          'WORK_ORDER_EXISTS',
          `Job ${job.jobNo} already has work order ${existing.workOrderNo}.`,
        );
      if (existing)
        await this.orders.updateOne({ _id: existing._id }, { $set: { isLatest: false } }, { session });
      const wo = await this.insertDraft(
        {
          job,
          ...(job.quotationId ? { quotationId: job.quotationId } : {}),
          terms: {
            lines: job.positions.map((p) => ({
              skillId: p.skillId,
              description: p.title,
              headcount: p.required,
              billRatePaise: p.billRatePaise,
              unit: p.billUnit,
              dutyHours: dutyHoursOf(p.shift),
            })),
            contractStart: job.schedule.startDate,
            contractEnd: job.schedule.endDate,
            paymentTerms: '',
            overtimeTerms: '',
            replacementTerms: '',
            responsibilities: '',
            taxes: '',
            signatories: [],
          },
        },
        actor,
        session,
      );
      await this.audit.record(
        {
          actor,
          action: 'work_order.create',
          entityType: 'WorkOrder',
          entityId: wo._id.toHexString(),
          after: { jobId, workOrderNo: wo.workOrderNo },
          context: ctx,
        },
        session,
      );
      return wo;
    });
  }

  private async insertDraft(
    data: {
      job: JobDoc;
      quotationId?: Types.ObjectId;
      enquiryId?: Types.ObjectId;
      terms: WorkOrderDoc['terms'];
    },
    actor: AuditActor,
    session: ClientSession,
  ): Promise<WorkOrderDoc> {
    const prefix = await this.config.get('workOrder.prefix');
    const workOrderNo = await this.sequences.formatted('work_order', prefix, 6, session);
    const [doc] = await this.orders.create(
      [
        {
          workOrderNo,
          version: 1,
          isLatest: true,
          companyId: data.job.companyId,
          siteId: data.job.siteId,
          jobId: data.job._id,
          ...(data.quotationId ? { quotationId: data.quotationId } : {}),
          ...(data.enquiryId ? { enquiryId: data.enquiryId } : {}),
          status: 'DRAFT',
          terms: data.terms,
          ...(actor.userId ? { createdBy: new Types.ObjectId(actor.userId) } : {}),
          rev: 0,
        },
      ],
      { session },
    );
    const wo = (doc as unknown as { toObject(): WorkOrderDoc }).toObject();
    await this.outbox.add(
      {
        type: 'work_order.created',
        aggregateType: 'WorkOrder',
        aggregateId: wo._id.toHexString(),
        payload: { workOrderId: wo._id.toHexString(), jobId: data.job._id.toHexString(), workOrderNo },
      },
      session,
    );
    return wo;
  }

  /* ---------------------------------------------------------------- lists */

  async adminList(
    q: z.infer<typeof workOrderListQuerySchema>,
    scope: FilterQuery<WorkOrderDoc> = {},
  ): Promise<{ items: WorkOrderView[]; meta: PageMeta }> {
    const filter: FilterQuery<WorkOrderDoc> = { ...scope };
    if (q.status) filter.status = q.status;
    if (q.companyId) filter.companyId = new Types.ObjectId(q.companyId);
    if (q.jobId) filter.jobId = new Types.ObjectId(q.jobId);
    const { docs, meta } = await findPage(this.orders, filter, q, { createdAt: -1, version: -1 });
    return { items: await this.toViews(docs), meta };
  }

  private companyFilter(user: AuthUser): FilterQuery<WorkOrderDoc> {
    const scope = requireCompanyScope(user);
    // Drafts are internal until issued.
    return {
      companyId: new Types.ObjectId(scope.companyId),
      status: { $ne: 'DRAFT' },
      ...siteFilterOf(scope),
    };
  }

  async listForCompany(
    user: AuthUser,
    q: z.infer<typeof companyWorkOrderListQuerySchema>,
  ): Promise<{ items: WorkOrderView[]; meta: PageMeta }> {
    const filter = this.companyFilter(user);
    if (q.status && q.status !== 'DRAFT') filter.status = q.status;
    if (q.jobId) filter.jobId = new Types.ObjectId(q.jobId);
    const { docs, meta } = await findPage(this.orders, filter, q, { createdAt: -1, version: -1 });
    return { items: await this.toViews(docs), meta };
  }

  async getForCompany(user: AuthUser, id: string): Promise<WorkOrderDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.orders
          .findOne({ _id: id, ...this.companyFilter(user) })
          .lean<WorkOrderDoc>()
          .exec()
      : null;
    if (!doc) throw new NotFoundError('Work order', id);
    return doc;
  }

  /* ---------------------------------------------------------------- edit and lifecycle */

  async update(
    id: string,
    input: WorkOrderUpdateInput,
    expectedRev: number | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<WorkOrderDoc> {
    const wo = await this.getDoc(id);
    if (wo.status !== 'DRAFT')
      throw new DomainError('WORK_ORDER_LOCKED', 'Only a draft work order can be edited. Amend it instead.');
    if (expectedRev !== undefined && expectedRev !== wo.rev)
      throw new DomainError(
        'VERSION_MISMATCH',
        'This work order was changed by someone else. Reload and retry.',
      );
    if (input.lines)
      await this.catalog.assertActiveSkills(
        input.lines.map((l) => l.skillId),
        'lines',
      );
    const terms = {
      ...wo.terms,
      ...input,
      lines: input.lines
        ? input.lines.map((l) => ({ ...l, skillId: new Types.ObjectId(l.skillId) }))
        : wo.terms.lines,
    };
    if (terms.contractEnd < terms.contractStart)
      throw new DomainError('VALIDATION_FAILED', 'The contract end must be on or after its start.', [
        { field: 'contractEnd' },
      ]);
    const updated = await this.orders
      .findOneAndUpdate(
        { _id: wo._id, status: 'DRAFT', rev: wo.rev },
        { $set: { terms }, $inc: { rev: 1 } },
        { new: true },
      )
      .lean<WorkOrderDoc>()
      .exec();
    if (!updated)
      throw new DomainError(
        'CONCURRENT_MODIFICATION',
        'The work order changed at the same time. Reload and retry.',
      );
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'work_order.update',
      entityType: 'WorkOrder',
      entityId: id,
      after: { fields: Object.keys(input) },
      context: ctx,
    });
    return updated;
  }

  private async transition(
    wo: WorkOrderDoc,
    to: WorkOrderStatus,
    set: Record<string, unknown>,
    session: ClientSession,
  ): Promise<WorkOrderDoc> {
    if (!canTransitionWorkOrder(wo.status, to))
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        `A work order that is ${wo.status.toLowerCase().replace(/_/g, ' ')} cannot become ${to.toLowerCase().replace(/_/g, ' ')}.`,
      );
    const updated = await this.orders
      .findOneAndUpdate(
        { _id: wo._id, status: wo.status, rev: wo.rev },
        { $set: { status: to, ...set }, $inc: { rev: 1 } },
        { new: true, session },
      )
      .lean<WorkOrderDoc>()
      .exec();
    if (!updated)
      throw new DomainError(
        'CONCURRENT_MODIFICATION',
        'The work order changed at the same time. Reload and retry.',
      );
    return updated;
  }

  async issue(id: string, user: AuthUser, ctx: AuditContext): Promise<WorkOrderDoc> {
    const wo = await this.getDoc(id);
    if (!wo.isLatest) throw new DomainError('WORK_ORDER_LOCKED', 'Only the current version can be issued.');
    const company = await this.companies.getById(wo.companyId);
    const issued = await this.txn.run(async (session) => {
      const updated = await this.transition(
        wo,
        'ISSUED',
        { issuedAt: new Date(), issuedBy: new Types.ObjectId(user.id) },
        session,
      );
      const admins = await this.companies.adminUserIds(wo.companyId.toHexString());
      await this.notifications.request(
        {
          eventType: 'work_order.issued',
          priority: 'NORMAL',
          recipients: admins.map((userId) => ({ userId })),
          data: { workOrderNo: wo.workOrderNo, company: company.legalName, id },
        },
        session,
      );
      await this.outbox.add(
        {
          type: 'work_order.issued',
          aggregateType: 'WorkOrder',
          aggregateId: id,
          payload: { workOrderId: id, jobId: wo.jobId.toHexString() },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'work_order.issue',
          entityType: 'WorkOrder',
          entityId: id,
          before: { status: wo.status },
          after: { status: 'ISSUED' },
          context: ctx,
        },
        session,
      );
      return updated;
    });
    // The PDF is a rendering of committed data; failing to render never undoes the issue.
    return this.ensurePdf(issued).catch((err: unknown) => {
      this.logger.warn({ err, id }, 'Work order PDF rendering failed; it is rendered again on download');
      return issued;
    });
  }

  /** FR-WO-02: an amendment supersedes the current version with version n+1, as a draft. */
  async amend(id: string, user: AuthUser, ctx: AuditContext): Promise<WorkOrderDoc> {
    const wo = await this.getDoc(id);
    if (!wo.isLatest) throw new DomainError('WORK_ORDER_LOCKED', 'Only the current version can be amended.');
    return this.txn.run(async (session) => {
      await this.transition(wo, 'AMENDED', { isLatest: false }, session);
      const [doc] = await this.orders.create(
        [
          {
            workOrderNo: wo.workOrderNo,
            version: wo.version + 1,
            isLatest: true,
            supersedesId: wo._id,
            companyId: wo.companyId,
            siteId: wo.siteId,
            jobId: wo.jobId,
            ...(wo.quotationId ? { quotationId: wo.quotationId } : {}),
            ...(wo.enquiryId ? { enquiryId: wo.enquiryId } : {}),
            status: 'DRAFT',
            terms: wo.terms,
            createdBy: new Types.ObjectId(user.id),
            rev: 0,
          },
        ],
        { session },
      );
      const next = (doc as unknown as { toObject(): WorkOrderDoc }).toObject();
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'work_order.amend',
          entityType: 'WorkOrder',
          entityId: next._id.toHexString(),
          before: { id, version: wo.version, status: wo.status },
          after: { version: next.version },
          context: ctx,
        },
        session,
      );
      return next;
    });
  }

  async cancel(id: string, reason: string, user: AuthUser, ctx: AuditContext): Promise<WorkOrderDoc> {
    const wo = await this.getDoc(id);
    return this.txn.run(async (session) => {
      const updated = await this.transition(
        wo,
        'CANCELLED',
        { cancellation: { by: new Types.ObjectId(user.id), at: new Date(), reason } },
        session,
      );
      await this.outbox.add(
        {
          type: 'work_order.cancelled',
          aggregateType: 'WorkOrder',
          aggregateId: id,
          payload: { workOrderId: id, jobId: wo.jobId.toHexString(), reason },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'work_order.cancel',
          entityType: 'WorkOrder',
          entityId: id,
          before: { status: wo.status },
          after: { status: 'CANCELLED' },
          reason,
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  /** FR-WO-03: client sign-off records the user, time and IP address. */
  async sign(
    user: AuthUser,
    id: string,
    input: WorkOrderSignInput,
    ctx: AuditContext,
  ): Promise<WorkOrderDoc> {
    const wo = await this.getForCompany(user, id);
    if (!wo.isLatest)
      throw new DomainError(
        'WORK_ORDER_LOCKED',
        'This version was superseded by an amendment. Sign the latest one.',
      );
    const company = await this.companies.getById(wo.companyId);
    const notify = new Set((await this.roles.userIdsWithRole('OPS_ADMIN')).map((u) => u.toHexString()));
    if (wo.issuedBy) notify.add(wo.issuedBy.toHexString());
    const signed = await this.txn.run(async (session) => {
      const updated = await this.transition(
        wo,
        'CLIENT_SIGNED',
        {
          clientSignature: {
            userId: new Types.ObjectId(user.id),
            name: input.signerName,
            designation: input.designation,
            at: new Date(),
            ...(ctx.ip ? { ip: ctx.ip } : {}),
            ...(ctx.userAgent ? { userAgent: ctx.userAgent } : {}),
          },
        },
        session,
      );
      await this.notifications.request(
        {
          eventType: 'work_order.signed',
          priority: 'NORMAL',
          recipients: [...notify].map((userId) => ({ userId })),
          data: {
            workOrderNo: wo.workOrderNo,
            company: company.legalName,
            jobId: wo.jobId.toHexString(),
            id,
          },
        },
        session,
      );
      await this.outbox.add(
        {
          type: 'work_order.signed',
          aggregateType: 'WorkOrder',
          aggregateId: id,
          payload: { workOrderId: id, jobId: wo.jobId.toHexString() },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'work_order.sign',
          entityType: 'WorkOrder',
          entityId: id,
          before: { status: wo.status },
          after: { status: 'CLIENT_SIGNED', signer: input.signerName, ip: ctx.ip },
          context: ctx,
        },
        session,
      );
      return updated;
    });
    return this.ensurePdf(signed).catch(() => signed);
  }

  /* ---------------------------------------------------------------- PDF (FR-WO-03) */

  async ensurePdf(wo: WorkOrderDoc): Promise<WorkOrderDoc> {
    if (wo.pdf && wo.pdf.rev === wo.rev) return wo;
    const [company, sites, supplier, { skills }, job] = await Promise.all([
      this.companies.getById(wo.companyId),
      this.companies.sitesByIds([wo.siteId]),
      this.config.get('tax.supplier'),
      this.catalog.nameLookups(),
      this.jobs.getDoc(wo.jobId),
    ]);
    const site = sites.get(wo.siteId.toHexString());
    const buffer = renderWorkOrderPdf({
      wo,
      companyName: company.legalName,
      jobNo: job.jobNo,
      siteLabel: site ? `${site.name}, ${site.address.city}` : '-',
      supplier,
      skillName: (sid) => skills.get(sid)?.name ?? '',
    });
    const key = `exports/${new Types.ObjectId().toHexString()}`;
    await this.storage.putBuffer(key, buffer, 'application/pdf');
    const updated = await this.orders
      .findOneAndUpdate(
        { _id: wo._id, rev: wo.rev },
        { $set: { pdf: { key, rev: wo.rev, generatedAt: new Date() } } },
        { new: true },
      )
      .lean<WorkOrderDoc>()
      .exec();
    if (wo.pdf) await this.storage.delete(wo.pdf.key).catch(() => undefined);
    return updated ?? { ...wo, pdf: { key, rev: wo.rev, generatedAt: new Date() } };
  }

  async pdfUrl(wo: WorkOrderDoc): Promise<{ url: string }> {
    const withPdf = await this.ensurePdf(wo);
    const ttl = await this.config.get('documents.downloadUrlTtlSeconds');
    const url = await this.storage.presignDownload(
      (withPdf.pdf as NonNullable<WorkOrderDoc['pdf']>).key,
      ttl,
      { fileName: `${wo.workOrderNo}-v${wo.version}.pdf`, inline: true },
    );
    return { url };
  }
}

/* ================================================================ controllers */

class UpdateDto extends createZodDto(workOrderUpdateSchema) {}
class ReasonDto extends createZodDto(workOrderReasonSchema) {}
class SignDto extends createZodDto(workOrderSignSchema) {}
class AdminListDto extends createZodDto(workOrderListQuerySchema) {}
class CompanyListDto extends createZodDto(companyWorkOrderListQuerySchema) {}

@ApiTags('Work orders (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin')
export class AdminWorkOrdersController {
  constructor(
    private readonly orders: WorkOrdersService,
    private readonly geo: GeoScopeService,
  ) {}

  /** Work orders are placed by their site (FR-DEP-02). */
  private async inScope(user: AuthUser, id: string): Promise<void> {
    const scope = await this.geo.siteFilter(this.geo.areasFor(user, 'work_order.read'));
    await this.geo.assertMatch('work_orders', id, scope, 'Work order');
  }

  @Get('work-orders')
  @GeoScoped()
  @RequirePermissions('work_order.read')
  @ApiZodQuery(AdminListDto)
  async list(@Query() q: AdminListDto, @CurrentUser() user: AuthUser): Promise<PagedResult<WorkOrderView>> {
    const scope = await this.geo.siteFilter(this.geo.areasFor(user, 'work_order.read'));
    const { items, meta } = await this.orders.adminList(q, scope);
    return new PagedResult(items, meta);
  }

  @Post('jobs/:jobId/work-order')
  @RequirePermissions('work_order.manage')
  async createForJob(
    @Param('jobId') jobId: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<WorkOrderView> {
    return this.orders.toView(await this.orders.createForJob(jobId, user, ctx));
  }

  @Get('work-orders/:id')
  @GeoScoped()
  @RequirePermissions('work_order.read')
  async get(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<WorkOrderView> {
    await this.inScope(user, id);
    return this.orders.toView(await this.orders.getDoc(id));
  }

  @Patch('work-orders/:id')
  @RequirePermissions('work_order.manage')
  @ApiZodBody(UpdateDto)
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<WorkOrderView> {
    return this.orders.toView(await this.orders.update(id, dto, parseIfMatch(ifMatch), user, ctx));
  }

  @Post('work-orders/:id/issue')
  @HttpCode(200)
  @RequirePermissions('work_order.manage')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  async issue(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<WorkOrderView> {
    return this.orders.toView(await this.orders.issue(id, user, ctx));
  }

  @Post('work-orders/:id/amend')
  @HttpCode(200)
  @RequirePermissions('work_order.manage')
  async amend(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<WorkOrderView> {
    return this.orders.toView(await this.orders.amend(id, user, ctx));
  }

  @Post('work-orders/:id/cancel')
  @HttpCode(200)
  @RequirePermissions('work_order.manage')
  @ApiZodBody(ReasonDto)
  async cancel(
    @Param('id') id: string,
    @Body() dto: ReasonDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<WorkOrderView> {
    return this.orders.toView(await this.orders.cancel(id, dto.reason, user, ctx));
  }

  @Get('work-orders/:id/pdf-url')
  @GeoScoped()
  @RequirePermissions('work_order.read')
  async pdf(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<{ url: string }> {
    await this.inScope(user, id);
    return this.orders.pdfUrl(await this.orders.getDoc(id));
  }
}

@ApiTags('Work orders')
@ApiBearerAuth()
@Controller('work-orders')
export class CompanyWorkOrdersController {
  constructor(private readonly orders: WorkOrdersService) {}

  @Get()
  @RequirePermissions('work_order.read')
  @ApiZodQuery(CompanyListDto)
  async list(@Query() q: CompanyListDto, @CurrentUser() user: AuthUser): Promise<PagedResult<WorkOrderView>> {
    const { items, meta } = await this.orders.listForCompany(user, q);
    return new PagedResult(items, meta);
  }

  @Get(':id')
  @RequirePermissions('work_order.read')
  async get(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<WorkOrderView> {
    return this.orders.toView(await this.orders.getForCompany(user, id));
  }

  @Get(':id/pdf-url')
  @RequirePermissions('work_order.read')
  async pdf(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<{ url: string }> {
    return this.orders.pdfUrl(await this.orders.getForCompany(user, id));
  }

  @Post(':id/sign')
  @HttpCode(200)
  @RequirePermissions('work_order.sign')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(SignDto)
  async sign(
    @Param('id') id: string,
    @Body() dto: SignDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<WorkOrderView> {
    return this.orders.toView(await this.orders.sign(user, id, dto, ctx));
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([{ name: WORK_ORDER_MODEL, schema: workOrderSchema }]),
    UsersModule,
    CatalogModule,
    CompaniesModule,
    JobsModule,
    NotificationsModule,
  ],
  controllers: [AdminWorkOrdersController, CompanyWorkOrdersController],
  providers: [WorkOrdersService],
  exports: [WorkOrdersService],
})
export class WorkOrdersModule {}
