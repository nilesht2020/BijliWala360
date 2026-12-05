import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import type { z } from 'zod';
import {
  proposalListQuerySchema,
  type AllocationCandidateView,
  type ApiErrorDetail,
  type BlockingCode,
  type LineValidation,
  type PageMeta,
  type ProposalApproveResult,
  type ProposalLineInput,
  type ProposalView,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { findPage, todayIn } from '../../core/database/query';
import { SequenceService } from '../../core/database/sequence.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError, StateConflictError } from '../../core/errors/domain-error';
import { OutboxService } from '../../core/outbox/outbox.service';
import { CompaniesService } from '../companies/companies.module';
import type { PositionDoc } from '../jobs/domain';
import { JobsService, type JobDoc } from '../jobs/jobs.module';
import { NotificationsService } from '../notifications/notifications.service';
import { RolesService } from '../users/roles.service';
import { UsersService } from '../users/users.service';
import { WorkOrdersService } from '../work-orders/work-orders.module';
import { CommitmentsService } from './commitments.service';
import { summarise, validateProposal, type LineFacts } from './domain/capacity-validator';
import { restrictToDates } from './domain/schedule';
import { LIVE_ASSIGNMENT_STATUSES, staffedStatus } from './domain/states';
import { responseView } from './invitations.service';
import { assertAllocatable, findPosition, JobContextLoader, positionSchedule } from './job-context';
import { MatchingService } from './matching.service';
import { ProviderDirectory } from './providers.service';
import {
  ASSIGNMENT_MODEL,
  INVITATION_MODEL,
  MATCH_RUN_MODEL,
  PROPOSAL_MODEL,
  type AssignmentDoc,
  type InvitationDoc,
  type MatchRunDoc,
  type ProposalDoc,
  type ProposalLineDoc,
} from './schemas';

type ProposalListQuery = z.infer<typeof proposalListQuerySchema>;

const STAFFING_STATUSES = ['ALLOCATING', 'PARTIALLY_STAFFED', 'STAFFED'];

/**
 * Allocation proposals (FR-ALC-01..09, ARCHITECTURE §6.3). This is the ONLY place that creates
 * assignments (BR-ALC-03): submit holds capacity and the persons' time; approve turns the holds
 * into confirmed commitments and assignments in one transaction.
 */
@Injectable()
export class AllocationProposalsService {
  constructor(
    @InjectModel(PROPOSAL_MODEL) private readonly proposals: Model<ProposalDoc>,
    @InjectModel(INVITATION_MODEL) private readonly invitations: Model<InvitationDoc>,
    @InjectModel(ASSIGNMENT_MODEL) private readonly assignments: Model<AssignmentDoc>,
    @InjectModel(MATCH_RUN_MODEL) private readonly runs: Model<MatchRunDoc>,
    private readonly providers: ProviderDirectory,
    private readonly commitments: CommitmentsService,
    private readonly matching: MatchingService,
    private readonly contexts: JobContextLoader,
    private readonly jobs: JobsService,
    private readonly companies: CompaniesService,
    private readonly workOrders: WorkOrdersService,
    private readonly users: UsersService,
    private readonly roles: RolesService,
    private readonly notifications: NotificationsService,
    private readonly outbox: OutboxService,
    private readonly sequences: SequenceService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  /* ---------------------------------------------------------------- candidates (stage 6) */

  async candidates(jobId: string, positionId: string | undefined): Promise<AllocationCandidateView[]> {
    const { job } = await this.contexts.load(jobId);
    const filter: FilterQuery<InvitationDoc> = { jobId: job._id, status: 'RESPONDED_INTERESTED' };
    if (positionId) filter.positionId = new Types.ObjectId(positionId);
    const invs = await this.invitations.find(filter).sort({ updatedAt: -1 }).lean<InvitationDoc[]>().exec();
    const out: AllocationCandidateView[] = [];
    for (const inv of invs) {
      const latest = inv.responses[inv.responses.length - 1];
      if (!latest || latest.decision !== 'INTERESTED') continue;
      const base = {
        invitationId: inv._id.toHexString(),
        positionId: inv.positionId.toHexString(),
        kind: inv.recipient.kind,
        providerId:
          inv.recipient.kind === 'PROFESSIONAL'
            ? inv.recipient.professionalId.toHexString()
            : inv.recipient.vendorId.toHexString(),
        name: inv.recipient.name,
        latestResponse: responseView(latest),
      };
      if (inv.recipient.kind === 'PROFESSIONAL') {
        if (inv.lockedByProposal) continue;
        out.push(base);
        continue;
      }
      const cap = inv.vendorCapacity ?? { offeredHeadcount: 0, reservedCount: 0, confirmedCount: 0 };
      const remaining = cap.offeredHeadcount - cap.reservedCount - cap.confirmedCount;
      const pc = await this.contexts.forPosition(job._id, inv.positionId, { requireAllocatable: false });
      const workers = await this.matching.eligibleWorkers(inv.recipient.vendorId, pc);
      const proposed = new Set((latest.proposedWorkerIds ?? []).map(String));
      out.push({
        ...base,
        remainingHeadcount: Math.max(0, remaining),
        workers: workers.map(({ doc: _doc, ...w }) => ({ ...w, proposed: proposed.has(w.workerId) })),
      });
    }
    return out;
  }

  /* ---------------------------------------------------------------- create / edit */

  async create(
    jobId: string,
    input: { lines: ProposalLineInput[]; note?: string },
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<ProposalDoc> {
    const { job } = await this.contexts.load(jobId);
    assertAllocatable(job);
    const lines = await this.resolveLines(job, input.lines);
    return this.insertDraft(
      { job, lines, type: 'STANDARD', ...(input.note ? { note: input.note } : {}) },
      user,
      ctx,
    );
  }

  /** FR-ASG-04: a single-line proposal that replaces a live assignment once approved. */
  async createReplacement(
    assignmentId: string,
    input: { invitationId: string; workerId?: string; note?: string },
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<ProposalDoc> {
    const old = Types.ObjectId.isValid(assignmentId)
      ? await this.assignments.findById(assignmentId).lean<AssignmentDoc>().exec()
      : null;
    if (!old) throw new NotFoundError('Assignment', assignmentId);
    if (!LIVE_ASSIGNMENT_STATUSES.includes(old.status))
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        `Assignment ${old.assignmentNo} is ${old.status.toLowerCase()}.`,
      );
    const { job } = await this.contexts.load(old.jobId);
    assertAllocatable(job);
    const today = todayIn(job.schedule.timezone);
    const [line] = await this.resolveLines(
      job,
      [
        {
          positionId: old.positionId.toHexString(),
          invitationId: input.invitationId,
          ...(input.workerId ? { workerId: input.workerId } : {}),
        },
      ],
      {
        startFrom: today > old.schedule.startDate ? today : old.schedule.startDate,
        endAt: old.schedule.endDate,
      },
    );
    try {
      return await this.insertDraft(
        {
          job,
          lines: [line as ProposalLineDoc],
          type: 'REPLACEMENT',
          replacesAssignmentId: old._id,
          ...(input.note ? { note: input.note } : {}),
        },
        user,
        ctx,
      );
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError('STATE_CONFLICT', 'A replacement for this assignment is already open.');
      throw err;
    }
  }

  async update(
    id: string,
    input: { lines?: ProposalLineInput[]; note?: string },
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<ProposalDoc> {
    const p = await this.getDoc(id);
    if (p.status !== 'DRAFT')
      throw new DomainError('INVALID_STATE_TRANSITION', 'Only draft proposals can be edited.');
    if (expectedVersion !== undefined && expectedVersion !== p.version)
      throw new DomainError(
        'VERSION_MISMATCH',
        'This proposal was changed by someone else. Reload and retry.',
      );
    if (p.type === 'REPLACEMENT' && input.lines && input.lines.length !== 1)
      throw new DomainError('VALIDATION_FAILED', 'A replacement proposal has exactly one line.');
    const { job } = await this.contexts.load(p.jobId);
    let lines = p.lines;
    if (input.lines) {
      const window =
        p.type === 'REPLACEMENT' && p.lines[0]
          ? { startFrom: p.lines[0].schedule.startDate, endAt: p.lines[0].schedule.endDate }
          : undefined;
      lines = await this.resolveLines(job, input.lines, window);
    }
    const validated = await this.applyValidation({ ...p, lines }, false);
    const updated = await this.proposals
      .findOneAndUpdate(
        { _id: p._id, status: 'DRAFT', version: p.version },
        {
          $set: { lines: validated, ...(input.note !== undefined ? { note: input.note } : {}) },
          $inc: { version: 1 },
        },
        { new: true },
      )
      .lean<ProposalDoc>()
      .exec();
    if (!updated)
      throw new DomainError(
        'CONCURRENT_MODIFICATION',
        'The proposal changed at the same time. Reload and retry.',
      );
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'allocation_proposal.update',
      entityType: 'AllocationProposal',
      entityId: id,
      after: { lines: validated.length },
      context: ctx,
    });
    return updated;
  }

  /** Dry run (POST /validate): recomputes and stores line validation without reserving anything. */
  async revalidate(id: string): Promise<ProposalDoc> {
    const p = await this.getDoc(id);
    if (p.status !== 'DRAFT' && p.status !== 'PENDING_APPROVAL') return p;
    const lines = await this.applyValidation(p, p.status === 'PENDING_APPROVAL');
    const updated = await this.proposals
      .findOneAndUpdate({ _id: p._id, version: p.version }, { $set: { lines } }, { new: true })
      .lean<ProposalDoc>()
      .exec();
    return updated ?? { ...p, lines };
  }

  async acknowledge(id: string, lineId: string, codes: string[], user: AuthUser): Promise<ProposalDoc> {
    const p = await this.getDoc(id);
    if (p.status !== 'DRAFT')
      throw new DomainError('INVALID_STATE_TRANSITION', 'Warnings are acknowledged before submission.');
    const line = p.lines.find((l) => l.lineId === lineId);
    if (!line) throw new NotFoundError('Proposal line', lineId);
    const lines = p.lines.map((l) =>
      l.lineId !== lineId
        ? l
        : {
            ...l,
            validation: {
              ...l.validation,
              warnings: l.validation.warnings.map((w) =>
                codes.includes(w.code) ? { ...w, acknowledged: true } : w,
              ),
            },
          },
    );
    const updated = await this.proposals
      .findOneAndUpdate(
        { _id: p._id, status: 'DRAFT', version: p.version },
        { $set: { lines }, $inc: { version: 1 } },
        { new: true },
      )
      .lean<ProposalDoc>()
      .exec();
    if (!updated)
      throw new DomainError(
        'CONCURRENT_MODIFICATION',
        'The proposal changed at the same time. Reload and retry.',
      );
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'allocation_proposal.ack_warnings',
      entityType: 'AllocationProposal',
      entityId: id,
      after: { lineId, codes },
      context: {},
    });
    return updated;
  }

  /* ---------------------------------------------------------------- submit (DRAFT → PENDING_APPROVAL) */

  async submit(id: string, user: AuthUser, ctx: AuditContext): Promise<ProposalDoc> {
    const approvers = (await this.roles.userIdsWithRole('ALLOCATION_APPROVER')).map((u) => u.toHexString());
    return this.txn.run(async (session) => {
      const p = await this.getDoc(id, session);
      if (p.status !== 'DRAFT')
        throw new DomainError(
          'INVALID_STATE_TRANSITION',
          `This proposal is ${p.status.toLowerCase().replace(/_/g, ' ')}.`,
        );
      const { job } = await this.contexts.load(p.jobId, session);
      assertAllocatable(job);
      const lines = await this.applyValidation(p, false, session);
      assertNoBlocking(lines);
      const unacked = lines.filter((l) => l.validation.warnings.some((w) => !w.acknowledged));
      if (unacked.length > 0)
        throw new DomainError(
          'UNACKNOWLEDGED_WARNINGS',
          'Acknowledge the warnings before submitting.',
          unacked.map((l) => ({
            lineId: l.lineId,
            codes: l.validation.warnings
              .filter((w) => !w.acknowledged)
              .map((w) => w.code)
              .join(','),
          })),
        );

      // Guard 1: position places (replacements reuse the replaced person's confirmed place).
      if (p.type === 'STANDARD')
        for (const [positionId, n] of countBy(lines, (l) => l.positionId.toHexString()))
          await this.jobs.reservePlaces(job._id, new Types.ObjectId(positionId), n, session);
      // Guard 2: vendor offered headcount.
      for (const [invitationId, n] of countBy(
        lines.filter((l) => l.assigneeKind === 'VENDOR_WORKER'),
        (l) => l.invitationId.toHexString(),
      ))
        await this.reserveVendor(new Types.ObjectId(invitationId), n, session);
      // Guard 3: the persons' time.
      const commitmentIds = await this.commitments.hold(
        lines.map((l) => ({
          personId: l.personId,
          jobId: job._id,
          positionId: l.positionId,
          proposalId: p._id,
          schedule: l.schedule,
        })),
        session,
      );
      const held = lines.map((l, i) => ({ ...l, commitmentId: commitmentIds[i] }));

      const updated = await this.proposals
        .findOneAndUpdate(
          { _id: p._id, status: 'DRAFT', version: p.version },
          {
            $set: { status: 'PENDING_APPROVAL', lines: held, submittedAt: new Date() },
            $inc: { version: 1 },
          },
          { new: true, session },
        )
        .lean<ProposalDoc>()
        .exec();
      if (!updated) throw new StateConflictError('The proposal changed at the same time. Reload and retry.');
      await this.notifications.request(
        {
          eventType: 'allocation.submitted',
          priority: 'NORMAL',
          recipients: approvers.filter((a) => a !== user.id).map((userId) => ({ userId })),
          data: { proposalNo: p.proposalNo, jobNo: job.jobNo, lines: String(lines.length), id },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'allocation_proposal.submit',
          entityType: 'AllocationProposal',
          entityId: id,
          before: { status: 'DRAFT' },
          after: { status: 'PENDING_APPROVAL', lines: lines.length },
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  private async reserveVendor(
    invitationId: Types.ObjectId,
    n: number,
    session: ClientSession,
  ): Promise<void> {
    const res = await this.invitations.updateOne(
      {
        _id: invitationId,
        $expr: {
          $gte: [
            {
              $subtract: [
                '$vendorCapacity.offeredHeadcount',
                { $add: ['$vendorCapacity.reservedCount', '$vendorCapacity.confirmedCount'] },
              ],
            },
            n,
          ],
        },
      },
      { $inc: { 'vendorCapacity.reservedCount': n } },
      { session },
    );
    if (res.matchedCount === 0)
      throw new DomainError(
        'VENDOR_HEADCOUNT_EXCEEDED',
        'The vendor did not offer enough workers for this proposal.',
        [{ invitationId: invitationId.toHexString(), requested: n }],
      );
  }

  /* ---------------------------------------------------------------- approve (ARCHITECTURE §6.3, 9 steps) */

  async approve(id: string, user: AuthUser, ctx: AuditContext): Promise<ProposalApproveResult> {
    const separate = await this.config.get('allocation.requireSeparateApprover');
    const actor = actorFromUser(user);
    const result = await this.txn.run(async (session) => {
      const p = await this.getDoc(id, session);
      if (p.status !== 'PENDING_APPROVAL')
        throw new StateConflictError('Proposal is no longer pending approval.');
      // Step 2: separation of duties (BR-ALC-07).
      if (separate && p.createdBy.toHexString() === user.id)
        throw new DomainError(
          'SELF_APPROVAL_FORBIDDEN',
          'You created this proposal, so another approver must approve it.',
        );
      // Step 1: conditional status change; the loser of a concurrent approval gets 409.
      const now = new Date();
      const approved = await this.proposals
        .findOneAndUpdate(
          { _id: p._id, status: 'PENDING_APPROVAL', version: p.version },
          {
            $set: { status: 'APPROVED', approvedBy: new Types.ObjectId(user.id), approvedAt: now },
            $inc: { version: 1 },
          },
          { new: true, session },
        )
        .lean<ProposalDoc>()
        .exec();
      if (!approved) throw new StateConflictError('Proposal is no longer pending approval.');

      const { job, company, site } = await this.contexts.load(p.jobId, session);
      assertAllocatable(job);
      // BR-WO-01: the client must have signed the work order.
      const workOrder = await this.workOrders.requireDeployable(job._id, session);
      // Step 3: revalidate eligibility, commitments, capacity and responses.
      const lines = await this.applyValidation(p, true, session);
      assertNoBlocking(lines);

      // Step 4: lock the persons, then HELD → CONFIRMED.
      await this.commitments.lock(
        lines.map((l) => l.personId),
        session,
      );
      const assignmentIds = lines.map(() => new Types.ObjectId());
      for (const [i, l] of lines.entries()) {
        if (!l.commitmentId)
          throw new DomainError('COMMITMENT_CONFLICT', 'A line has no hold. Reload the proposal.', [
            { lineId: l.lineId },
          ]);
        await this.commitments.confirm(l.commitmentId, assignmentIds[i] as Types.ObjectId, session);
      }

      // Step 5: counters.
      if (p.type === 'STANDARD')
        for (const [positionId, n] of countBy(lines, (l) => l.positionId.toHexString()))
          await this.jobs.confirmHeld(job._id, new Types.ObjectId(positionId), n, session);
      for (const [invitationId, n] of countBy(
        lines.filter((l) => l.assigneeKind === 'VENDOR_WORKER'),
        (l) => l.invitationId.toHexString(),
      )) {
        const res = await this.invitations.updateOne(
          { _id: new Types.ObjectId(invitationId), 'vendorCapacity.reservedCount': { $gte: n } },
          { $inc: { 'vendorCapacity.reservedCount': -n, 'vendorCapacity.confirmedCount': n } },
          { session },
        );
        if (res.matchedCount === 0)
          throw new DomainError(
            'VENDOR_HEADCOUNT_EXCEEDED',
            'The vendor reservation for this proposal is gone. Reload.',
          );
      }
      // Responses used by an approved proposal can no longer change (ARCHITECTURE §6.4).
      await this.invitations.updateMany(
        { _id: { $in: lines.map((l) => l.invitationId) } },
        { $set: { lockedByProposal: true }, $inc: { version: 1 } },
        { session },
      );

      // Replacement: the old assignment ends and frees its time in the same transaction (FR-ASG-04).
      let replaced: AssignmentDoc | null = null;
      if (p.type === 'REPLACEMENT' && p.replacesAssignmentId) {
        replaced = await this.assignments
          .findOneAndUpdate(
            { _id: p.replacesAssignmentId, status: { $in: LIVE_ASSIGNMENT_STATUSES } },
            {
              $set: { status: 'REPLACED', replacedById: assignmentIds[0] },
              $push: {
                statusHistory: {
                  from: 'CONFIRMED',
                  to: 'REPLACED',
                  by: new Types.ObjectId(user.id),
                  at: now,
                  reason: `Replaced by proposal ${p.proposalNo}`,
                },
              },
              $inc: { version: 1 },
            },
            { new: false, session },
          )
          .lean<AssignmentDoc>()
          .exec();
        if (!replaced)
          throw new DomainError(
            'INVALID_STATE_TRANSITION',
            'The assignment being replaced is no longer live.',
          );
        await this.commitments.releaseById(
          replaced.commitmentId,
          `Replaced by proposal ${p.proposalNo}`,
          session,
        );
      }

      // Step 6: assignments (the unique index catches a person twice on the same job).
      const prefix = await this.config.get('assignment.prefix');
      const assigneePros = await this.providers.professionalsByIds(
        lines.flatMap((l) => (l.professionalId ? [l.professionalId] : [])),
        session,
      );
      const docs: Array<Omit<AssignmentDoc, 'createdAt'>> = [];
      for (const [i, l] of lines.entries()) {
        const position = findPosition(job, l.positionId);
        docs.push({
          _id: assignmentIds[i] as Types.ObjectId,
          assignmentNo: await this.sequences.formatted('assignment', prefix, 6, session),
          jobId: job._id,
          positionId: l.positionId,
          companyId: job.companyId,
          siteId: job.siteId,
          workOrderId: workOrder._id,
          assigneeKind: l.assigneeKind,
          ...(l.professionalId ? { professionalId: l.professionalId } : {}),
          ...(l.vendorId ? { vendorId: l.vendorId } : {}),
          ...(l.workerId ? { workerId: l.workerId } : {}),
          personId: l.personId,
          ...(l.professionalId && assigneePros.get(l.professionalId.toHexString())
            ? { assigneeUserId: assigneePros.get(l.professionalId.toHexString())?.userId }
            : {}),
          assigneeName: l.name,
          schedule: { ...l.schedule, timezone: job.schedule.timezone },
          ...(l.payRatePaise !== undefined ? { payRatePaise: l.payRatePaise } : {}),
          payUnit: position.billUnit,
          billRatePaise: position.billRatePaise,
          sourceProposalId: p._id,
          commitmentId: l.commitmentId as Types.ObjectId,
          status: 'CONFIRMED',
          ...(replaced ? { replacesId: replaced._id } : {}),
          statusHistory: [{ from: 'NEW', to: 'CONFIRMED', by: new Types.ObjectId(user.id), at: now }],
          version: 0,
        });
      }
      try {
        await this.assignments.insertMany(docs, { session, ordered: true });
      } catch (err) {
        if ((err as { code?: number }).code === 11000)
          throw new DomainError(
            'DUPLICATE_PERSON_IN_JOB',
            'Someone on this proposal is already assigned to this job.',
          );
        throw err;
      }
      await this.proposals.updateOne({ _id: p._id }, { $set: { lines, assignmentIds } }, { session });

      // Step 7: job staffing status; the signed work order becomes active.
      const updatedJob = await this.jobs.advanceStatus(
        job._id,
        (j: JobDoc) => (STAFFING_STATUSES.includes(j.status) ? staffedStatus(j.positions) : j.status),
        `Proposal ${p.proposalNo} approved`,
        user.id,
        session,
      );
      await this.workOrders.markActive(workOrder, session);

      // Step 8: audit and outbox (notifications go out after commit through the relay).
      await this.outbox.add(
        [
          {
            type: 'allocation.approved',
            aggregateType: 'AllocationProposal',
            aggregateId: id,
            payload: {
              proposalId: id,
              jobId: job._id.toHexString(),
              assignmentIds: assignmentIds.map(String),
            },
          },
          ...docs.map((a) => ({
            type: 'assignment.confirmed',
            aggregateType: 'Assignment',
            aggregateId: a._id.toHexString(),
            payload: {
              assignmentId: a._id.toHexString(),
              jobId: job._id.toHexString(),
              personId: a.personId.toHexString(),
            },
          })),
          ...(replaced
            ? [
                {
                  type: 'assignment.replaced',
                  aggregateType: 'Assignment',
                  aggregateId: replaced._id.toHexString(),
                  payload: {
                    assignmentId: replaced._id.toHexString(),
                    replacedById: String(assignmentIds[0]),
                  },
                },
              ]
            : []),
        ],
        session,
      );
      await this.notifyConfirmed(job, company.legalName, site.address.city, docs, session);
      if (replaced) await this.notifyReplaced(replaced, job, session);
      await this.audit.record(
        {
          actor,
          action: 'allocation_proposal.approve',
          entityType: 'AllocationProposal',
          entityId: id,
          before: { status: 'PENDING_APPROVAL' },
          after: {
            status: 'APPROVED',
            assignmentIds: assignmentIds.map(String),
            jobStatus: updatedJob.status,
          },
          context: ctx,
        },
        session,
      );
      return { proposal: { ...approved, lines, assignmentIds }, job: updatedJob, assignmentIds };
    });
    return {
      proposal: await this.toView(result.proposal),
      assignmentIds: result.assignmentIds.map(String),
      job: { id: result.job._id.toHexString(), status: result.job.status },
    };
  }

  private async notifyConfirmed(
    job: JobDoc,
    companyName: string,
    city: string,
    docs: Array<Omit<AssignmentDoc, 'createdAt'>>,
    session: ClientSession,
  ): Promise<void> {
    for (const a of docs) {
      const data = {
        id: a._id.toHexString(),
        assignmentNo: a.assignmentNo,
        name: a.assigneeName,
        startDate: a.schedule.startDate,
        city,
        jobNo: job.jobNo,
        company: companyName,
      };
      const userIds = a.assigneeUserId
        ? [a.assigneeUserId.toHexString()]
        : a.vendorId
          ? (await this.providers.vendorAdminUserIds(a.vendorId)).map(String)
          : [];
      await this.notifications.request(
        {
          eventType: 'assignment.confirmed',
          priority: 'CRITICAL',
          recipients: userIds.map((userId) => ({ userId })),
          data,
        },
        session,
      );
    }
    const admins = await this.companies.adminUserIds(job.companyId.toHexString());
    await this.notifications.request(
      {
        eventType: 'assignment.staffed',
        priority: 'NORMAL',
        recipients: admins.map((userId) => ({ userId })),
        data: { jobNo: job.jobNo, count: String(docs.length), id: job._id.toHexString() },
      },
      session,
    );
  }

  private async notifyReplaced(old: AssignmentDoc, job: JobDoc, session: ClientSession): Promise<void> {
    const userIds = old.assigneeUserId
      ? [old.assigneeUserId.toHexString()]
      : old.vendorId
        ? (await this.providers.vendorAdminUserIds(old.vendorId)).map(String)
        : [];
    await this.notifications.request(
      {
        eventType: 'assignment.cancelled',
        priority: 'CRITICAL',
        recipients: userIds.map((userId) => ({ userId })),
        data: {
          assignmentNo: old.assignmentNo,
          jobNo: job.jobNo,
          reason: 'You were replaced on this job.',
          id: old._id.toHexString(),
        },
      },
      session,
    );
  }

  /* ---------------------------------------------------------------- reject / cancel / clone */

  async reject(id: string, reason: string, user: AuthUser, ctx: AuditContext): Promise<ProposalDoc> {
    return this.txn.run(async (session) => {
      const p = await this.getDoc(id, session);
      if (p.status !== 'PENDING_APPROVAL')
        throw new StateConflictError('Proposal is no longer pending approval.');
      const updated = await this.closeDoc(p, 'REJECTED', reason, user.id, session);
      await this.notifications.request(
        {
          eventType: 'allocation.rejected',
          priority: 'NORMAL',
          recipients: [{ userId: p.createdBy.toHexString() }],
          data: { proposalNo: p.proposalNo, reason, id },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'allocation_proposal.reject',
          entityType: 'AllocationProposal',
          entityId: id,
          before: { status: p.status },
          after: { status: 'REJECTED' },
          reason,
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  async cancel(id: string, user: AuthUser, ctx: AuditContext): Promise<ProposalDoc> {
    return this.txn.run(async (session) => {
      const p = await this.getDoc(id, session);
      if (p.status !== 'DRAFT' && p.status !== 'PENDING_APPROVAL')
        throw new DomainError(
          'INVALID_STATE_TRANSITION',
          `This proposal is ${p.status.toLowerCase().replace(/_/g, ' ')}.`,
        );
      const updated = await this.closeDoc(p, 'CANCELLED', 'Cancelled', user.id, session);
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'allocation_proposal.cancel',
          entityType: 'AllocationProposal',
          entityId: id,
          before: { status: p.status },
          after: { status: 'CANCELLED' },
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  /** Closes a proposal and, if it was pending, releases everything it held (FR-ALC-09). */
  private async closeDoc(
    p: ProposalDoc,
    to: 'REJECTED' | 'CANCELLED',
    reason: string,
    by: string | undefined,
    session: ClientSession,
  ): Promise<ProposalDoc> {
    const byId = by ? new Types.ObjectId(by) : undefined;
    const set: Record<string, unknown> =
      to === 'REJECTED'
        ? {
            status: to,
            rejectionReason: reason,
            rejectedAt: new Date(),
            ...(byId ? { rejectedBy: byId } : {}),
          }
        : { status: to, cancelledAt: new Date(), ...(byId ? { cancelledBy: byId } : {}) };
    const updated = await this.proposals
      .findOneAndUpdate(
        { _id: p._id, status: p.status, version: p.version },
        { $set: set, $inc: { version: 1 } },
        { new: true, session },
      )
      .lean<ProposalDoc>()
      .exec();
    if (!updated) throw new StateConflictError('The proposal changed at the same time. Reload and retry.');
    if (p.status === 'PENDING_APPROVAL') {
      if (p.type === 'STANDARD')
        for (const [positionId, n] of countBy(p.lines, (l) => l.positionId.toHexString()))
          await this.jobs.releaseHeld(p.jobId, new Types.ObjectId(positionId), n, session);
      for (const [invitationId, n] of countBy(
        p.lines.filter((l) => l.assigneeKind === 'VENDOR_WORKER'),
        (l) => l.invitationId.toHexString(),
      ))
        await this.invitations.updateOne(
          { _id: new Types.ObjectId(invitationId), 'vendorCapacity.reservedCount': { $gte: n } },
          { $inc: { 'vendorCapacity.reservedCount': -n } },
          { session },
        );
      await this.commitments.releaseForProposal(p._id, `Proposal ${to.toLowerCase()}`, session);
    }
    await this.outbox.add(
      {
        type: `allocation.${to === 'REJECTED' ? 'rejected' : 'cancelled'}`,
        aggregateType: 'AllocationProposal',
        aggregateId: p._id.toHexString(),
        payload: { proposalId: p._id.toHexString(), jobId: p.jobId.toHexString(), reason },
      },
      session,
    );
    return updated;
  }

  /** FR-JOB-06: a cancelled job cancels its open proposals and releases their holds. */
  async cancelAllForJob(jobId: Types.ObjectId, session: ClientSession): Promise<number> {
    const open = await this.proposals
      .find({ jobId, status: { $in: ['DRAFT', 'PENDING_APPROVAL'] } }, undefined, { session })
      .lean<ProposalDoc[]>()
      .exec();
    for (const p of open) await this.closeDoc(p, 'CANCELLED', 'Job cancelled', undefined, session);
    return open.length;
  }

  /** FR-ALC-03: a rejected (or cancelled) proposal can be cloned into a new draft. */
  async clone(id: string, user: AuthUser, ctx: AuditContext): Promise<ProposalDoc> {
    const p = await this.getDoc(id);
    if (p.status !== 'REJECTED' && p.status !== 'CANCELLED')
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        'Only rejected or cancelled proposals can be cloned.',
      );
    if (p.type === 'REPLACEMENT')
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        'Start a new replacement from the assignment instead.',
      );
    const { job } = await this.contexts.load(p.jobId);
    assertAllocatable(job);
    const lines = await this.resolveLines(
      job,
      p.lines.map((l) => ({
        positionId: l.positionId.toHexString(),
        invitationId: l.invitationId.toHexString(),
        ...(l.workerId ? { workerId: l.workerId.toHexString() } : {}),
      })),
    );
    return this.insertDraft(
      { job, lines, type: 'STANDARD', clonedFromId: p._id, ...(p.note ? { note: p.note } : {}) },
      user,
      ctx,
    );
  }

  /* ---------------------------------------------------------------- lines and validation */

  private async insertDraft(
    data: {
      job: JobDoc;
      lines: ProposalLineDoc[];
      type: ProposalDoc['type'];
      replacesAssignmentId?: Types.ObjectId;
      clonedFromId?: Types.ObjectId;
      note?: string;
    },
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<ProposalDoc> {
    const draft = {
      jobId: data.job._id,
      type: data.type,
      lines: data.lines,
      ...(data.replacesAssignmentId ? { replacesAssignmentId: data.replacesAssignmentId } : {}),
    } as ProposalDoc;
    const lines = await this.applyValidation(draft, false);
    const prefix = await this.config.get('proposal.prefix');
    return this.txn.run(async (session) => {
      const proposalNo = await this.sequences.formatted('allocation_proposal', prefix, 6, session);
      const [doc] = await this.proposals.create(
        [
          {
            proposalNo,
            jobId: data.job._id,
            type: data.type,
            ...(data.replacesAssignmentId ? { replacesAssignmentId: data.replacesAssignmentId } : {}),
            ...(data.clonedFromId ? { clonedFromId: data.clonedFromId } : {}),
            ...(data.note ? { note: data.note } : {}),
            lines,
            status: 'DRAFT',
            createdBy: new Types.ObjectId(user.id),
            assignmentIds: [],
            version: 0,
          },
        ],
        { session },
      );
      const created = (doc as unknown as { toObject(): ProposalDoc }).toObject();
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'allocation_proposal.create',
          entityType: 'AllocationProposal',
          entityId: created._id.toHexString(),
          after: { proposalNo, type: data.type, lines: lines.length, jobId: data.job._id.toHexString() },
          context: ctx,
        },
        session,
      );
      return created;
    });
  }

  /**
   * Turns line inputs into proposal lines: the invitation must belong to the job and position; a
   * professional line takes the professional's identity, a vendor line needs a named worker.
   */
  private async resolveLines(
    job: JobDoc,
    inputs: ProposalLineInput[],
    window?: { startFrom: string; endAt: string },
  ): Promise<ProposalLineDoc[]> {
    const invIds = inputs.map((l) => new Types.ObjectId(l.invitationId));
    const invs = new Map(
      (
        await this.invitations
          .find({ _id: { $in: invIds } })
          .lean<InvitationDoc[]>()
          .exec()
      ).map((i) => [i._id.toHexString(), i]),
    );
    const pros = await this.providers.professionalsByIds(
      [...invs.values()].flatMap((i) =>
        i.recipient.kind === 'PROFESSIONAL' ? [i.recipient.professionalId] : [],
      ),
    );
    const workers = await this.providers.workersByIds(
      inputs.flatMap((l) => (l.workerId ? [new Types.ObjectId(l.workerId)] : [])),
    );
    const vendors = await this.providers.vendorsByIds(
      [...invs.values()].flatMap((i) => (i.recipient.kind === 'VENDOR' ? [i.recipient.vendorId] : [])),
    );

    return inputs.map((input, idx) => {
      const lineId = `L${idx + 1}`;
      const inv = invs.get(input.invitationId);
      if (!inv || !inv.jobId.equals(job._id) || inv.positionId.toHexString() !== input.positionId)
        throw new DomainError('VALIDATION_FAILED', 'The invitation does not belong to this job position.', [
          { lineId, field: 'invitationId' },
        ]);
      const position = findPosition(job, inv.positionId);
      let schedule = positionSchedule(job, position);
      if (window) schedule = { ...schedule, startDate: window.startFrom, endDate: window.endAt };
      const latest = inv.responses[inv.responses.length - 1];
      const base = {
        lineId,
        positionId: inv.positionId,
        invitationId: inv._id,
        responseVersion: inv.currentResponseVersion,
        ...(position.payRatePaise !== undefined ? { payRatePaise: position.payRatePaise } : {}),
        validation: { blocking: [], warnings: [] } as LineValidation,
      };
      if (inv.recipient.kind === 'PROFESSIONAL') {
        if (input.workerId)
          throw new DomainError('VALIDATION_FAILED', 'A professional line does not name a worker.', [
            { lineId, field: 'workerId' },
          ]);
        const p = pros.get(inv.recipient.professionalId.toHexString());
        if (latest && latest.decision === 'INTERESTED' && !latest.fullPeriod && latest.availableDates?.length)
          schedule = restrictToDates(schedule, latest.availableDates);
        return {
          ...base,
          assigneeKind: 'PROFESSIONAL' as const,
          professionalId: inv.recipient.professionalId,
          personId: inv.recipient.personId,
          name: p?.fullName ?? inv.recipient.name,
          schedule,
        };
      }
      if (!input.workerId)
        throw new DomainError('VALIDATION_FAILED', 'Choose which of the vendor’s workers to allocate.', [
          { lineId, field: 'workerId' },
        ]);
      const w = workers.get(input.workerId);
      if (!w || !w.vendorId.equals(inv.recipient.vendorId) || !w.personId)
        throw new DomainError('WORKER_NOT_ELIGIBLE', 'This worker does not belong to the invited vendor.', [
          { lineId, field: 'workerId' },
        ]);
      const v = vendors.get(inv.recipient.vendorId.toHexString());
      return {
        ...base,
        assigneeKind: 'VENDOR_WORKER' as const,
        vendorId: inv.recipient.vendorId,
        workerId: w._id,
        personId: w.personId,
        name: `${w.fullName} (${v?.tradeName ?? v?.legalName ?? inv.recipient.name})`,
        schedule,
      };
    });
  }

  /**
   * FR-ALC-04 checks (a)–(f) and FR-ALC-05 warnings for every line. `pending` means the proposal's
   * own holds exist: its places and commitments are not counted against it.
   */
  private async applyValidation(
    p: ProposalDoc,
    pending: boolean,
    session?: ClientSession,
  ): Promise<ProposalLineDoc[]> {
    if (p.lines.length === 0) return [];
    const job = await this.jobs.getDoc(p.jobId, session);
    const company = await this.companies.getById(job.companyId, session);
    const [threshold, invs, pros, workers, vendors] = await Promise.all([
      this.config.get('allocation.lowRatingThreshold'),
      this.invitations
        .find({ _id: { $in: p.lines.map((l) => l.invitationId) } }, undefined, { session })
        .lean<InvitationDoc[]>()
        .exec(),
      this.providers.professionalsByIds(
        p.lines.flatMap((l) => (l.professionalId ? [l.professionalId] : [])),
        session,
      ),
      this.providers.workersByIds(
        p.lines.flatMap((l) => (l.workerId ? [l.workerId] : [])),
        session,
      ),
      this.providers.vendorsByIds(
        p.lines.flatMap((l) => (l.vendorId ? [l.vendorId] : [])),
        session,
      ),
    ]);
    const invById = new Map(invs.map((i) => [i._id.toHexString(), i]));
    const runs = await this.runs
      .find(
        {
          _id: {
            $in: [...new Set(invs.map((i) => i.matchRunId.toHexString()))].map((i) => new Types.ObjectId(i)),
          },
        },
        { candidates: 1 },
      )
      .lean<MatchRunDoc[]>()
      .exec();
    const overridden = new Set(
      runs.flatMap((r) =>
        r.candidates
          .filter((c) => c.overridden)
          .map((c) => `${r._id.toHexString()}:${c.providerId.toHexString()}`),
      ),
    );

    // Documents per position (positions may require different certificates).
    const proDocs = new Map<string, string[]>();
    const workerDocs = new Map<string, string[]>();
    for (const [positionId, lines] of groupBy(p.lines, (l) => l.positionId.toHexString())) {
      const position = findPosition(job, positionId);
      const sched = positionSchedule(job, position);
      const pd = await this.providers.missingDocs(
        'PROFESSIONAL',
        lines.flatMap((l) => (l.professionalId ? [l.professionalId] : [])),
        position,
        sched,
      );
      const wd = await this.providers.missingDocs(
        'VENDOR_WORKER',
        lines.flatMap((l) => (l.workerId ? [l.workerId] : [])),
        position,
        sched,
      );
      pd.forEach((v, k) => proDocs.set(`${positionId}:${k}`, v));
      wd.forEach((v, k) => workerDocs.set(`${positionId}:${k}`, v));
    }

    const live = await this.assignments
      .find(
        {
          jobId: job._id,
          personId: { $in: p.lines.map((l) => l.personId) },
          status: { $in: LIVE_ASSIGNMENT_STATUSES },
          ...(p.replacesAssignmentId ? { _id: { $ne: p.replacesAssignmentId } } : {}),
        },
        { personId: 1 },
        { session },
      )
      .lean<AssignmentDoc[]>()
      .exec();
    const assigned = new Set(live.map((a) => a.personId.toHexString()));

    const facts: LineFacts[] = [];
    for (const l of p.lines) {
      const position: PositionDoc = findPosition(job, l.positionId);
      const inv = invById.get(l.invitationId.toHexString());
      const latest = inv?.responses[inv.responses.length - 1];
      const conflicts = await this.commitments.overlapping([l.personId], l.schedule, {
        ...(pending ? { excludeProposalId: p._id } : {}),
        // A replacement may overlap the time of the person it replaces only if it is the same person.
        ...(session ? { session } : {}),
      });
      const described = (await this.commitments.describe(conflicts)).get(l.personId.toHexString()) ?? [];
      const onLeave = (await this.providers.onLeave([l.personId], l.schedule, session)).has(
        l.personId.toHexString(),
      );
      let problems: string[];
      let workerProblem: string | undefined;
      let rating = { avg: 0, count: 0 };
      if (l.assigneeKind === 'PROFESSIONAL') {
        const pro = l.professionalId ? pros.get(l.professionalId.toHexString()) : undefined;
        problems = this.providers.professionalProblems(
          pro,
          position,
          company,
          proDocs.get(`${l.positionId.toHexString()}:${l.professionalId?.toHexString()}`),
        );
        rating = { avg: pro?.performance?.ratingAvg ?? 0, count: pro?.performance?.ratingCount ?? 0 };
      } else {
        const w = l.workerId ? workers.get(l.workerId.toHexString()) : undefined;
        const v = l.vendorId ? vendors.get(l.vendorId.toHexString()) : undefined;
        problems = this.providers.workerProblems(
          w,
          v,
          position,
          company,
          workerDocs.get(`${l.positionId.toHexString()}:${l.workerId?.toHexString()}`),
        );
        if (w && l.vendorId && !w.vendorId.equals(l.vendorId))
          workerProblem = 'The worker no longer belongs to this vendor.';
        rating = { avg: v?.performance?.ratingAvg ?? 0, count: v?.performance?.ratingCount ?? 0 };
      }
      if (onLeave) problems.push('The person has approved leave during this schedule.');
      const closedReason = !inv
        ? 'The invitation no longer exists.'
        : inv.status !== 'RESPONDED_INTERESTED' || latest?.decision !== 'INTERESTED'
          ? `The invitation is ${inv.status.toLowerCase().replace(/_/g, ' ')}.`
          : undefined;
      facts.push({
        lineId: l.lineId,
        positionId: l.positionId.toHexString(),
        invitationId: l.invitationId.toHexString(),
        personId: l.personId.toHexString(),
        isVendorLine: l.assigneeKind === 'VENDOR_WORKER',
        eligibilityProblems: problems,
        ...(workerProblem ? { workerProblem } : {}),
        conflicts: described,
        alreadyAssignedInJob: assigned.has(l.personId.toHexString()),
        response: { interested: !closedReason, ...(closedReason ? { closedReason } : {}) },
        fullPeriod: l.assigneeKind === 'VENDOR_WORKER' || latest?.fullPeriod !== false,
        ratingAvg: rating.avg,
        ratingCount: rating.count,
        overridden:
          !!inv &&
          overridden.has(
            `${inv.matchRunId.toHexString()}:${(inv.recipient.kind === 'PROFESSIONAL' ? inv.recipient.professionalId : inv.recipient.vendorId).toHexString()}`,
          ),
        acknowledged: l.validation?.warnings?.filter((w) => w.acknowledged).map((w) => w.code) ?? [],
      });
    }

    const positionRemaining = new Map<string, number>();
    for (const pos of job.positions) {
      const own = pending ? p.lines.filter((l) => l.positionId.equals(pos._id)).length : 0;
      positionRemaining.set(pos._id.toHexString(), pos.available + own);
    }
    const vendorRemaining = new Map<string, number>();
    for (const inv of invs) {
      if (!inv.vendorCapacity) continue;
      const own = pending ? p.lines.filter((l) => l.invitationId.equals(inv._id)).length : 0;
      const c = inv.vendorCapacity;
      vendorRemaining.set(
        inv._id.toHexString(),
        c.offeredHeadcount - c.reservedCount - c.confirmedCount + own,
      );
    }

    const results = validateProposal(
      facts,
      { positionRemaining, vendorRemaining },
      {
        lowRatingThreshold: threshold,
        skipPositionCapacity: p.type === 'REPLACEMENT',
      },
    );
    return p.lines.map((l) => ({
      ...l,
      responseVersion: invById.get(l.invitationId.toHexString())?.currentResponseVersion ?? l.responseVersion,
      validation: results.get(l.lineId) ?? { blocking: [], warnings: [] },
    }));
  }

  /* ---------------------------------------------------------------- reads */

  async getDoc(id: string | Types.ObjectId, session?: ClientSession): Promise<ProposalDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.proposals.findById(id, undefined, { session }).lean<ProposalDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Allocation proposal', String(id));
    return doc;
  }

  async list(q: ProposalListQuery): Promise<{ items: ProposalView[]; meta: PageMeta }> {
    const filter: FilterQuery<ProposalDoc> = {};
    if (q.status) filter.status = q.status;
    if (q.jobId) filter.jobId = new Types.ObjectId(q.jobId);
    const sort: Record<string, 1 | -1> =
      q.status === 'PENDING_APPROVAL' ? { submittedAt: 1, _id: 1 } : { createdAt: -1, _id: -1 };
    const { docs, meta } = await findPage(this.proposals, filter, q, sort);
    return { items: await this.toViews(docs), meta };
  }

  async toViews(docs: ProposalDoc[]): Promise<ProposalView[]> {
    if (docs.length === 0) return [];
    const jobs = await this.jobs.docsByIds(
      [...new Set(docs.map((d) => d.jobId.toHexString()))].map((i) => new Types.ObjectId(i)),
    );
    const creators = new Map(
      (await this.users.findByIds([...new Set(docs.map((d) => d.createdBy.toHexString()))])).map((u) => [
        u._id.toHexString(),
        u.name,
      ]),
    );
    return docs.map((d) => {
      const job = jobs.get(d.jobId.toHexString());
      const s = summarise(d.lines.map((l) => l.validation));
      return {
        id: d._id.toHexString(),
        proposalNo: d.proposalNo,
        jobId: d.jobId.toHexString(),
        ...(job ? { jobNo: job.jobNo, jobTitle: job.title } : {}),
        type: d.type,
        ...(d.replacesAssignmentId ? { replacesAssignmentId: d.replacesAssignmentId.toHexString() } : {}),
        lines: d.lines.map((l) => {
          const position = job?.positions.find((p) => p._id.equals(l.positionId));
          return {
            lineId: l.lineId,
            positionId: l.positionId.toHexString(),
            ...(position ? { positionTitle: position.title } : {}),
            invitationId: l.invitationId.toHexString(),
            responseVersion: l.responseVersion,
            assigneeKind: l.assigneeKind,
            ...(l.professionalId ? { professionalId: l.professionalId.toHexString() } : {}),
            ...(l.vendorId ? { vendorId: l.vendorId.toHexString() } : {}),
            ...(l.workerId ? { workerId: l.workerId.toHexString() } : {}),
            personId: l.personId.toHexString(),
            name: l.name,
            schedule: l.schedule,
            ...(l.payRatePaise !== undefined ? { payRatePaise: l.payRatePaise } : {}),
            ...(l.commitmentId ? { commitmentId: l.commitmentId.toHexString() } : {}),
            validation: l.validation,
          };
        }),
        status: d.status,
        ...(d.note ? { note: d.note } : {}),
        createdBy: d.createdBy.toHexString(),
        createdByName: creators.get(d.createdBy.toHexString()) ?? '',
        ...(d.submittedAt ? { submittedAt: d.submittedAt.toISOString() } : {}),
        ...(d.approvedBy ? { approvedBy: d.approvedBy.toHexString() } : {}),
        ...(d.approvedAt ? { approvedAt: d.approvedAt.toISOString() } : {}),
        ...(d.rejectedBy ? { rejectedBy: d.rejectedBy.toHexString() } : {}),
        ...(d.rejectedAt ? { rejectedAt: d.rejectedAt.toISOString() } : {}),
        ...(d.rejectionReason ? { rejectionReason: d.rejectionReason } : {}),
        ...(d.clonedFromId ? { clonedFromId: d.clonedFromId.toHexString() } : {}),
        assignmentIds: d.assignmentIds.map(String),
        summary: { lines: d.lines.length, ...s },
        createdAt: new Date(d.createdAt).toISOString(),
        version: d.version,
      };
    });
  }

  async toView(doc: ProposalDoc): Promise<ProposalView> {
    const [v] = await this.toViews([doc]);
    return v as ProposalView;
  }
}

function countBy<T>(items: T[], key: (t: T) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const i of items) m.set(key(i), (m.get(key(i)) ?? 0) + 1);
  return m;
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const i of items) m.set(key(i), [...(m.get(key(i)) ?? []), i]);
  return m;
}

/** 422 with per-line details; the error code is the first blocking code found (API.md §5.4). */
function assertNoBlocking(lines: ProposalLineDoc[]): void {
  const details: ApiErrorDetail[] = [];
  let first: BlockingCode | undefined;
  for (const l of lines)
    for (const b of l.validation.blocking) {
      first ??= b.code;
      details.push({
        lineId: l.lineId,
        personId: l.personId.toHexString(),
        code: b.code,
        message: b.message,
      });
    }
  if (first) throw new DomainError(first, details[0]?.message as string, details);
}
