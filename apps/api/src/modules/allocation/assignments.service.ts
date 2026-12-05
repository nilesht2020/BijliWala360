import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import type { z } from 'zod';
import {
  assignmentListQuerySchema,
  changeRequestListQuerySchema,
  myAssignmentListQuerySchema,
  type AssignmentStatus,
  type AssignmentView,
  type ChangeRequestView,
  type PageMeta,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { vendorIdsOf } from '../../core/auth/guards';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { findPage, todayIn } from '../../core/database/query';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { OutboxService } from '../../core/outbox/outbox.service';
import { CatalogService } from '../catalog/catalog.module';
import { CompaniesService, requireCompanyScope, siteFilterOf } from '../companies/companies.module';
import { JobsService, type JobDoc } from '../jobs/jobs.module';
import { NotificationsService } from '../notifications/notifications.service';
import { RolesService } from '../users/roles.service';
import { CommitmentsService } from './commitments.service';
import {
  ASSIGNMENT_TRANSITIONS,
  canTransition,
  LIVE_ASSIGNMENT_STATUSES,
  staffedStatus,
} from './domain/states';
import { ProviderDirectory } from './providers.service';
import { ASSIGNMENT_MODEL, CHANGE_REQUEST_MODEL, type AssignmentDoc, type ChangeRequestDoc } from './schemas';

type Audience = 'ADMIN' | 'PROVIDER' | 'COMPANY';

/** Assignment fields payroll may read: no billing figures (BR-FIN-06). */
export type PayrollAssignment = Pick<
  AssignmentDoc,
  | '_id'
  | 'assignmentNo'
  | 'jobId'
  | 'companyId'
  | 'assigneeKind'
  | 'professionalId'
  | 'vendorId'
  | 'workerId'
  | 'personId'
  | 'assigneeName'
  | 'payRatePaise'
  | 'payUnit'
> & { schedule: { shift: AssignmentDoc['schedule']['shift'] } };

/**
 * Assignments after confirmation (FR-ASG-01..06). Creation lives only in the proposal approval
 * transaction (BR-ALC-03); this service ends assignments and handles provider change requests.
 */
@Injectable()
export class AssignmentsService {
  constructor(
    @InjectModel(ASSIGNMENT_MODEL) private readonly assignments: Model<AssignmentDoc>,
    @InjectModel(CHANGE_REQUEST_MODEL) private readonly requests: Model<ChangeRequestDoc>,
    private readonly commitments: CommitmentsService,
    private readonly providers: ProviderDirectory,
    private readonly jobs: JobsService,
    private readonly companies: CompaniesService,
    private readonly catalog: CatalogService,
    private readonly roles: RolesService,
    private readonly notifications: NotificationsService,
    private readonly outbox: OutboxService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  /* ---------------------------------------------------------------- scopes */

  /** Provider scope: a professional sees their own, a vendor admin sees the vendor's workers. */
  private async providerFilter(user: AuthUser): Promise<FilterQuery<AssignmentDoc>> {
    if (user.userType === 'PROFESSIONAL') {
      const p = await this.providers.professionalOfUser(user.id);
      if (!p) throw new DomainError('PROVIDER_PROFILE_MISSING', 'Create your profile first.');
      return { professionalId: p._id };
    }
    const [vendorId] = vendorIdsOf(user);
    if (user.userType === 'VENDOR' && vendorId) return { vendorId: new Types.ObjectId(vendorId) };
    return { _id: null };
  }

  private companyFilter(user: AuthUser): FilterQuery<AssignmentDoc> {
    const scope = requireCompanyScope(user);
    return { companyId: new Types.ObjectId(scope.companyId), ...siteFilterOf(scope) };
  }

  async scopeFor(user: AuthUser): Promise<{ filter: FilterQuery<AssignmentDoc>; audience: Audience }> {
    if (user.userType === 'COMPANY') return { filter: this.companyFilter(user), audience: 'COMPANY' };
    return { filter: await this.providerFilter(user), audience: 'PROVIDER' };
  }

  /* ---------------------------------------------------------------- reads */

  async adminList(
    q: z.infer<typeof assignmentListQuerySchema>,
  ): Promise<{ items: AssignmentView[]; meta: PageMeta }> {
    const filter: FilterQuery<AssignmentDoc> = {};
    if (q.status) filter.status = q.status;
    if (q.jobId) filter.jobId = new Types.ObjectId(q.jobId);
    if (q.personId) filter.personId = new Types.ObjectId(q.personId);
    const { docs, meta } = await findPage(this.assignments, filter, q);
    return { items: await this.toViews(docs, 'ADMIN'), meta };
  }

  async listMine(
    user: AuthUser,
    q: z.infer<typeof myAssignmentListQuerySchema>,
  ): Promise<{ items: AssignmentView[]; meta: PageMeta }> {
    const { filter, audience } = await this.scopeFor(user);
    if (q.status) filter.status = q.status;
    if (q.jobId) filter.jobId = new Types.ObjectId(q.jobId);
    if (q.to) filter['schedule.startDate'] = { $lte: q.to };
    if (q.from) filter['schedule.endDate'] = { $gte: q.from };
    const { docs, meta } = await findPage(this.assignments, filter, q, { 'schedule.startDate': 1, _id: 1 });
    return { items: await this.toViews(docs, audience), meta };
  }

  async getMine(user: AuthUser, id: string): Promise<AssignmentView> {
    const { filter, audience } = await this.scopeFor(user);
    const doc = Types.ObjectId.isValid(id)
      ? await this.assignments
          .findOne({ _id: id, ...filter })
          .lean<AssignmentDoc>()
          .exec()
      : null;
    if (!doc) throw new NotFoundError('Assignment', id);
    return this.toView(doc, audience);
  }

  async getDoc(id: string | Types.ObjectId, session?: ClientSession): Promise<AssignmentDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.assignments.findById(id, undefined, { session }).lean<AssignmentDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Assignment', String(id));
    return doc;
  }

  /**
   * First check-in (FR-ASG-02, FR-PRJ-03): CONFIRMED → ACTIVE, and a staffed job starts
   * (`IN_PROGRESS`). Runs inside the attendance transaction.
   */
  async activateOnCheckIn(a: AssignmentDoc, by: string | undefined, session: ClientSession): Promise<void> {
    if (a.status !== 'CONFIRMED') return;
    await this.assignments.updateOne(
      { _id: a._id, status: 'CONFIRMED' },
      {
        $set: { status: 'ACTIVE' },
        $push: {
          statusHistory: {
            from: 'CONFIRMED',
            to: 'ACTIVE',
            at: new Date(),
            reason: 'First check-in',
            ...(by ? { by: new Types.ObjectId(by) } : {}),
          },
        },
        $inc: { version: 1 },
      },
      { session },
    );
    await this.jobs.advanceStatus(
      a.jobId,
      (j: JobDoc) => (j.status === 'STAFFED' || j.status === 'PARTIALLY_STAFFED' ? 'IN_PROGRESS' : j.status),
      `First check-in on ${a.assignmentNo}`,
      by,
      session,
    );
  }

  /** Live assignments whose date range contains `date` (no-show sweep, daily operations). */
  async liveCovering(date: string, filter: FilterQuery<AssignmentDoc> = {}): Promise<AssignmentDoc[]> {
    return this.assignments
      .find({
        ...filter,
        status: { $in: LIVE_ASSIGNMENT_STATUSES },
        'schedule.startDate': { $lte: date },
        'schedule.endDate': { $gte: date },
      })
      .lean<AssignmentDoc[]>()
      .exec();
  }

  /** Live assignments of a person whose date range overlaps [from, to]. */
  async liveOverlapping(personId: Types.ObjectId, from: string, to: string): Promise<AssignmentDoc[]> {
    return this.assignments
      .find({
        personId,
        status: { $in: LIVE_ASSIGNMENT_STATUSES },
        'schedule.startDate': { $lte: to },
        'schedule.endDate': { $gte: from },
      })
      .lean<AssignmentDoc[]>()
      .exec();
  }

  /** Per person: assignments ended by an approved provider cancellation request (FR-ASG-05, FR-PERF-02). */
  async providerCancellationsByPerson(): Promise<Map<string, number>> {
    const rows = await this.requests
      .aggregate<{
        _id: Types.ObjectId;
        n: number;
      }>([
        { $match: { status: 'APPROVED', type: 'CANCELLATION' } },
        { $lookup: { from: 'assignments', localField: 'assignmentId', foreignField: '_id', as: 'a' } },
        { $unwind: '$a' },
        { $group: { _id: '$a.personId', n: { $sum: 1 } } },
      ])
      .exec();
    return new Map(rows.map((r) => [r._id.toHexString(), r.n]));
  }

  /** Per person: assignments marked NO_SHOW. */
  async noShowAssignmentsByPerson(): Promise<Map<string, number>> {
    const rows = await this.assignments
      .aggregate<{
        _id: Types.ObjectId;
        n: number;
      }>([{ $match: { status: 'NO_SHOW' } }, { $group: { _id: '$personId', n: { $sum: 1 } } }])
      .exec();
    return new Map(rows.map((r) => [r._id.toHexString(), r.n]));
  }

  /** Subjects that have ever been assigned (the performance recompute population). */
  async assignedSubjects(): Promise<{
    professionalIds: Types.ObjectId[];
    workerIds: Types.ObjectId[];
    vendorIds: Types.ObjectId[];
  }> {
    const [professionalIds, workerIds, vendorIds] = await Promise.all([
      this.assignments.distinct('professionalId', { professionalId: { $exists: true } }),
      this.assignments.distinct('workerId', { workerId: { $exists: true } }),
      this.assignments.distinct('vendorId', { vendorId: { $exists: true } }),
    ]);
    return {
      professionalIds: professionalIds as Types.ObjectId[],
      workerIds: workerIds as Types.ObjectId[],
      vendorIds: vendorIds as Types.ObjectId[],
    };
  }

  /**
   * The payroll read model (ARCHITECTURE §11.3, BR-FIN-06): wage fields only. The projection
   * deliberately leaves out every billing figure, so payroll can never read client rates.
   */
  async payrollViewsByIds(ids: Types.ObjectId[]): Promise<Map<string, PayrollAssignment>> {
    if (ids.length === 0) return new Map();
    const docs = await this.assignments
      .find(
        { _id: { $in: ids } },
        {
          assignmentNo: 1,
          jobId: 1,
          companyId: 1,
          assigneeKind: 1,
          professionalId: 1,
          vendorId: 1,
          workerId: 1,
          personId: 1,
          assigneeName: 1,
          payRatePaise: 1,
          payUnit: 1,
          'schedule.shift': 1,
        },
      )
      .lean<PayrollAssignment[]>()
      .exec();
    return new Map(docs.map((d) => [d._id.toHexString(), d]));
  }

  /** An assignment the user may see (provider, vendor or company scope), or null. */
  async findVisible(user: AuthUser, id: string | Types.ObjectId): Promise<AssignmentDoc | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const { filter } = await this.scopeFor(user);
    return this.assignments
      .findOne({ _id: id, ...filter })
      .lean<AssignmentDoc>()
      .exec();
  }

  /** Whether the user has (or had) any assignment on the job in their scope. */
  async visibleOnJob(user: AuthUser, jobId: Types.ObjectId): Promise<boolean> {
    const { filter } = await this.scopeFor(user);
    return !!(await this.assignments.exists({ ...filter, jobId }));
  }

  async docsByIds(ids: Types.ObjectId[]): Promise<Map<string, AssignmentDoc>> {
    if (ids.length === 0) return new Map();
    const docs = await this.assignments
      .find({ _id: { $in: ids } })
      .lean<AssignmentDoc[]>()
      .exec();
    return new Map(docs.map((d) => [d._id.toHexString(), d]));
  }

  /** Open replacement or cancellation work per job (daily operations "replacement requests"). */
  async openChangeRequestCount(assignmentIds: Types.ObjectId[]): Promise<number> {
    if (assignmentIds.length === 0) return 0;
    return this.requests.countDocuments({ assignmentId: { $in: assignmentIds }, status: 'OPEN' });
  }

  /** FR-VWK-06: a worker with live assignments that have not ended cannot be deactivated. */
  async workerHasFutureAssignments(workerId: Types.ObjectId, today: string): Promise<boolean> {
    return !!(await this.assignments.exists({
      workerId,
      status: { $in: LIVE_ASSIGNMENT_STATUSES },
      'schedule.endDate': { $gte: today },
    }));
  }

  /* ---------------------------------------------------------------- ending assignments (FR-ASG-06) */

  async cancel(id: string, reason: string, user: AuthUser, ctx: AuditContext): Promise<AssignmentDoc> {
    return this.txn.run((session) => this.end(id, 'CANCELLED', reason, user, ctx, session));
  }

  async complete(id: string, user: AuthUser, ctx: AuditContext): Promise<AssignmentDoc> {
    return this.txn.run((session) => this.end(id, 'COMPLETED', 'Completed', user, ctx, session));
  }

  async markNoShow(id: string, user: AuthUser, ctx: AuditContext): Promise<AssignmentDoc> {
    return this.txn.run((session) => this.end(id, 'NO_SHOW', 'Did not report', user, ctx, session));
  }

  private async end(
    id: string,
    to: Extract<AssignmentStatus, 'CANCELLED' | 'COMPLETED' | 'NO_SHOW'>,
    reason: string,
    user: AuthUser | undefined,
    ctx: AuditContext,
    session: ClientSession,
  ): Promise<AssignmentDoc> {
    const a = await this.getDoc(id, session);
    if (!canTransition(ASSIGNMENT_TRANSITIONS, a.status, to))
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        `Assignment ${a.assignmentNo} is ${a.status.toLowerCase().replace(/_/g, ' ')} and cannot become ${to.toLowerCase().replace(/_/g, ' ')}.`,
      );
    const job = await this.jobs.getDoc(a.jobId, session);
    const today = todayIn(job.schedule.timezone);
    if (to === 'COMPLETED' && a.status === 'CONFIRMED' && a.schedule.startDate > today)
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        'An assignment that has not started cannot be completed. Cancel it instead.',
      );
    const by = user ? new Types.ObjectId(user.id) : undefined;
    const updated = await this.assignments
      .findOneAndUpdate(
        { _id: a._id, status: a.status, version: a.version },
        {
          $set: { status: to },
          $push: { statusHistory: { from: a.status, to, at: new Date(), reason, ...(by ? { by } : {}) } },
          $inc: { version: 1 },
        },
        { new: true, session },
      )
      .lean<AssignmentDoc>()
      .exec();
    if (!updated)
      throw new DomainError(
        'CONCURRENT_MODIFICATION',
        'The assignment changed at the same time. Reload and retry.',
      );
    if (to !== 'COMPLETED' || a.schedule.endDate > today)
      await this.commitments.releaseById(a.commitmentId, `Assignment ${to.toLowerCase()}`, session);
    if (to !== 'COMPLETED') {
      // The place opens again for a replacement; a staffed job becomes partially staffed.
      await this.jobs.releaseConfirmed(a.jobId, a.positionId, 1, session);
      await this.jobs.advanceStatus(
        a.jobId,
        (j: JobDoc) =>
          j.status === 'STAFFED' || j.status === 'PARTIALLY_STAFFED' ? staffedStatus(j.positions) : j.status,
        `Assignment ${a.assignmentNo} ${to.toLowerCase().replace(/_/g, ' ')}`,
        user?.id,
        session,
      );
    }
    await this.outbox.add(
      {
        type: `assignment.${to === 'CANCELLED' ? 'cancelled' : to === 'COMPLETED' ? 'completed' : 'no_show'}`,
        aggregateType: 'Assignment',
        aggregateId: id,
        payload: {
          assignmentId: id,
          jobId: a.jobId.toHexString(),
          personId: a.personId.toHexString(),
          reason,
        },
      },
      session,
    );
    if (to === 'CANCELLED') await this.notifyCancelled(a, job, reason, session);
    await this.audit.record(
      {
        ...(user ? { actor: actorFromUser(user) } : { actor: { system: 'allocation' } }),
        action: `assignment.${to.toLowerCase()}`,
        entityType: 'Assignment',
        entityId: id,
        before: { status: a.status },
        after: { status: to },
        reason,
        context: ctx,
      },
      session,
    );
    return updated;
  }

  private async notifyCancelled(
    a: AssignmentDoc,
    job: JobDoc,
    reason: string,
    session: ClientSession,
  ): Promise<void> {
    const providerUsers = a.assigneeUserId
      ? [a.assigneeUserId.toHexString()]
      : a.vendorId
        ? (await this.providers.vendorAdminUserIds(a.vendorId)).map(String)
        : [];
    const data = {
      assignmentNo: a.assignmentNo,
      jobNo: job.jobNo,
      reason,
      id: a._id.toHexString(),
      name: a.assigneeName,
    };
    await this.notifications.request(
      {
        eventType: 'assignment.cancelled',
        priority: 'CRITICAL',
        recipients: providerUsers.map((userId) => ({ userId })),
        data,
      },
      session,
    );
    const admins = await this.companies.adminUserIds(a.companyId.toHexString());
    await this.notifications.request(
      {
        eventType: 'assignment.cancelled',
        priority: 'NORMAL',
        recipients: admins.map((userId) => ({ userId })),
        data,
      },
      session,
    );
  }

  /** FR-JOB-06: a cancelled job cancels its live assignments and frees the people's time. */
  async cancelAllForJob(jobId: Types.ObjectId, reason: string, session: ClientSession): Promise<number> {
    const live = await this.assignments
      .find({ jobId, status: { $in: LIVE_ASSIGNMENT_STATUSES } }, { _id: 1 }, { session })
      .lean<AssignmentDoc[]>()
      .exec();
    for (const a of live) await this.end(a._id.toHexString(), 'CANCELLED', reason, undefined, {}, session);
    return live.length;
  }

  /* ---------------------------------------------------------------- change requests (FR-ASG-05) */

  async requestCancellation(
    user: AuthUser,
    id: string,
    reason: string,
    ctx: AuditContext,
  ): Promise<ChangeRequestDoc> {
    const { filter } = await this.scopeFor(user);
    if (user.userType === 'COMPANY') throw new NotFoundError('Assignment', id);
    const a = Types.ObjectId.isValid(id)
      ? await this.assignments
          .findOne({ _id: id, ...filter })
          .lean<AssignmentDoc>()
          .exec()
      : null;
    if (!a) throw new NotFoundError('Assignment', id);
    if (!LIVE_ASSIGNMENT_STATUSES.includes(a.status))
      throw new DomainError(
        'ASSIGNMENT_NOT_ACTIVE',
        `Assignment ${a.assignmentNo} is ${a.status.toLowerCase()}.`,
      );
    const ops = (await this.roles.userIdsWithRole('OPS_ADMIN')).map(String);
    try {
      return await this.txn.run(async (session) => {
        const [doc] = await this.requests.create(
          [
            {
              assignmentId: a._id,
              type: 'CANCELLATION',
              requestedBy: new Types.ObjectId(user.id),
              reason,
              status: 'OPEN',
            },
          ],
          { session },
        );
        const req = (doc as unknown as { toObject(): ChangeRequestDoc }).toObject();
        await this.notifications.request(
          {
            eventType: 'assignment.change_requested',
            priority: 'NORMAL',
            recipients: ops.map((userId) => ({ userId })),
            data: { assignmentNo: a.assignmentNo, name: a.assigneeName, reason },
          },
          session,
        );
        await this.audit.record(
          {
            actor: actorFromUser(user),
            action: 'assignment.request_cancellation',
            entityType: 'Assignment',
            entityId: id,
            reason,
            context: ctx,
          },
          session,
        );
        return req;
      });
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError(
          'CHANGE_REQUEST_EXISTS',
          'A cancellation request for this assignment is already open.',
        );
      throw err;
    }
  }

  async listRequests(
    q: z.infer<typeof changeRequestListQuerySchema>,
  ): Promise<{ items: ChangeRequestView[]; meta: PageMeta }> {
    const filter: FilterQuery<ChangeRequestDoc> = {};
    if (q.status) filter.status = q.status;
    const { docs, meta } = await findPage(this.requests, filter, q, { createdAt: 1, _id: 1 });
    const as = await this.assignments
      .find({ _id: { $in: docs.map((d) => d.assignmentId) } }, { assignmentNo: 1, assigneeName: 1, jobId: 1 })
      .lean<AssignmentDoc[]>()
      .exec();
    const byId = new Map(as.map((a) => [a._id.toHexString(), a]));
    const jobNos = await this.jobs.numbersByIds(as.map((a) => a.jobId));
    return {
      items: docs.map((d) => {
        const a = byId.get(d.assignmentId.toHexString());
        return {
          ...requestView(d),
          ...(a
            ? {
                assignmentNo: a.assignmentNo,
                assigneeName: a.assigneeName,
                jobNo: jobNos.get(a.jobId.toHexString()) ?? '',
              }
            : {}),
        };
      }),
      meta,
    };
  }

  async decideRequest(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    note: string | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<ChangeRequestDoc> {
    const req = Types.ObjectId.isValid(id)
      ? await this.requests.findById(id).lean<ChangeRequestDoc>().exec()
      : null;
    if (!req) throw new NotFoundError('Change request', id);
    if (req.status !== 'OPEN')
      throw new DomainError('INVALID_STATE_TRANSITION', 'This request was already decided.');
    return this.txn.run(async (session) => {
      const updated = await this.requests
        .findOneAndUpdate(
          { _id: req._id, status: 'OPEN' },
          {
            $set: {
              status: decision,
              decidedBy: new Types.ObjectId(user.id),
              decidedAt: new Date(),
              ...(note ? { note } : {}),
            },
          },
          { new: true, session },
        )
        .lean<ChangeRequestDoc>()
        .exec();
      if (!updated)
        throw new DomainError('CONCURRENT_MODIFICATION', 'This request was decided at the same time.');
      if (decision === 'APPROVED')
        await this.end(
          req.assignmentId.toHexString(),
          'CANCELLED',
          `Provider cancellation approved: ${req.reason}`,
          user,
          ctx,
          session,
        );
      else
        await this.notifications.request(
          {
            eventType: 'assignment.change_rejected',
            priority: 'NORMAL',
            recipients: [{ userId: req.requestedBy.toHexString() }],
            data: { note: note ?? '', id: req.assignmentId.toHexString() },
          },
          session,
        );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: `assignment.change_request_${decision.toLowerCase()}`,
          entityType: 'AssignmentChangeRequest',
          entityId: id,
          after: { status: decision, reliabilityImpact: decision === 'APPROVED' },
          ...(note ? { reason: note } : {}),
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  /* ---------------------------------------------------------------- views (FR-ASG-03) */

  async toViews(docs: AssignmentDoc[], audience: Audience): Promise<AssignmentView[]> {
    if (docs.length === 0) return [];
    const [jobs, sites, names, { skills }, revealToCompany, revealToProvider, open] = await Promise.all([
      this.jobs.docsByIds(
        [...new Set(docs.map((d) => d.jobId.toHexString()))].map((i) => new Types.ObjectId(i)),
      ),
      this.companies.sitesByIds(
        [...new Set(docs.map((d) => d.siteId.toHexString()))].map((i) => new Types.ObjectId(i)),
      ),
      this.companies.namesByIds(
        [...new Set(docs.map((d) => d.companyId.toHexString()))].map((i) => new Types.ObjectId(i)),
      ),
      this.catalog.nameLookups(),
      this.config.get('assignment.revealMobileToCompany'),
      this.config.get('assignment.revealSiteContactToProvider'),
      this.requests
        .find({ assignmentId: { $in: docs.map((d) => d._id) }, status: 'OPEN' })
        .lean<ChangeRequestDoc[]>()
        .exec(),
    ]);
    const pros = await this.providers.professionalsByIds(
      docs.flatMap((d) => (d.professionalId ? [d.professionalId] : [])),
    );
    const workers = await this.providers.workersByIds(docs.flatMap((d) => (d.workerId ? [d.workerId] : [])));
    const vendors = await this.providers.vendorsByIds(docs.flatMap((d) => (d.vendorId ? [d.vendorId] : [])));
    const openBy = new Map(open.map((r) => [r.assignmentId.toHexString(), r]));
    const live = (s: AssignmentStatus) => LIVE_ASSIGNMENT_STATUSES.includes(s);
    return docs.map((d) => {
      const job = jobs.get(d.jobId.toHexString());
      const position = job?.positions.find((p) => p._id.equals(d.positionId));
      const site = sites.get(d.siteId.toHexString());
      const pro = d.professionalId ? pros.get(d.professionalId.toHexString()) : undefined;
      const worker = d.workerId ? workers.get(d.workerId.toHexString()) : undefined;
      const vendor = d.vendorId ? vendors.get(d.vendorId.toHexString()) : undefined;
      const revealSite = audience !== 'COMPANY' && live(d.status);
      const mobile = worker?.mobile;
      const req = openBy.get(d._id.toHexString());
      return {
        id: d._id.toHexString(),
        assignmentNo: d.assignmentNo,
        jobId: d.jobId.toHexString(),
        ...(job ? { jobNo: job.jobNo, jobTitle: job.title } : {}),
        positionId: d.positionId.toHexString(),
        ...(position
          ? {
              positionTitle: position.title,
              skillName: skills.get(position.skillId.toHexString())?.name ?? '',
            }
          : {}),
        companyId: d.companyId.toHexString(),
        ...(audience !== 'PROVIDER' || live(d.status)
          ? { companyName: names.get(d.companyId.toHexString()) ?? '' }
          : {}),
        siteId: d.siteId.toHexString(),
        ...(site
          ? {
              site: {
                name: site.name,
                city: site.address.city,
                ...(revealSite || audience === 'ADMIN'
                  ? {
                      address: [
                        site.address.line1,
                        site.address.line2,
                        site.address.city,
                        `${site.address.state} ${site.address.pincode}`,
                      ]
                        .filter(Boolean)
                        .join(', '),
                      contact: {
                        name: site.contact.name,
                        ...(audience === 'ADMIN' || revealToProvider ? { mobile: site.contact.mobile } : {}),
                      },
                    }
                  : {}),
              },
            }
          : {}),
        assigneeKind: d.assigneeKind,
        ...(d.professionalId ? { professionalId: d.professionalId.toHexString() } : {}),
        ...(d.vendorId
          ? { vendorId: d.vendorId.toHexString(), vendorName: vendor?.tradeName ?? vendor?.legalName ?? '' }
          : {}),
        ...(d.workerId ? { workerId: d.workerId.toHexString() } : {}),
        personId: d.personId.toHexString(),
        assignee: {
          name: pro?.fullName ?? worker?.fullName ?? d.assigneeName,
          verified: pro ? pro.status === 'APPROVED' : worker?.status === 'ACTIVE',
          experienceYears: pro?.experienceYears ?? worker?.experienceYears ?? 0,
          ...(mobile &&
          (audience === 'ADMIN' || (audience === 'COMPANY' && revealToCompany && live(d.status)))
            ? { mobile }
            : {}),
        },
        schedule: d.schedule,
        ...(audience !== 'COMPANY' && d.payRatePaise !== undefined ? { payRatePaise: d.payRatePaise } : {}),
        ...(audience === 'ADMIN' ? { billRatePaise: d.billRatePaise } : {}),
        ...(d.workOrderId ? { workOrderId: d.workOrderId.toHexString() } : {}),
        sourceProposalId: d.sourceProposalId.toHexString(),
        status: d.status,
        ...(d.replacedById ? { replacedById: d.replacedById.toHexString() } : {}),
        ...(d.replacesId ? { replacesId: d.replacesId.toHexString() } : {}),
        ...(req && audience !== 'COMPANY'
          ? {
              openChangeRequest: {
                id: req._id.toHexString(),
                reason: req.reason,
                at: req.createdAt.toISOString(),
              },
            }
          : {}),
        ...(audience === 'ADMIN'
          ? {
              statusHistory: d.statusHistory.map((h) => ({
                from: h.from,
                to: h.to,
                at: new Date(h.at).toISOString(),
                ...(h.reason ? { reason: h.reason } : {}),
              })),
            }
          : {}),
        createdAt: new Date(d.createdAt).toISOString(),
        version: d.version,
      };
    });
  }

  async toView(doc: AssignmentDoc, audience: Audience): Promise<AssignmentView> {
    const [v] = await this.toViews([doc], audience);
    return v as AssignmentView;
  }
}

export function requestView(d: ChangeRequestDoc): ChangeRequestView {
  return {
    id: d._id.toHexString(),
    assignmentId: d.assignmentId.toHexString(),
    type: d.type,
    reason: d.reason,
    status: d.status,
    requestedBy: d.requestedBy.toHexString(),
    ...(d.decidedBy ? { decidedBy: d.decidedBy.toHexString() } : {}),
    ...(d.decidedAt ? { decidedAt: d.decidedAt.toISOString() } : {}),
    ...(d.note ? { note: d.note } : {}),
    createdAt: d.createdAt.toISOString(),
  };
}
