import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import type { z } from 'zod';
import {
  adminComplaintListQuerySchema,
  canTransitionComplaint,
  complaintListQuerySchema,
  OPEN_COMPLAINT_STATUSES,
  type ComplaintCategory,
  type ComplaintCreateInput,
  type ComplaintOutcome,
  type ComplaintRefType,
  type ComplaintSeverity,
  type ComplaintStatus,
  type ComplaintView,
  type PageMeta,
} from '@bijliwala/contracts';
import {
  actorFromUser,
  AuditService,
  type AuditActor,
  type AuditContext,
} from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { isPlatformUser } from '../../core/auth/guards';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { findPage } from '../../core/database/query';
import { SequenceService } from '../../core/database/sequence.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { OutboxService } from '../../core/outbox/outbox.service';
import { AssignmentsService } from '../allocation/assignments.service';
import type { AssignmentDoc } from '../allocation/schemas';
import { companyScopeOf } from '../companies/companies.module';
import { DocumentsService } from '../documents/documents.service';
import { JobsService } from '../jobs/jobs.module';
import { NotificationsService } from '../notifications/notifications.service';
import { RolesService } from '../users/roles.service';
import { UsersService } from '../users/users.service';
import { ATTENDANCE_MODEL, COMPLAINT_MODEL, type AttendanceDoc, type ComplaintDoc } from './schemas';

type AgainstParty = NonNullable<ComplaintDoc['againstParty']>;

export interface SystemComplaint {
  raisedBy: { userId: Types.ObjectId; userType: string; name: string };
  ref: { type: ComplaintRefType; id: Types.ObjectId; label?: string };
  companyId?: Types.ObjectId;
  jobId?: Types.ObjectId;
  againstParty?: AgainstParty;
  category: ComplaintCategory;
  severity: ComplaintSeverity;
  subject: string;
  description: string;
}

/** The person on an assignment, as a complaint target. */
export function assigneeParty(a: AssignmentDoc): AgainstParty {
  return a.professionalId
    ? { type: 'PROFESSIONAL', id: a.professionalId, name: a.assigneeName }
    : { type: 'VENDOR_WORKER', ...(a.workerId ? { id: a.workerId } : {}), name: a.assigneeName };
}

/**
 * Complaints (FR-CMPL-01..04): tickets linked to a job, assignment or attendance day, with a
 * severity SLA that escalates when breached, a thread with admin-only notes, and a resolution
 * outcome that feeds the provider's performance score.
 */
@Injectable()
export class ComplaintsService {
  private readonly logger = new Logger(ComplaintsService.name);

  constructor(
    @InjectModel(COMPLAINT_MODEL) private readonly complaints: Model<ComplaintDoc>,
    @InjectModel(ATTENDANCE_MODEL) private readonly attendance: Model<AttendanceDoc>,
    private readonly assignments: AssignmentsService,
    private readonly jobs: JobsService,
    private readonly documents: DocumentsService,
    private readonly users: UsersService,
    private readonly roles: RolesService,
    private readonly notifications: NotificationsService,
    private readonly outbox: OutboxService,
    private readonly sequences: SequenceService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  /* ---------------------------------------------------------------- raising (FR-CMPL-01) */

  private async refContext(user: AuthUser, type: ComplaintRefType, id: string) {
    const platform = isPlatformUser(user);
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Record', id);
    const loadAssignment = async (assignmentId: Types.ObjectId) => {
      const a = platform
        ? (await this.assignments.docsByIds([assignmentId])).get(assignmentId.toHexString())
        : await this.assignments.findVisible(user, assignmentId);
      if (!a) throw new NotFoundError('Assignment', assignmentId.toHexString());
      return a;
    };
    const againstFor = (a: AssignmentDoc): AgainstParty =>
      user.userType === 'COMPANY' || platform ? assigneeParty(a) : { type: 'COMPANY', id: a.companyId };
    if (type === 'ASSIGNMENT') {
      const a = await loadAssignment(new Types.ObjectId(id));
      return { companyId: a.companyId, jobId: a.jobId, against: againstFor(a), label: a.assignmentNo };
    }
    if (type === 'ATTENDANCE') {
      const rec = await this.attendance.findById(id).lean<AttendanceDoc>().exec();
      if (!rec) throw new NotFoundError('Attendance record', id);
      const a = await loadAssignment(rec.assignmentId);
      return {
        companyId: a.companyId,
        jobId: a.jobId,
        against: againstFor(a),
        label: `${a.assignmentNo} on ${rec.date}`,
      };
    }
    const job = await this.jobs.getDoc(id);
    if (!platform) {
      const scope = companyScopeOf(user);
      const visible = scope
        ? scope.companyId === job.companyId.toHexString()
        : await this.assignments.visibleOnJob(user, job._id);
      if (!visible) throw new NotFoundError('Job', id);
    }
    const against: AgainstParty =
      user.userType === 'COMPANY' || platform ? { type: 'PLATFORM' } : { type: 'COMPANY', id: job.companyId };
    return { companyId: job.companyId, jobId: job._id, against, label: job.jobNo };
  }

  async raise(user: AuthUser, input: ComplaintCreateInput, ctx: AuditContext): Promise<ComplaintDoc> {
    const refCtx = await this.refContext(user, input.ref.type, input.ref.id);
    for (const docId of input.attachmentDocIds ?? []) await this.documents.get(docId, user);
    const me = await this.users.getById(user.id);
    return this.txn.run((session) =>
      this.insert(
        {
          raisedBy: { userId: me._id, userType: user.userType, name: me.name },
          ref: { type: input.ref.type, id: new Types.ObjectId(input.ref.id), label: refCtx.label },
          companyId: refCtx.companyId,
          jobId: refCtx.jobId,
          againstParty: refCtx.against,
          category: input.category,
          severity: input.severity ?? 'MEDIUM',
          subject: input.subject,
          description: input.description,
          attachmentDocIds: (input.attachmentDocIds ?? []).map((d) => new Types.ObjectId(d)),
        },
        actorFromUser(user),
        ctx,
        session,
      ),
    );
  }

  /** Complaints raised by the system inside another transaction (attendance disputes, FR-ATT-04). */
  async createSystem(c: SystemComplaint, actor: AuditActor, session: ClientSession): Promise<ComplaintDoc> {
    return this.insert({ ...c, attachmentDocIds: [] }, actor, {}, session);
  }

  private async insert(
    c: SystemComplaint & { attachmentDocIds: Types.ObjectId[] },
    actor: AuditActor,
    ctx: AuditContext,
    session: ClientSession,
  ): Promise<ComplaintDoc> {
    const [prefix, sla] = await Promise.all([
      this.config.get('complaint.prefix'),
      this.config.get('complaint.slaHours'),
    ]);
    const complaintNo = await this.sequences.formatted('complaint', prefix, 6, session);
    const [doc] = await this.complaints.create(
      [
        {
          ...c,
          complaintNo,
          status: 'OPEN',
          slaDueAt: new Date(Date.now() + (sla[c.severity] ?? 72) * 3_600_000),
          escalationLevel: 0,
          comments: [],
        },
      ],
      { session },
    );
    const complaint = (doc as unknown as { toObject(): ComplaintDoc }).toObject();
    const ops = (await this.roles.userIdsWithRole('OPS_ADMIN')).map(String);
    await this.notifications.request(
      {
        eventType: 'complaint.raised',
        priority: c.severity === 'CRITICAL' || c.severity === 'HIGH' ? 'CRITICAL' : 'NORMAL',
        recipients: ops.map((userId) => ({ userId })),
        data: { complaintNo, subject: c.subject, severity: c.severity, id: complaint._id.toHexString() },
      },
      session,
    );
    await this.outbox.add(
      {
        type: 'complaint.raised',
        aggregateType: 'Complaint',
        aggregateId: complaint._id.toHexString(),
        payload: {
          complaintId: complaint._id.toHexString(),
          refType: c.ref.type,
          refId: c.ref.id.toHexString(),
        },
      },
      session,
    );
    await this.audit.record(
      {
        actor,
        action: 'complaint.raise',
        entityType: 'Complaint',
        entityId: complaint._id.toHexString(),
        after: { complaintNo, severity: c.severity, category: c.category, ref: c.ref.type },
        context: ctx,
      },
      session,
    );
    return complaint;
  }

  /* ---------------------------------------------------------------- the raiser's side */

  private mineFilter(user: AuthUser): FilterQuery<ComplaintDoc> {
    const scope = companyScopeOf(user);
    // Company users see every complaint their company raised; others see their own.
    return scope
      ? { companyId: new Types.ObjectId(scope.companyId), 'raisedBy.userType': 'COMPANY' }
      : { 'raisedBy.userId': new Types.ObjectId(user.id) };
  }

  async listMine(
    user: AuthUser,
    q: z.infer<typeof complaintListQuerySchema>,
  ): Promise<{ items: ComplaintView[]; meta: PageMeta }> {
    const filter = this.mineFilter(user);
    if (q.status) filter.status = q.status;
    const { docs, meta } = await findPage(this.complaints, filter, q);
    return { items: await this.toViews(docs, false), meta };
  }

  async getMine(user: AuthUser, id: string): Promise<ComplaintDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.complaints
          .findOne({ _id: id, ...this.mineFilter(user) })
          .lean<ComplaintDoc>()
          .exec()
      : null;
    if (!doc) throw new NotFoundError('Complaint', id);
    return doc;
  }

  async getDoc(id: string): Promise<ComplaintDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.complaints.findById(id).lean<ComplaintDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Complaint', id);
    return doc;
  }

  async comment(
    c: ComplaintDoc,
    user: AuthUser,
    side: 'RAISER' | 'ADMIN',
    text: string,
    internal: boolean,
  ): Promise<ComplaintDoc> {
    if (c.status === 'CLOSED') throw new DomainError('INVALID_STATE_TRANSITION', 'This complaint is closed.');
    const me = await this.users.getById(user.id);
    return this.txn.run(async (session) => {
      const updated = await this.complaints
        .findOneAndUpdate(
          { _id: c._id, status: { $ne: 'CLOSED' } },
          {
            $push: {
              comments: {
                by: me._id,
                byName: me.name,
                side,
                at: new Date(),
                text,
                internal: side === 'ADMIN' && internal,
              },
            },
            $inc: { version: 1 },
          },
          { new: true, session },
        )
        .lean<ComplaintDoc>()
        .exec();
      if (!updated) throw new DomainError('INVALID_STATE_TRANSITION', 'This complaint is closed.');
      const recipients =
        side === 'ADMIN'
          ? internal
            ? []
            : [c.raisedBy.userId.toHexString()]
          : [
              ...(c.assignedTo
                ? [c.assignedTo.toHexString()]
                : (await this.roles.userIdsWithRole('OPS_ADMIN')).map(String)),
            ];
      await this.notifications.request(
        {
          eventType: side === 'ADMIN' ? 'complaint.replied' : 'complaint.commented',
          priority: 'NORMAL',
          recipients: recipients.map((userId) => ({ userId })),
          data: { complaintNo: c.complaintNo, text: text.slice(0, 200), id: c._id.toHexString() },
        },
        session,
      );
      return updated;
    });
  }

  async reopen(user: AuthUser, id: string, reason: string, ctx: AuditContext): Promise<ComplaintDoc> {
    const c = await this.getMine(user, id);
    const sla = await this.config.get('complaint.slaHours');
    const me = await this.users.getById(user.id);
    return this.transition(
      c,
      'REOPENED',
      {
        $set: { slaDueAt: new Date(Date.now() + (sla[c.severity] ?? 72) * 3_600_000) },
        $push: {
          comments: {
            by: me._id,
            byName: me.name,
            side: 'RAISER',
            at: new Date(),
            text: `Reopened: ${reason}`,
            internal: false,
          },
        },
      },
      actorFromUser(user),
      ctx,
    );
  }

  /* ---------------------------------------------------------------- admin (FR-CMPL-02/03) */

  async adminList(
    user: AuthUser,
    q: z.infer<typeof adminComplaintListQuerySchema>,
  ): Promise<{ items: ComplaintView[]; meta: PageMeta }> {
    const filter: FilterQuery<ComplaintDoc> = {};
    if (q.status) filter.status = q.status;
    if (q.severity) filter.severity = q.severity;
    if (q.assignedToMe === 'true') filter.assignedTo = new Types.ObjectId(user.id);
    if (q.slaBreached === 'true') {
      filter.status = q.status ?? { $in: OPEN_COMPLAINT_STATUSES };
      filter.$or = [{ slaDueAt: { $lt: new Date() } }, { escalationLevel: { $gt: 0 } }];
    }
    const { docs, meta } = await findPage(this.complaints, filter, q, { slaDueAt: 1, _id: 1 });
    return { items: await this.toViews(docs, true), meta };
  }

  async assign(id: string, userId: string | null, user: AuthUser, ctx: AuditContext): Promise<ComplaintDoc> {
    const c = await this.getDoc(id);
    if (userId) {
      const target = await this.users.findById(userId);
      if (!target || target.userType !== 'ADMIN')
        throw new DomainError('VALIDATION_FAILED', 'Assign to a staff member.');
    }
    const updated = await this.complaints
      .findOneAndUpdate(
        { _id: c._id, version: c.version },
        userId
          ? { $set: { assignedTo: new Types.ObjectId(userId) }, $inc: { version: 1 } }
          : { $unset: { assignedTo: 1 }, $inc: { version: 1 } },
        { new: true },
      )
      .lean<ComplaintDoc>()
      .exec();
    if (!updated)
      throw new DomainError('CONCURRENT_MODIFICATION', 'The complaint changed at the same time. Reload.');
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'complaint.assign',
      entityType: 'Complaint',
      entityId: id,
      after: { assignedTo: userId },
      context: ctx,
    });
    return updated;
  }

  async startWork(id: string, user: AuthUser, ctx: AuditContext): Promise<ComplaintDoc> {
    const c = await this.getDoc(id);
    return this.transition(
      c,
      'IN_PROGRESS',
      c.assignedTo ? {} : { $set: { assignedTo: new Types.ObjectId(user.id) } },
      actorFromUser(user),
      ctx,
    );
  }

  async resolve(
    id: string,
    outcome: ComplaintOutcome,
    note: string,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<ComplaintDoc> {
    const c = await this.getDoc(id);
    return this.transition(
      c,
      'RESOLVED',
      { $set: { resolution: { outcome, note, by: new Types.ObjectId(user.id), at: new Date() } } },
      actorFromUser(user),
      ctx,
      { outcome, note },
    );
  }

  async close(id: string, user: AuthUser, ctx: AuditContext): Promise<ComplaintDoc> {
    return this.transition(await this.getDoc(id), 'CLOSED', {}, actorFromUser(user), ctx);
  }

  private async transition(
    c: ComplaintDoc,
    to: ComplaintStatus,
    update: Record<string, unknown>,
    actor: AuditActor,
    ctx: AuditContext,
    extra: Record<string, string> = {},
  ): Promise<ComplaintDoc> {
    if (!canTransitionComplaint(c.status, to))
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        `A complaint that is ${c.status.toLowerCase().replace(/_/g, ' ')} cannot become ${to.toLowerCase().replace(/_/g, ' ')}.`,
      );
    return this.txn.run(async (session) => {
      const set = { ...((update.$set as object) ?? {}), status: to };
      const updated = await this.complaints
        .findOneAndUpdate(
          { _id: c._id, status: c.status, version: c.version },
          { ...update, $set: set, $inc: { version: 1 } },
          { new: true, session },
        )
        .lean<ComplaintDoc>()
        .exec();
      if (!updated)
        throw new DomainError('CONCURRENT_MODIFICATION', 'The complaint changed at the same time. Reload.');
      await this.outbox.add(
        {
          type: `complaint.${to.toLowerCase()}`,
          aggregateType: 'Complaint',
          aggregateId: c._id.toHexString(),
          payload: { complaintId: c._id.toHexString(), from: c.status, to, ...extra },
        },
        session,
      );
      if (to === 'RESOLVED' || to === 'IN_PROGRESS')
        await this.notifications.request(
          {
            eventType: 'complaint.updated',
            priority: 'NORMAL',
            recipients: [{ userId: c.raisedBy.userId.toHexString() }],
            data: {
              complaintNo: c.complaintNo,
              status: to === 'RESOLVED' ? 'resolved' : 'being worked on',
              note: extra.note ?? '',
              id: c._id.toHexString(),
            },
          },
          session,
        );
      await this.audit.record(
        {
          actor,
          action: `complaint.${to.toLowerCase()}`,
          entityType: 'Complaint',
          entityId: c._id.toHexString(),
          before: { status: c.status },
          after: { status: to, ...extra },
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  /* ---------------------------------------------------------------- SLA (FR-CMPL-02) */

  /** Escalates complaints past their SLA: raises the level, alerts Ops, restarts the clock. */
  async escalateDue(now = new Date()): Promise<number> {
    const due = await this.complaints
      .find({ status: { $in: OPEN_COMPLAINT_STATUSES }, slaDueAt: { $lte: now } })
      .limit(500)
      .lean<ComplaintDoc[]>()
      .exec();
    if (due.length === 0) return 0;
    const sla = await this.config.get('complaint.slaHours');
    const ops = (await this.roles.userIdsWithRole('OPS_ADMIN')).map(String);
    const supers = (await this.roles.userIdsWithRole('SUPER_ADMIN')).map(String);
    let count = 0;
    for (const c of due) {
      const level = c.escalationLevel + 1;
      await this.txn.run(async (session) => {
        const res = await this.complaints.updateOne(
          { _id: c._id, version: c.version, slaDueAt: { $lte: now } },
          {
            $set: {
              escalationLevel: level,
              lastEscalatedAt: now,
              slaDueAt: new Date(now.getTime() + (sla[c.severity] ?? 72) * 3_600_000),
            },
            $inc: { version: 1 },
          },
          { session },
        );
        if (res.modifiedCount === 0) return;
        count += 1;
        const recipients = new Set([
          ...ops,
          ...(c.assignedTo ? [c.assignedTo.toHexString()] : []),
          ...(level >= 2 ? supers : []),
        ]);
        await this.notifications.request(
          {
            eventType: 'complaint.sla_breached',
            priority: 'CRITICAL',
            recipients: [...recipients].map((userId) => ({ userId })),
            data: {
              complaintNo: c.complaintNo,
              level: String(level),
              severity: c.severity,
              id: c._id.toHexString(),
            },
          },
          session,
        );
        await this.outbox.add(
          {
            type: 'complaint.sla_breached',
            aggregateType: 'Complaint',
            aggregateId: c._id.toHexString(),
            payload: { complaintId: c._id.toHexString(), escalationLevel: level },
          },
          session,
        );
      });
    }
    if (count > 0) this.logger.log(`Escalated ${count} complaint(s) past SLA`);
    return count;
  }

  /** FR-CMPL-04: valid complaints against providers, for the performance score. */
  async validCountsAgainst(type: 'PROFESSIONAL' | 'VENDOR_WORKER'): Promise<Map<string, number>> {
    const rows = await this.complaints
      .aggregate<{
        _id: Types.ObjectId;
        n: number;
      }>([
        { $match: { 'againstParty.type': type, 'resolution.outcome': { $in: ['VALID', 'PARTIAL'] } } },
        { $group: { _id: '$againstParty.id', n: { $sum: 1 } } },
      ])
      .exec();
    return new Map(rows.filter((r) => r._id).map((r) => [r._id.toHexString(), r.n]));
  }

  /* ---------------------------------------------------------------- views */

  async toViews(docs: ComplaintDoc[], admin: boolean): Promise<ComplaintView[]> {
    const jobNos = await this.jobs.numbersByIds(docs.flatMap((d) => (d.jobId ? [d.jobId] : [])));
    const assignees = new Map(
      (
        await this.users.findByIds([
          ...new Set(docs.flatMap((d) => (d.assignedTo ? [d.assignedTo.toHexString()] : []))),
        ])
      ).map((u) => [u._id.toHexString(), u.name]),
    );
    const now = Date.now();
    return docs.map((d) => ({
      id: d._id.toHexString(),
      complaintNo: d.complaintNo,
      raisedBy: {
        userId: d.raisedBy.userId.toHexString(),
        userType: d.raisedBy.userType,
        name: d.raisedBy.name,
      },
      ref: { type: d.ref.type, id: d.ref.id.toHexString(), ...(d.ref.label ? { label: d.ref.label } : {}) },
      ...(d.jobId ? { jobId: d.jobId.toHexString(), jobNo: jobNos.get(d.jobId.toHexString()) ?? '' } : {}),
      ...(admin && d.againstParty
        ? {
            againstParty: {
              type: d.againstParty.type,
              ...(d.againstParty.id ? { id: d.againstParty.id.toHexString() } : {}),
              ...(d.againstParty.name ? { name: d.againstParty.name } : {}),
            },
          }
        : {}),
      category: d.category,
      severity: d.severity,
      subject: d.subject,
      description: d.description,
      attachmentDocIds: d.attachmentDocIds.map(String),
      status: d.status,
      ...(admin && d.assignedTo
        ? {
            assignedTo: {
              userId: d.assignedTo.toHexString(),
              name: assignees.get(d.assignedTo.toHexString()) ?? '',
            },
          }
        : {}),
      slaDueAt: d.slaDueAt.toISOString(),
      slaBreached:
        OPEN_COMPLAINT_STATUSES.includes(d.status) && (d.slaDueAt.getTime() < now || d.escalationLevel > 0),
      escalationLevel: admin ? d.escalationLevel : 0,
      comments: d.comments
        .filter((c) => admin || !c.internal)
        .map((c) => ({
          by: c.by.toHexString(),
          byName: c.byName,
          side: c.side,
          at: new Date(c.at).toISOString(),
          text: c.text,
          internal: c.internal,
        })),
      ...(d.resolution
        ? {
            resolution: {
              outcome: d.resolution.outcome,
              note: d.resolution.note,
              at: d.resolution.at.toISOString(),
            },
          }
        : {}),
      createdAt: d.createdAt.toISOString(),
      version: d.version,
    }));
  }

  async toView(doc: ComplaintDoc, admin: boolean): Promise<ComplaintView> {
    const [v] = await this.toViews([doc], admin);
    return v as ComplaintView;
  }
}
