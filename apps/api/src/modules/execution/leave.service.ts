import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type FilterQuery, type Model } from 'mongoose';
import type { z } from 'zod';
import {
  leaveListQuerySchema,
  type LeaveCreateInput,
  type LeaveView,
  type PageMeta,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { vendorIdsOf } from '../../core/auth/guards';
import { findPage, todayIn } from '../../core/database/query';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { OutboxService } from '../../core/outbox/outbox.service';
import { AssignmentsService } from '../allocation/assignments.service';
import { workingDates } from '../allocation/domain/schedule';
import { ProviderDirectory } from '../allocation/providers.service';
import { JobsService } from '../jobs/jobs.module';
import { NotificationsService } from '../notifications/notifications.service';
import { RolesService } from '../users/roles.service';
import { LEAVE_MODEL, type LeaveDoc } from './schemas';

type ListQuery = z.infer<typeof leaveListQuerySchema>;

/**
 * Leave requests (FR-EMP-03, DEVELOPMENT_PLAN Phase 6). Approved leave blocks matching and
 * allocation on those dates (ProviderDirectory.onLeave) and shows in attendance.
 */
@Injectable()
export class LeaveService {
  constructor(
    @InjectModel(LEAVE_MODEL) private readonly leaves: Model<LeaveDoc>,
    private readonly providers: ProviderDirectory,
    private readonly assignments: AssignmentsService,
    private readonly jobs: JobsService,
    private readonly roles: RolesService,
    private readonly notifications: NotificationsService,
    private readonly outbox: OutboxService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  /** Professionals ask for themselves; vendor admins ask for one of their workers. */
  private async subjectOf(user: AuthUser, workerId?: string) {
    if (user.userType === 'PROFESSIONAL') {
      if (workerId) throw new DomainError('VALIDATION_FAILED', 'Professionals request leave for themselves.');
      const p = await this.providers.professionalOfUser(user.id);
      if (!p?.personId)
        throw new DomainError(
          'PROVIDER_PROFILE_MISSING',
          'Complete your registration before requesting leave.',
        );
      return { personId: p.personId, personName: p.fullName, professionalId: p._id };
    }
    const [vendorId] = vendorIdsOf(user);
    if (user.userType !== 'VENDOR' || !vendorId)
      throw new DomainError('FORBIDDEN', 'Only professionals and vendors request leave.');
    if (!workerId) throw new DomainError('VALIDATION_FAILED', 'Choose the worker.', [{ field: 'workerId' }]);
    const w = (await this.providers.workersByIds([new Types.ObjectId(workerId)])).get(workerId);
    if (!w || w.vendorId.toHexString() !== vendorId || !w.personId)
      throw new NotFoundError('Worker', workerId);
    return { personId: w.personId, personName: w.fullName, vendorId: w.vendorId, workerId: w._id };
  }

  private mineFilter(user: AuthUser): FilterQuery<LeaveDoc> {
    if (user.userType === 'VENDOR') {
      const [vendorId] = vendorIdsOf(user);
      if (vendorId) return { vendorId: new Types.ObjectId(vendorId) };
    }
    return { requestedBy: new Types.ObjectId(user.id) };
  }

  async create(user: AuthUser, input: LeaveCreateInput, ctx: AuditContext): Promise<LeaveDoc> {
    const subject = await this.subjectOf(user, input.workerId);
    if (input.from < todayIn())
      throw new DomainError('VALIDATION_FAILED', 'Leave cannot start in the past.', [{ field: 'from' }]);
    const overlap = await this.leaves.exists({
      personId: subject.personId,
      status: { $in: ['PENDING', 'APPROVED'] },
      from: { $lte: input.to },
      to: { $gte: input.from },
    });
    if (overlap) throw new DomainError('LEAVE_OVERLAP', 'You already asked for leave on some of these days.');
    const ops = (await this.roles.userIdsWithRole('OPS_ADMIN')).map(String);
    return this.txn.run(async (session) => {
      const [doc] = await this.leaves.create(
        [
          {
            ...subject,
            from: input.from,
            to: input.to,
            type: input.type,
            reason: input.reason,
            status: 'PENDING',
            requestedBy: new Types.ObjectId(user.id),
          },
        ],
        { session },
      );
      const leave = (doc as unknown as { toObject(): LeaveDoc }).toObject();
      await this.notifications.request(
        {
          eventType: 'leave.requested',
          priority: 'NORMAL',
          recipients: ops.map((userId) => ({ userId })),
          data: { name: subject.personName, from: input.from, to: input.to },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'leave.request',
          entityType: 'LeaveRequest',
          entityId: leave._id.toHexString(),
          after: { from: input.from, to: input.to, type: input.type },
          context: ctx,
        },
        session,
      );
      return leave;
    });
  }

  async listMine(user: AuthUser, q: ListQuery): Promise<{ items: LeaveView[]; meta: PageMeta }> {
    const filter = this.mineFilter(user);
    if (q.status) filter.status = q.status;
    const { docs, meta } = await findPage(this.leaves, filter, q, { from: -1, _id: -1 });
    return { items: await this.toViews(docs, false), meta };
  }

  async cancelMine(user: AuthUser, id: string, ctx: AuditContext): Promise<LeaveDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.leaves
          .findOne({ _id: id, ...this.mineFilter(user) })
          .lean<LeaveDoc>()
          .exec()
      : null;
    if (!doc) throw new NotFoundError('Leave request', id);
    if (!(doc.status === 'PENDING' || (doc.status === 'APPROVED' && doc.to >= todayIn())))
      throw new DomainError('INVALID_STATE_TRANSITION', 'This leave can no longer be cancelled.');
    return this.setStatus(doc, 'CANCELLED', user, undefined, ctx);
  }

  async adminList(q: ListQuery): Promise<{ items: LeaveView[]; meta: PageMeta }> {
    const filter: FilterQuery<LeaveDoc> = {};
    if (q.status) filter.status = q.status;
    const sort: Record<string, 1 | -1> =
      q.status === 'PENDING' ? { createdAt: 1, _id: 1 } : { from: -1, _id: -1 };
    const { docs, meta } = await findPage(this.leaves, filter, q, sort);
    return { items: await this.toViews(docs, true), meta };
  }

  async decide(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    note: string | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ) {
    const doc = Types.ObjectId.isValid(id) ? await this.leaves.findById(id).lean<LeaveDoc>().exec() : null;
    if (!doc) throw new NotFoundError('Leave request', id);
    if (doc.status !== 'PENDING')
      throw new DomainError('INVALID_STATE_TRANSITION', 'This request was already decided.');
    return this.setStatus(doc, decision, user, note, ctx);
  }

  private async setStatus(
    doc: LeaveDoc,
    to: LeaveDoc['status'],
    user: AuthUser,
    note: string | undefined,
    ctx: AuditContext,
  ): Promise<LeaveDoc> {
    return this.txn.run(async (session) => {
      const updated = await this.leaves
        .findOneAndUpdate(
          { _id: doc._id, status: doc.status, version: doc.version },
          {
            $set: {
              status: to,
              ...(to !== 'CANCELLED'
                ? { decidedBy: new Types.ObjectId(user.id), decidedAt: new Date() }
                : {}),
              ...(note ? { note } : {}),
            },
            $inc: { version: 1 },
          },
          { new: true, session },
        )
        .lean<LeaveDoc>()
        .exec();
      if (!updated)
        throw new DomainError('CONCURRENT_MODIFICATION', 'This request changed at the same time. Reload.');
      if (to === 'APPROVED' || to === 'REJECTED')
        await this.notifications.request(
          {
            eventType: to === 'APPROVED' ? 'leave.approved' : 'leave.rejected',
            priority: 'NORMAL',
            recipients: [{ userId: doc.requestedBy.toHexString() }],
            data: { name: doc.personName, from: doc.from, to: doc.to, note: note ?? '' },
          },
          session,
        );
      await this.outbox.add(
        {
          type: `leave.${to.toLowerCase()}`,
          aggregateType: 'LeaveRequest',
          aggregateId: doc._id.toHexString(),
          payload: {
            leaveId: doc._id.toHexString(),
            personId: doc.personId.toHexString(),
            from: doc.from,
            to: doc.to,
          },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: `leave.${to.toLowerCase()}`,
          entityType: 'LeaveRequest',
          entityId: doc._id.toHexString(),
          before: { status: doc.status },
          after: { status: to },
          ...(note ? { reason: note } : {}),
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  /** Approved leave of these persons covering `date` (attendance and daily operations). */
  async onLeaveOn(personIds: Types.ObjectId[], date: string): Promise<Set<string>> {
    if (personIds.length === 0) return new Set();
    const ids = await this.leaves.distinct('personId', {
      personId: { $in: personIds },
      status: 'APPROVED',
      from: { $lte: date },
      to: { $gte: date },
    });
    return new Set(ids.map((i) => String(i)));
  }

  async toViews(docs: LeaveDoc[], admin: boolean): Promise<LeaveView[]> {
    const conflicts = new Map<string, LeaveView['conflicts']>();
    if (admin) {
      for (const d of docs.filter((x) => x.status === 'PENDING' || x.status === 'APPROVED')) {
        const live = (await this.assignments.liveOverlapping(d.personId, d.from, d.to)).filter((a) =>
          workingDates(a.schedule).some((x) => x >= d.from && x <= d.to),
        );
        const jobNos = await this.jobs.numbersByIds(live.map((a) => a.jobId));
        conflicts.set(
          d._id.toHexString(),
          live.map((a) => ({
            assignmentId: a._id.toHexString(),
            assignmentNo: a.assignmentNo,
            jobNo: jobNos.get(a.jobId.toHexString()) ?? '',
          })),
        );
      }
    }
    return docs.map((d) => ({
      id: d._id.toHexString(),
      personName: d.personName,
      ...(d.professionalId ? { professionalId: d.professionalId.toHexString() } : {}),
      ...(d.vendorId ? { vendorId: d.vendorId.toHexString() } : {}),
      ...(d.workerId ? { workerId: d.workerId.toHexString() } : {}),
      from: d.from,
      to: d.to,
      type: d.type,
      reason: d.reason,
      status: d.status,
      ...(d.decidedAt ? { decidedAt: d.decidedAt.toISOString() } : {}),
      ...(d.note ? { note: d.note } : {}),
      ...(conflicts.has(d._id.toHexString()) ? { conflicts: conflicts.get(d._id.toHexString()) } : {}),
      createdAt: d.createdAt.toISOString(),
    }));
  }
}
