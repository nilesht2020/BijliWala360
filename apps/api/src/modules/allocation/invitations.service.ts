import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import type { z } from 'zod';
import {
  adminInvitationListQuerySchema,
  invitationListQuerySchema,
  invitationResponseSchema,
  type EligibleWorkerView,
  type InvitationResponseView,
  type InvitationSendInput,
  type InvitationSendResult,
  type InvitationView,
  type PageMeta,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { vendorIdsOf } from '../../core/auth/guards';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { AppConfig } from '../../core/config/app-config';
import { findPage } from '../../core/database/query';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { OutboxService } from '../../core/outbox/outbox.service';
import { CatalogService } from '../catalog/catalog.module';
import { JobsService } from '../jobs/jobs.module';
import { NotificationsService } from '../notifications/notifications.service';
import { CommitmentsService } from './commitments.service';
import { deriveLinkKey, signInvitationLink, verifyInvitationLink } from './domain/invitation-link';
import { restrictToDates, workingDates } from './domain/schedule';
import { RESPONDABLE_INVITATION_STATUSES } from './domain/states';
import { findPosition, JobContextLoader, type PositionContext } from './job-context';
import { MatchingService } from './matching.service';
import { ProviderDirectory } from './providers.service';
import {
  INVITATION_MODEL,
  type InvitationDoc,
  type InvitationResponseDoc,
  type InvitationRecipient,
} from './schemas';

type ResponseInput = z.infer<typeof invitationResponseSchema>;

/**
 * Invitations (FR-INV-01..10). This service records interest and availability only.
 * It has NO path to creating assignments or commitments (BR-ALC-02, ARCHITECTURE §6.4): it never
 * imports the proposals service or the assignment model.
 */
@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);
  private readonly linkKey: Buffer;

  constructor(
    @InjectModel(INVITATION_MODEL) private readonly invitations: Model<InvitationDoc>,
    private readonly matching: MatchingService,
    private readonly providers: ProviderDirectory,
    private readonly commitments: CommitmentsService,
    private readonly contexts: JobContextLoader,
    private readonly jobs: JobsService,
    private readonly catalog: CatalogService,
    private readonly notifications: NotificationsService,
    private readonly outbox: OutboxService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
    private readonly app: AppConfig,
  ) {
    this.linkKey = deriveLinkKey(app.env.HASH_PEPPER);
  }

  /* ---------------------------------------------------------------- send (FR-INV-01..03) */

  async send(
    runId: string,
    input: InvitationSendInput,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<InvitationSendResult> {
    const run = await this.matching.getDoc(runId);
    const pc = await this.contexts.forPosition(run.jobId, run.positionId);
    const hours = input.deadlineHours ?? (await this.config.get('invitation.responseWindowHours'));
    const deadlineAt = new Date(Date.now() + hours * 3_600_000);
    const skipped: InvitationSendResult['skipped'] = [];

    const wanted = new Map<string, { kind: 'PROFESSIONAL' | 'VENDOR'; providerId: string }>();
    for (const c of input.candidates) wanted.set(`${c.kind}:${c.providerId}`, c);
    const inRun = new Set(run.candidates.map((c) => `${c.kind}:${c.providerId.toHexString()}`));
    for (const [key, c] of wanted)
      if (!inRun.has(key)) {
        skipped.push({ ...c, reason: 'Not a candidate in this match run.' });
        wanted.delete(key);
      }

    const proIds = [...wanted.values()]
      .filter((c) => c.kind === 'PROFESSIONAL')
      .map((c) => new Types.ObjectId(c.providerId));
    const vendorIds = [...wanted.values()]
      .filter((c) => c.kind === 'VENDOR')
      .map((c) => new Types.ObjectId(c.providerId));
    const [pros, vendors, existing] = await Promise.all([
      this.providers.professionalsByIds(proIds),
      this.providers.vendorsByIds(vendorIds),
      this.invitations
        .find(
          {
            positionId: pc.position._id,
            status: { $in: ['SENT', 'VIEWED', 'RESPONDED_INTERESTED'] },
            $or: [
              { 'recipient.professionalId': { $in: proIds } },
              { 'recipient.vendorId': { $in: vendorIds } },
            ],
          },
          { recipient: 1 },
        )
        .lean<InvitationDoc[]>()
        .exec(),
    ]);
    const active = new Set(
      existing.map((i) =>
        i.recipient.kind === 'PROFESSIONAL'
          ? i.recipient.professionalId.toHexString()
          : i.recipient.vendorId.toHexString(),
      ),
    );

    const recipients: InvitationRecipient[] = [];
    for (const c of wanted.values()) {
      if (active.has(c.providerId)) {
        skipped.push({ ...c, reason: 'An invitation for this position is already active.' });
        continue;
      }
      if (c.kind === 'PROFESSIONAL') {
        const p = pros.get(c.providerId);
        if (!p?.personId || p.status !== 'APPROVED') {
          skipped.push({ ...c, reason: 'The professional is no longer approved.' });
          continue;
        }
        recipients.push({
          kind: 'PROFESSIONAL',
          professionalId: p._id,
          personId: p.personId,
          userId: p.userId,
          name: p.fullName,
        });
      } else {
        const v = vendors.get(c.providerId);
        const userIds = v ? await this.providers.vendorAdminUserIds(v._id) : [];
        if (!v || v.status !== 'APPROVED' || userIds.length === 0) {
          skipped.push({ ...c, reason: 'The vendor is no longer approved or has no admin.' });
          continue;
        }
        recipients.push({ kind: 'VENDOR', vendorId: v._id, userIds, name: v.tradeName ?? v.legalName });
      }
    }
    if (recipients.length === 0) return { created: [], skipped };

    const p = pc.position;
    const offer: InvitationDoc['offer'] = {
      ...(p.showPayRate && p.payRatePaise !== undefined
        ? { payRatePaise: p.payRatePaise, payUnit: p.billUnit }
        : {}),
      shift: { startMin: p.shift.startMin, endMin: p.shift.endMin },
      startDate: pc.schedule.startDate,
      endDate: pc.schedule.endDate,
      weekdays: pc.schedule.weekdays,
      excludedDates: pc.schedule.excludedDates,
      areaLabel: `${pc.site.address.city}, ${pc.site.address.state}`,
      allowPartialAvailability: p.allowPartialAvailability,
    };
    const sentBy = new Types.ObjectId(user.id);

    const created = await this.txn.run(async (session) => {
      const docs = await this.invitations.insertMany(
        recipients.map((recipient) => ({
          jobId: pc.job._id,
          positionId: p._id,
          matchRunId: run._id,
          recipient,
          offer,
          deadlineAt,
          status: 'SENT',
          sentBy,
          responses: [],
          currentResponseVersion: 0,
          ...(recipient.kind === 'VENDOR'
            ? { vendorCapacity: { offeredHeadcount: 0, reservedCount: 0, confirmedCount: 0 } }
            : {}),
          lockedByProposal: false,
        })),
        { session, ordered: true },
      );
      for (const doc of docs) {
        const inv = doc.toObject() as InvitationDoc;
        const id = inv._id.toHexString();
        const userIds =
          inv.recipient.kind === 'PROFESSIONAL' ? [inv.recipient.userId] : inv.recipient.userIds;
        await this.notifications.request(
          {
            eventType: 'invitation.sent',
            priority: 'CRITICAL',
            recipients: userIds.map((u) => ({ userId: u.toHexString() })),
            data: {
              id,
              position: p.title,
              area: offer.areaLabel,
              startDate: offer.startDate,
              deadline: deadlineAt.toISOString().replace('T', ' ').slice(0, 16),
              link: this.deepLink(id, deadlineAt),
            },
          },
          session,
        );
      }
      await this.outbox.add(
        docs.map((d) => ({
          type: 'invitation.sent',
          aggregateType: 'Invitation',
          aggregateId: String(d._id),
          payload: {
            invitationId: String(d._id),
            jobId: pc.job._id.toHexString(),
            positionId: p._id.toHexString(),
          },
        })),
        session,
      );
      // SRS §6.1 stage 3: inviting moves the job into allocation.
      if (pc.job.status === 'MATCHING')
        await this.jobs.advanceStatus(pc.job._id, 'ALLOCATING', 'Invitations sent', user.id, session);
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'invitation.send',
          entityType: 'MatchRun',
          entityId: runId,
          after: { count: docs.length, deadlineAt: deadlineAt.toISOString() },
          context: ctx,
        },
        session,
      );
      return docs.map((d) => d.toObject() as InvitationDoc);
    });

    return {
      created: created.map((i) => ({
        id: i._id.toHexString(),
        kind: i.recipient.kind,
        providerId:
          i.recipient.kind === 'PROFESSIONAL'
            ? i.recipient.professionalId.toHexString()
            : i.recipient.vendorId.toHexString(),
      })),
      skipped,
    };
  }

  deepLink(invitationId: string, expiresAt: Date): string {
    return `${this.app.env.WEB_BASE_URL}/api/v1/i/${signInvitationLink(invitationId, expiresAt, this.linkKey)}`;
  }

  /** Where a deep link leads; invalid or expired links fall back to the inbox. */
  resolveLink(token: string): string {
    const id = verifyInvitationLink(token, this.linkKey);
    return `${this.app.env.WEB_BASE_URL}/provider/invitations${id ? `/${id}` : ''}`;
  }

  /* ---------------------------------------------------------------- provider side */

  private recipientFilter(user: AuthUser): FilterQuery<InvitationDoc> {
    if (user.userType === 'PROFESSIONAL')
      return { 'recipient.kind': 'PROFESSIONAL', 'recipient.userId': new Types.ObjectId(user.id) };
    const [vendorId] = vendorIdsOf(user);
    if (user.userType === 'VENDOR' && vendorId)
      return { 'recipient.kind': 'VENDOR', 'recipient.vendorId': new Types.ObjectId(vendorId) };
    throw new DomainError('PROVIDER_PROFILE_MISSING', 'Only professionals and vendors receive invitations.');
  }

  async listMine(
    user: AuthUser,
    q: z.infer<typeof invitationListQuerySchema>,
  ): Promise<{ items: InvitationView[]; meta: PageMeta }> {
    const filter = this.recipientFilter(user);
    if (q.status) filter.status = q.status;
    const { docs, meta } = await findPage(this.invitations, filter, q, { createdAt: -1, _id: -1 });
    return { items: await this.toViews(docs, false), meta };
  }

  async getMine(user: AuthUser, id: string): Promise<InvitationDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.invitations
          .findOne({ _id: id, ...this.recipientFilter(user) })
          .lean<InvitationDoc>()
          .exec()
      : null;
    if (!doc) throw new NotFoundError('Invitation', id);
    return doc;
  }

  /** SENT → VIEWED; any later call is a no-op. */
  async markViewed(user: AuthUser, id: string): Promise<InvitationDoc> {
    const inv = await this.getMine(user, id);
    if (inv.status !== 'SENT') return inv;
    const updated = await this.invitations
      .findOneAndUpdate(
        { _id: inv._id, status: 'SENT' },
        { $set: { status: 'VIEWED', viewedAt: new Date() }, $inc: { version: 1 } },
        { new: true },
      )
      .lean<InvitationDoc>()
      .exec();
    return updated ?? (await this.getMine(user, id));
  }

  /** Vendor: eligible, uncommitted workers for the invitation's position (FR-INV-06). */
  async eligibleWorkersFor(user: AuthUser, id: string): Promise<EligibleWorkerView[]> {
    const inv = await this.getMine(user, id);
    if (inv.recipient.kind !== 'VENDOR') throw new NotFoundError('Invitation', id);
    const pc = await this.contexts.forPosition(inv.jobId, inv.positionId, { requireAllocatable: false });
    const list = await this.matching.eligibleWorkers(inv.recipient.vendorId, pc);
    return list.map(({ doc: _doc, ...w }) => w);
  }

  /**
   * FR-INV-05..07, FR-INV-10. Appends a response version (or does nothing when it equals the
   * latest). Conditional on the invitation still being open, before its deadline and unlocked.
   * Never creates an assignment (FR-INV-08).
   */
  async respond(
    user: AuthUser,
    id: string,
    input: ResponseInput,
    idempotencyKey: string | undefined,
    ctx: AuditContext,
  ): Promise<InvitationDoc> {
    const inv = await this.getMine(user, id);
    if (inv.lockedByProposal)
      throw new DomainError(
        'INVITATION_LOCKED',
        'You are already allocated through this invitation; it can no longer change.',
      );
    if (!RESPONDABLE_INVITATION_STATUSES.includes(inv.status))
      throw new DomainError('INVITATION_CLOSED', `This invitation is ${inv.status.toLowerCase()}.`);
    if (inv.deadlineAt.getTime() <= Date.now())
      throw new DomainError('INVITATION_DEADLINE_PASSED', 'The response deadline has passed.');
    const pc = await this.contexts.forPosition(inv.jobId, inv.positionId, { requireAllocatable: false });
    if (pc.job.status === 'CANCELLED' || pc.job.status === 'ON_HOLD' || pc.job.status === 'COMPLETED')
      throw new DomainError('INVITATION_CLOSED', 'This job is not taking responses right now.');

    const response = await this.buildResponse(inv, pc, input, user, idempotencyKey);
    const latest = inv.responses[inv.responses.length - 1];
    if (latest && sameAnswer(latest, response)) return inv;

    const next = inv.currentResponseVersion + 1;
    const now = new Date();
    const set: Record<string, unknown> = {
      status: response.decision === 'INTERESTED' ? 'RESPONDED_INTERESTED' : 'RESPONDED_DECLINED',
      currentResponseVersion: next,
    };
    if (inv.recipient.kind === 'VENDOR' && response.decision === 'INTERESTED')
      set['vendorCapacity.offeredHeadcount'] = response.offeredHeadcount;

    return this.txn.run(async (session) => {
      const updated = await this.invitations
        .findOneAndUpdate(
          {
            _id: inv._id,
            version: inv.version,
            status: { $in: RESPONDABLE_INVITATION_STATUSES },
            lockedByProposal: false,
            deadlineAt: { $gt: now },
          },
          { $push: { responses: { ...response, responseVersion: next } }, $set: set, $inc: { version: 1 } },
          { new: true, session },
        )
        .lean<InvitationDoc>()
        .exec();
      if (!updated)
        throw new DomainError(
          'CONCURRENT_MODIFICATION',
          'This invitation changed at the same time. Reload and retry.',
        );
      await this.outbox.add(
        {
          type: 'invitation.responded',
          aggregateType: 'Invitation',
          aggregateId: id,
          payload: {
            invitationId: id,
            jobId: inv.jobId.toHexString(),
            decision: response.decision,
            responseVersion: next,
          },
        },
        session,
      );
      await this.notifications.request(
        {
          eventType: 'invitation.responded',
          priority: 'NORMAL',
          recipients: [{ userId: inv.sentBy.toHexString() }],
          data: {
            name: inv.recipient.name,
            decision: response.decision === 'INTERESTED' ? 'is interested' : 'declined',
            position: pc.position.title,
            jobNo: pc.job.jobNo,
            jobId: pc.job._id.toHexString(),
          },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'invitation.respond',
          entityType: 'Invitation',
          entityId: id,
          after: {
            decision: response.decision,
            responseVersion: next,
            offeredHeadcount: response.offeredHeadcount,
          },
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  private async buildResponse(
    inv: InvitationDoc,
    pc: PositionContext,
    input: ResponseInput,
    user: AuthUser,
    idempotencyKey: string | undefined,
  ): Promise<Omit<InvitationResponseDoc, 'responseVersion'>> {
    const base = {
      decision: input.decision,
      by: new Types.ObjectId(user.id),
      at: new Date(),
      ...(idempotencyKey ? { idempotencyKey } : {}),
    };
    if (input.decision === 'DECLINED')
      return {
        ...base,
        fullPeriod: true,
        ...(input.declineReason ? { declineReason: input.declineReason } : {}),
        availabilitySnapshot: { checkedAt: new Date(), calendarOk: true, conflicts: [] },
      };

    if (inv.recipient.kind === 'PROFESSIONAL') {
      if (input.offeredHeadcount !== undefined || input.proposedWorkerIds?.length)
        throw new DomainError('VALIDATION_FAILED', 'Only vendors offer a headcount or name workers.');
      let schedule = pc.schedule;
      let availableDates: string[] | undefined;
      if (!input.fullPeriod) {
        if (!pc.position.allowPartialAvailability)
          throw new DomainError('VALIDATION_FAILED', 'This position needs you for the whole period.', [
            { field: 'fullPeriod' },
          ]);
        const valid = new Set(workingDates(pc.schedule));
        availableDates = [...new Set(input.availableDates ?? [])].sort();
        const outside = availableDates.filter((d) => !valid.has(d));
        if (outside.length > 0 || availableDates.length === 0)
          throw new DomainError('VALIDATION_FAILED', 'Choose dates on which the job works.', [
            { field: 'availableDates', message: outside.slice(0, 5).join(', ') },
          ]);
        schedule = restrictToDates(pc.schedule, availableDates);
      }
      const p = (await this.providers.professionalsByIds([inv.recipient.professionalId])).get(
        inv.recipient.professionalId.toHexString(),
      );
      const found = await this.commitments.overlapping([inv.recipient.personId], schedule);
      const described = await this.commitments.describe(found);
      return {
        ...base,
        fullPeriod: input.fullPeriod,
        ...(availableDates ? { availableDates } : {}),
        availabilitySnapshot: {
          checkedAt: new Date(),
          calendarOk: this.providers.calendarProblems(p?.availability, schedule).length === 0,
          conflicts: (described.get(inv.recipient.personId.toHexString()) ?? []).map((w) => ({
            personId: inv.recipient.kind === 'PROFESSIONAL' ? inv.recipient.personId.toHexString() : '',
            with: w,
          })),
        },
      };
    }

    // Vendor (FR-INV-06)
    if (!input.offeredHeadcount)
      throw new DomainError('VALIDATION_FAILED', 'Tell us how many workers you can supply.', [
        { field: 'offeredHeadcount' },
      ]);
    const workers = await this.matching.eligibleWorkers(inv.recipient.vendorId, pc);
    const available = workers.filter((w) => w.available);
    if (input.offeredHeadcount > available.length)
      throw new DomainError(
        'OFFERED_HEADCOUNT_EXCEEDS_ELIGIBLE',
        `You have ${available.length} eligible worker(s) free for these dates; you offered ${input.offeredHeadcount}.`,
        [{ field: 'offeredHeadcount', eligible: available.length }],
      );
    const cap = inv.vendorCapacity ?? { offeredHeadcount: 0, reservedCount: 0, confirmedCount: 0 };
    if (input.offeredHeadcount < cap.reservedCount + cap.confirmedCount)
      throw new DomainError(
        'VENDOR_HEADCOUNT_EXCEEDED',
        `${cap.reservedCount + cap.confirmedCount} of your workers are already proposed or confirmed; you cannot offer fewer.`,
      );
    const proposed = [...new Set(input.proposedWorkerIds ?? [])];
    if (proposed.length > input.offeredHeadcount)
      throw new DomainError('VALIDATION_FAILED', 'Name at most as many workers as you offer.', [
        { field: 'proposedWorkerIds' },
      ]);
    const freeIds = new Set(available.map((w) => w.workerId));
    const bad = proposed.filter((w) => !freeIds.has(w));
    if (bad.length > 0)
      throw new DomainError(
        'WORKER_NOT_ELIGIBLE',
        'Some named workers are not eligible or not free on these dates.',
        [{ field: 'proposedWorkerIds', ids: bad.join(',') }],
      );
    return {
      ...base,
      fullPeriod: true,
      offeredHeadcount: input.offeredHeadcount,
      ...(proposed.length ? { proposedWorkerIds: proposed.map((w) => new Types.ObjectId(w)) } : {}),
      availabilitySnapshot: {
        checkedAt: new Date(),
        calendarOk: true,
        conflicts: workers
          .filter((w) => !w.available)
          .map((w) => ({
            personId: w.doc.personId?.toHexString() ?? '',
            workerId: w.workerId,
            with: w.reason ?? '',
          })),
      },
    };
  }

  /* ---------------------------------------------------------------- admin side */

  async adminList(
    jobId: string,
    q: z.infer<typeof adminInvitationListQuerySchema>,
  ): Promise<{ items: InvitationView[]; meta: PageMeta }> {
    if (!Types.ObjectId.isValid(jobId)) throw new NotFoundError('Job', jobId);
    const filter: FilterQuery<InvitationDoc> = { jobId: new Types.ObjectId(jobId) };
    if (q.positionId) filter.positionId = new Types.ObjectId(q.positionId);
    if (q.status) filter.status = q.status;
    const { docs, meta } = await findPage(this.invitations, filter, q, { createdAt: -1, _id: -1 });
    return { items: await this.toViews(docs, true), meta };
  }

  async getDoc(id: string | Types.ObjectId, session?: ClientSession): Promise<InvitationDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.invitations.findById(id, undefined, { session }).lean<InvitationDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Invitation', String(id));
    return doc;
  }

  async withdraw(id: string, reason: string, user: AuthUser, ctx: AuditContext): Promise<InvitationDoc> {
    const inv = await this.getDoc(id);
    if (inv.lockedByProposal)
      throw new DomainError(
        'INVITATION_LOCKED',
        'An approved proposal uses this invitation; it cannot be withdrawn.',
      );
    if (!RESPONDABLE_INVITATION_STATUSES.includes(inv.status))
      throw new DomainError('INVITATION_CLOSED', `This invitation is already ${inv.status.toLowerCase()}.`);
    return this.txn.run(async (session) => {
      const updated = await this.withdrawDoc(inv, reason, user.id, session);
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'invitation.withdraw',
          entityType: 'Invitation',
          entityId: id,
          before: { status: inv.status },
          after: { status: 'WITHDRAWN' },
          reason,
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  private async withdrawDoc(
    inv: InvitationDoc,
    reason: string,
    by: string | undefined,
    session: ClientSession,
  ): Promise<InvitationDoc> {
    const updated = await this.invitations
      .findOneAndUpdate(
        {
          _id: inv._id,
          version: inv.version,
          lockedByProposal: false,
          status: { $in: RESPONDABLE_INVITATION_STATUSES },
        },
        {
          $set: {
            status: 'WITHDRAWN',
            withdrawReason: reason,
            ...(by ? { withdrawnBy: new Types.ObjectId(by) } : {}),
          },
          $inc: { version: 1 },
        },
        { new: true, session },
      )
      .lean<InvitationDoc>()
      .exec();
    if (!updated)
      throw new DomainError(
        'CONCURRENT_MODIFICATION',
        'This invitation changed at the same time. Reload and retry.',
      );
    const userIds = inv.recipient.kind === 'PROFESSIONAL' ? [inv.recipient.userId] : inv.recipient.userIds;
    await this.notifications.request(
      {
        eventType: 'invitation.withdrawn',
        priority: 'NORMAL',
        recipients: userIds.map((u) => ({ userId: u.toHexString() })),
        data: { id: inv._id.toHexString(), area: inv.offer.areaLabel, reason },
      },
      session,
    );
    return updated;
  }

  /** FR-JOB-06: a cancelled job withdraws every open, unlocked invitation. */
  async withdrawAllForJob(jobId: Types.ObjectId, reason: string, session: ClientSession): Promise<number> {
    const open = await this.invitations
      .find({ jobId, lockedByProposal: false, status: { $in: RESPONDABLE_INVITATION_STATUSES } }, undefined, {
        session,
      })
      .lean<InvitationDoc[]>()
      .exec();
    for (const inv of open) await this.withdrawDoc(inv, reason, undefined, session);
    return open.length;
  }

  /** FR-INV-09: unanswered invitations past their deadline expire. Answered ones stay as answered. */
  async expireDue(now = new Date()): Promise<number> {
    const res = await this.invitations.updateMany(
      { status: { $in: ['SENT', 'VIEWED'] }, deadlineAt: { $lte: now } },
      { $set: { status: 'EXPIRED' }, $inc: { version: 1 } },
    );
    if (res.modifiedCount > 0) this.logger.log(`Expired ${res.modifiedCount} invitation(s)`);
    return res.modifiedCount;
  }

  /* ---------------------------------------------------------------- views */

  async toViews(docs: InvitationDoc[], admin: boolean): Promise<InvitationView[]> {
    if (docs.length === 0) return [];
    const [jobs, { skills, categories }] = await Promise.all([
      this.jobs.docsByIds(
        [...new Set(docs.map((d) => d.jobId.toHexString()))].map((i) => new Types.ObjectId(i)),
      ),
      this.catalog.nameLookups(),
    ]);
    return docs.map((d) => {
      const job = jobs.get(d.jobId.toHexString());
      const position = job ? safePosition(job, d.positionId) : undefined;
      const latest = d.responses[d.responses.length - 1];
      return {
        id: d._id.toHexString(),
        jobId: d.jobId.toHexString(),
        ...(job ? { jobNo: job.jobNo } : {}),
        positionId: d.positionId.toHexString(),
        positionTitle: position?.title ?? '',
        ...(position ? { skillName: skills.get(position.skillId.toHexString())?.name ?? '' } : {}),
        ...(job ? { categoryName: categories.get(job.categoryId.toHexString()) ?? '' } : {}),
        recipient: {
          kind: d.recipient.kind,
          providerId:
            d.recipient.kind === 'PROFESSIONAL'
              ? d.recipient.professionalId.toHexString()
              : d.recipient.vendorId.toHexString(),
          name: d.recipient.name,
        },
        offer: {
          ...(d.offer.payRatePaise !== undefined
            ? { payRatePaise: d.offer.payRatePaise, payUnit: d.offer.payUnit }
            : {}),
          shift: d.offer.shift,
          startDate: d.offer.startDate,
          endDate: d.offer.endDate,
          weekdays: d.offer.weekdays,
          areaLabel: d.offer.areaLabel,
          allowPartialAvailability: d.offer.allowPartialAvailability,
          ...(job?.description ? { description: job.description.slice(0, 1000) } : {}),
        },
        deadlineAt: d.deadlineAt.toISOString(),
        status: d.status,
        ...(d.viewedAt ? { viewedAt: d.viewedAt.toISOString() } : {}),
        ...(latest ? { latestResponse: responseView(latest) } : {}),
        ...(d.vendorCapacity ? { vendorCapacity: d.vendorCapacity } : {}),
        lockedByProposal: d.lockedByProposal,
        createdAt: d.createdAt.toISOString(),
        ...(admin
          ? {
              responses: d.responses.map(responseView),
              ...(d.withdrawReason ? { withdrawReason: d.withdrawReason } : {}),
            }
          : {}),
        version: d.version,
      };
    });
  }

  async toView(doc: InvitationDoc, admin: boolean): Promise<InvitationView> {
    const [v] = await this.toViews([doc], admin);
    return v as InvitationView;
  }
}

function safePosition(job: Parameters<typeof findPosition>[0], positionId: Types.ObjectId) {
  try {
    return findPosition(job, positionId);
  } catch {
    return undefined;
  }
}

export function responseView(r: InvitationResponseDoc): InvitationResponseView {
  return {
    responseVersion: r.responseVersion,
    decision: r.decision,
    at: new Date(r.at).toISOString(),
    fullPeriod: r.fullPeriod,
    ...(r.availableDates ? { availableDates: r.availableDates } : {}),
    ...(r.declineReason ? { declineReason: r.declineReason } : {}),
    ...(r.offeredHeadcount !== undefined ? { offeredHeadcount: r.offeredHeadcount } : {}),
    ...(r.proposedWorkerIds ? { proposedWorkerIds: r.proposedWorkerIds.map((w) => String(w)) } : {}),
    availabilitySnapshot: {
      checkedAt: new Date(r.availabilitySnapshot.checkedAt).toISOString(),
      calendarOk: r.availabilitySnapshot.calendarOk,
      conflicts: r.availabilitySnapshot.conflicts,
    },
  };
}

/** Two answers are the same when the provider-chosen fields match (ARCHITECTURE §6.4 no-op rule). */
function sameAnswer(
  a: Omit<InvitationResponseDoc, 'responseVersion'>,
  b: Omit<InvitationResponseDoc, 'responseVersion'>,
): boolean {
  const norm = (r: typeof a) =>
    JSON.stringify([
      r.decision,
      r.fullPeriod,
      [...(r.availableDates ?? [])].sort(),
      r.offeredHeadcount ?? null,
      [...(r.proposedWorkerIds ?? []).map(String)].sort(),
      r.declineReason ?? null,
    ]);
  return norm(a) === norm(b);
}
