import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import {
  NEVER_OVERRIDABLE,
  type EligibleWorkerView,
  type MatchExclusionReason,
  type MatchOverrideInput,
  type MatchRunSummary,
  type MatchRunView,
  type MatchingWeights,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { JobsService } from '../jobs/jobs.module';
import type { ProfessionalDoc } from '../professionals/professionals.module';
import type { VendorDoc, WorkerDoc } from '../vendors/vendors.module';
import { CommitmentsService } from './commitments.service';
import { breakdownOf, score } from './domain/scoring';
import { haversineKm } from './domain/schedule';
import { JobContextLoader, type PositionContext } from './job-context';
import { ProviderDirectory } from './providers.service';
import {
  ASSIGNMENT_MODEL,
  INVITATION_MODEL,
  MATCH_RUN_MODEL,
  type AssignmentDoc,
  type InvitationDoc,
  type MatchCandidateDoc,
  type MatchExclusionDoc,
  type MatchRunDoc,
} from './schemas';

const EXCLUDED_CAP = 500;
const TOP_WORKERS = 5;

type Scored = Omit<MatchCandidateDoc, 'rank'>;

interface PersonStats {
  active: number;
  withCompany: number;
}

/**
 * Matching engine (ARCHITECTURE §6.8, FR-MAT-01..06): `$geoNear` + status/skill `$match` in MongoDB,
 * then commitment, calendar, document and block checks in the application on the reduced set,
 * then a pure weighted score. Every run is stored with its inputs, weights and exclusions.
 */
@Injectable()
export class MatchingService {
  constructor(
    @InjectModel(MATCH_RUN_MODEL) private readonly runs: Model<MatchRunDoc>,
    @InjectModel(ASSIGNMENT_MODEL) private readonly assignments: Model<AssignmentDoc>,
    @InjectModel(INVITATION_MODEL) private readonly invitations: Model<InvitationDoc>,
    private readonly providers: ProviderDirectory,
    private readonly commitments: CommitmentsService,
    private readonly contexts: JobContextLoader,
    private readonly jobs: JobsService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  /* ---------------------------------------------------------------- run */

  async run(jobId: string, positionId: string, user: AuthUser, ctx: AuditContext): Promise<MatchRunDoc> {
    const started = Date.now();
    const pc = await this.contexts.forPosition(jobId, positionId);
    const [weights, weightsVersion, maxRadiusKm, maxCandidates, overridable] = await Promise.all([
      this.config.get('matching.weights'),
      this.config.versionOf('matching.weights'),
      this.config.get('matching.maxRadiusKm'),
      this.config.get('matching.maxCandidates'),
      this.config.get('matching.overridableRules'),
    ]);
    const near = pc.site.location;
    const skillId = pc.position.skillId;

    const [pros, vendorRows] = await Promise.all([
      this.providers.professionals
        .aggregate<ProfessionalDoc & { dist: number }>([
          {
            $geoNear: {
              near,
              key: 'serviceLocation',
              distanceField: 'dist',
              maxDistance: maxRadiusKm * 1000,
              spherical: true,
              query: {
                status: 'APPROVED',
                'eligibility.isMatchable': true,
                'eligibility.verifiedSkillIds': skillId,
              },
            },
          },
          { $limit: maxCandidates },
        ])
        .exec(),
      this.providers.vendors
        .aggregate<VendorDoc & { dist: number }>([
          {
            $geoNear: {
              near,
              key: 'operatingLocations.point',
              distanceField: 'dist',
              maxDistance: maxRadiusKm * 1000,
              spherical: true,
              query: { status: 'APPROVED', 'eligibility.isMatchable': true },
            },
          },
          { $limit: maxCandidates },
        ])
        .exec(),
    ]);
    const workers = vendorRows.length
      ? await this.providers.workers
          .find({
            vendorId: { $in: vendorRows.map((v) => v._id) },
            status: 'ACTIVE',
            'eligibility.isMatchable': true,
            'eligibility.verifiedSkillIds': skillId,
          })
          .lean<WorkerDoc[]>()
          .exec()
      : [];

    const facts = await this.gatherFacts(pc, pros, workers);
    const isOverridable = (reasons: MatchExclusionReason[]) =>
      reasons.every((r) => !NEVER_OVERRIDABLE.includes(r) && (overridable as readonly string[]).includes(r));

    const candidates: Scored[] = [];
    const excluded: MatchExclusionDoc[] = [];

    for (const p of pros) {
      const distanceKm = round1(p.dist / 1000);
      const reasons = this.professionalReasons(p, pc, distanceKm, facts);
      const scored = this.scoreProfessional(p, pc, distanceKm, maxRadiusKm, weights, facts.stats);
      if (reasons.length === 0) candidates.push(scored);
      else
        excluded.push({
          kind: 'PROFESSIONAL',
          providerId: p._id,
          name: p.fullName,
          reasons,
          distanceKm,
          ...(isOverridable(reasons) ? { candidate: scored } : {}),
        });
    }

    const workersByVendor = new Map<string, WorkerDoc[]>();
    for (const w of workers)
      workersByVendor.set(w.vendorId.toHexString(), [
        ...(workersByVendor.get(w.vendorId.toHexString()) ?? []),
        w,
      ]);

    for (const v of vendorRows) {
      const site: [number, number] = near.coordinates;
      const locs = v.operatingLocations.map((l) => ({
        d: haversineKm(l.point.coordinates, site),
        r: l.radiusKm,
      }));
      const covering = locs.filter((l) => l.d <= Math.min(l.r, maxRadiusKm));
      const distanceKm = round1(Math.min(...(covering.length ? covering : locs).map((l) => l.d)));
      const reasons: MatchExclusionReason[] = [];
      if (this.providers.isBlocked(pc.company, 'VENDOR', v._id)) reasons.push('BLOCKED');
      if (covering.length === 0) reasons.push('DISTANCE');
      const ranked = (workersByVendor.get(v._id.toHexString()) ?? [])
        .filter((w) => this.workerReasons(w, pc, facts).length === 0)
        .map((w) => ({
          w,
          score: score(
            breakdownOf({
              ...this.workerInput(w, pc, facts.stats),
              distanceKm,
              maxRadiusKm,
            }),
            weights,
          ),
        }))
        .sort((a, b) => b.score - a.score);
      if (ranked.length === 0) reasons.push('NO_ELIGIBLE_WORKERS');
      const best = ranked[0];
      const breakdown = breakdownOf({
        ...(best ? this.workerInput(best.w, pc, facts.stats) : emptyInput(pc)),
        distanceKm,
        maxRadiusKm,
        ratingAvg: v.performance?.ratingAvg ?? 0,
        ratingCount: v.performance?.ratingCount ?? 0,
      });
      const scored: Scored = {
        kind: 'VENDOR',
        providerId: v._id,
        name: v.tradeName ?? v.legalName,
        eligibleWorkerCount: ranked.length,
        topWorkers: ranked
          .slice(0, TOP_WORKERS)
          .map((r) => ({ workerId: r.w._id, name: r.w.fullName, score: r.score })),
        distanceKm,
        score: score(breakdown, weights),
        breakdown,
        ratingAvg: v.performance?.ratingAvg ?? 0,
      };
      if (reasons.length === 0) candidates.push(scored);
      else
        excluded.push({
          kind: 'VENDOR',
          providerId: v._id,
          name: scored.name,
          reasons,
          distanceKm,
          ...(isOverridable(reasons) ? { candidate: scored } : {}),
        });
    }

    candidates.sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm);
    const doc = await this.txn.run(async (session) => {
      const [created] = await this.runs.create(
        [
          {
            jobId: pc.job._id,
            positionId: pc.position._id,
            runBy: new Types.ObjectId(user.id),
            runAt: new Date(),
            inputs: {
              skillId,
              siteLocation: { lat: near.coordinates[1], lng: near.coordinates[0] },
              schedule: pc.schedule,
              minExperienceYears: pc.position.minExperienceYears,
              requiredCertDocTypeCodes: pc.position.requiredCertDocTypeCodes,
              maxRadiusKm,
            },
            weights: { version: weightsVersion, values: weights },
            candidates: candidates.map((c, i) => ({ ...c, rank: i + 1 })),
            excluded: excluded.slice(0, EXCLUDED_CAP),
            excludedCount: excluded.length,
            overrides: [],
            durationMs: Date.now() - started,
          },
        ],
        { session },
      );
      // SRS §6.1 stage 2: the first match run moves an open job to MATCHING.
      if (pc.job.status === 'OPEN')
        await this.jobs.advanceStatus(pc.job._id, 'MATCHING', 'Matching started', user.id, session);
      const run = (created as unknown as { toObject(): MatchRunDoc }).toObject();
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'matching.run',
          entityType: 'MatchRun',
          entityId: run._id.toHexString(),
          after: { jobId, positionId, candidates: candidates.length, excluded: excluded.length },
          context: ctx,
        },
        session,
      );
      return run;
    });
    return doc;
  }

  /* ---------------------------------------------------------------- facts and rules */

  private async gatherFacts(pc: PositionContext, pros: ProfessionalDoc[], workers: WorkerDoc[]) {
    const personIds = [
      ...pros.flatMap((p) => (p.personId ? [p.personId] : [])),
      ...workers.flatMap((w) => (w.personId ? [w.personId] : [])),
    ];
    const [conflicts, proDocs, workerDocs, stats, leave] = await Promise.all([
      this.commitments.overlapping(personIds, pc.schedule),
      this.providers.missingDocs(
        'PROFESSIONAL',
        pros.map((p) => p._id),
        pc.position,
        pc.schedule,
      ),
      this.providers.missingDocs(
        'VENDOR_WORKER',
        workers.map((w) => w._id),
        pc.position,
        pc.schedule,
      ),
      this.personStats(personIds, pc.job.companyId),
      this.providers.onLeave(personIds, pc.schedule),
    ]);
    return { conflicts, proDocs, workerDocs, stats, leave };
  }

  private async personStats(
    personIds: Types.ObjectId[],
    companyId: Types.ObjectId,
  ): Promise<Map<string, PersonStats>> {
    const out = new Map<string, PersonStats>();
    if (personIds.length === 0) return out;
    const rows = await this.assignments
      .aggregate<{ _id: Types.ObjectId; active: number; withCompany: number }>([
        { $match: { personId: { $in: personIds }, status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] } } },
        {
          $group: {
            _id: '$personId',
            active: { $sum: { $cond: [{ $in: ['$status', ['CONFIRMED', 'ACTIVE']] }, 1, 0] } },
            withCompany: { $sum: { $cond: [{ $eq: ['$companyId', companyId] }, 1, 0] } },
          },
        },
      ])
      .exec();
    for (const r of rows) out.set(r._id.toHexString(), { active: r.active, withCompany: r.withCompany });
    return out;
  }

  private professionalReasons(
    p: ProfessionalDoc,
    pc: PositionContext,
    distanceKm: number,
    facts: Awaited<ReturnType<MatchingService['gatherFacts']>>,
  ): MatchExclusionReason[] {
    const reasons: MatchExclusionReason[] = [];
    if (p.radiusKm !== undefined && distanceKm > p.radiusKm) reasons.push('DISTANCE');
    if ((p.experienceYears ?? 0) < pc.position.minExperienceYears) reasons.push('EXPERIENCE');
    if (facts.proDocs.has(p._id.toHexString())) reasons.push('DOCUMENTS');
    if (p.workPreferences && p.workPreferences.availableForWork === false) reasons.push('NOT_AVAILABLE');
    if (this.providers.calendarProblems(p.availability, pc.schedule).length > 0) reasons.push('CALENDAR');
    if (p.personId && facts.leave.has(p.personId.toHexString())) reasons.push('ON_LEAVE');
    if (!p.personId || facts.conflicts.has(p.personId.toHexString())) reasons.push('COMMITMENT');
    if (this.providers.isBlocked(pc.company, 'PROFESSIONAL', p._id)) reasons.push('BLOCKED');
    return reasons;
  }

  private workerReasons(
    w: WorkerDoc,
    pc: PositionContext,
    facts: { conflicts: Map<string, unknown>; workerDocs: Map<string, string[]>; leave: Set<string> },
  ): MatchExclusionReason[] {
    const reasons: MatchExclusionReason[] = [];
    if (w.experienceYears < pc.position.minExperienceYears) reasons.push('EXPERIENCE');
    if (facts.workerDocs.has(w._id.toHexString())) reasons.push('DOCUMENTS');
    if (this.providers.calendarProblems(w.availability, pc.schedule).length > 0) reasons.push('CALENDAR');
    if (w.personId && facts.leave.has(w.personId.toHexString())) reasons.push('ON_LEAVE');
    if (!w.personId || facts.conflicts.has(w.personId.toHexString())) reasons.push('COMMITMENT');
    if (this.providers.isBlocked(pc.company, 'VENDOR_WORKER', w._id)) reasons.push('BLOCKED');
    return reasons;
  }

  private scoreProfessional(
    p: ProfessionalDoc,
    pc: PositionContext,
    distanceKm: number,
    maxRadiusKm: number,
    weights: MatchingWeights,
    stats: Map<string, PersonStats>,
  ): Scored {
    const st = p.personId ? stats.get(p.personId.toHexString()) : undefined;
    const breakdown = breakdownOf({
      proficiency: p.skills.find((s) => s.skillId.equals(pc.position.skillId))?.proficiency,
      distanceKm,
      maxRadiusKm,
      experienceYears: p.experienceYears ?? 0,
      minExperienceYears: pc.position.minExperienceYears,
      ratingAvg: p.performance?.ratingAvg ?? 0,
      ratingCount: p.performance?.ratingCount ?? 0,
      attendanceRate: p.performance?.attendanceRate ?? 0,
      noShowCount: p.performance?.noShowCount ?? 0,
      pastAssignmentsWithCompany: st?.withCompany ?? 0,
      activeAssignments: st?.active ?? 0,
    });
    return {
      kind: 'PROFESSIONAL',
      providerId: p._id,
      name: p.fullName,
      ...(p.personId ? { personId: p.personId } : {}),
      distanceKm,
      score: score(breakdown, weights),
      breakdown,
      experienceYears: p.experienceYears ?? 0,
      ratingAvg: p.performance?.ratingAvg ?? 0,
    };
  }

  private workerInput(w: WorkerDoc, pc: PositionContext, stats: Map<string, PersonStats>) {
    const st = w.personId ? stats.get(w.personId.toHexString()) : undefined;
    return {
      proficiency: w.skills.find((s) => s.skillId.equals(pc.position.skillId))?.proficiency,
      experienceYears: w.experienceYears,
      minExperienceYears: pc.position.minExperienceYears,
      ratingAvg: w.performance?.ratingAvg ?? 0,
      ratingCount: w.performance?.ratingCount ?? 0,
      attendanceRate: w.performance?.attendanceRate ?? 0,
      noShowCount: w.performance?.noShowCount ?? 0,
      pastAssignmentsWithCompany: st?.withCompany ?? 0,
      activeAssignments: st?.active ?? 0,
    };
  }

  /**
   * Eligible workers of one vendor for a position, with availability: used for the vendor's
   * invitation response (FR-INV-06) and for proposal building.
   */
  async eligibleWorkers(
    vendorId: Types.ObjectId,
    pc: PositionContext,
  ): Promise<Array<EligibleWorkerView & { doc: WorkerDoc }>> {
    const workers = await this.providers.skilledWorkers(vendorId, pc.position.skillId);
    const personIds = workers.flatMap((w) => (w.personId ? [w.personId] : []));
    const [conflicts, workerDocs, leave] = await Promise.all([
      this.commitments.overlapping(personIds, pc.schedule),
      this.providers.missingDocs(
        'VENDOR_WORKER',
        workers.map((w) => w._id),
        pc.position,
        pc.schedule,
      ),
      this.providers.onLeave(personIds, pc.schedule),
    ]);
    return workers
      .map((w) => {
        const reasons = this.workerReasons(w, pc, { conflicts, workerDocs, leave });
        return {
          doc: w,
          workerId: w._id.toHexString(),
          name: w.fullName,
          experienceYears: w.experienceYears,
          ...(w.skills.find((s) => s.skillId.equals(pc.position.skillId))
            ? { proficiency: w.skills.find((s) => s.skillId.equals(pc.position.skillId))?.proficiency }
            : {}),
          available: reasons.length === 0,
          ...(reasons.length ? { reason: reasons.map(reasonLabel).join(', ') } : {}),
        };
      })
      .sort((a, b) => Number(b.available) - Number(a.available) || b.experienceYears - a.experienceYears);
  }

  /* ---------------------------------------------------------------- overrides (FR-MAT-05) */

  async override(
    runId: string,
    input: MatchOverrideInput,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<MatchRunDoc> {
    const run = await this.getDoc(runId);
    const idx = run.excluded.findIndex(
      (e) => e.kind === input.kind && e.providerId.toHexString() === input.providerId,
    );
    if (idx < 0)
      throw new DomainError('OVERRIDE_NOT_PERMITTED', 'This provider was not excluded from this match run.');
    const entry = run.excluded[idx] as MatchExclusionDoc;
    const allowed = await this.config.get('matching.overridableRules');
    const blocked = entry.reasons.filter(
      (r) => NEVER_OVERRIDABLE.includes(r) || !(allowed as readonly string[]).includes(r),
    );
    if (blocked.length > 0 || !entry.candidate)
      throw new DomainError(
        'OVERRIDE_NOT_PERMITTED',
        `These rules cannot be overridden: ${blocked.map(reasonLabel).join(', ') || 'unknown'}. Availability and commitment conflicts never can.`,
      );
    const at = new Date();
    const by = new Types.ObjectId(user.id);
    const candidate: MatchCandidateDoc = {
      ...entry.candidate,
      rank: run.candidates.length + 1,
      overridden: { rules: entry.reasons, justification: input.justification, by, at },
    };
    const updated = await this.runs
      .findOneAndUpdate(
        { _id: run._id, version: run.version },
        {
          $push: {
            candidates: candidate,
            overrides: {
              kind: input.kind,
              providerId: entry.providerId,
              rules: entry.reasons,
              justification: input.justification,
              by,
              at,
            },
          },
          $pull: { excluded: { providerId: entry.providerId, kind: input.kind } },
          $inc: { excludedCount: -1, version: 1 },
        },
        { new: true },
      )
      .lean<MatchRunDoc>()
      .exec();
    if (!updated)
      throw new DomainError(
        'CONCURRENT_MODIFICATION',
        'The match run changed at the same time. Reload and retry.',
      );
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'matching.override',
      entityType: 'MatchRun',
      entityId: runId,
      after: { kind: input.kind, providerId: input.providerId, rules: entry.reasons },
      reason: input.justification,
      context: ctx,
    });
    return updated;
  }

  /* ---------------------------------------------------------------- reads */

  async getDoc(id: string | Types.ObjectId): Promise<MatchRunDoc> {
    const doc = Types.ObjectId.isValid(id) ? await this.runs.findById(id).lean<MatchRunDoc>().exec() : null;
    if (!doc) throw new NotFoundError('Match run', String(id));
    return doc;
  }

  async listForJob(jobId: string): Promise<MatchRunSummary[]> {
    if (!Types.ObjectId.isValid(jobId)) throw new NotFoundError('Job', jobId);
    const docs = await this.runs
      .find(
        { jobId: new Types.ObjectId(jobId) },
        { candidates: 1, excludedCount: 1, positionId: 1, runAt: 1 },
      )
      .sort({ runAt: -1 })
      .limit(100)
      .lean<MatchRunDoc[]>()
      .exec();
    return docs.map((d) => ({
      id: d._id.toHexString(),
      positionId: d.positionId.toHexString(),
      runAt: d.runAt.toISOString(),
      candidateCount: d.candidates.length,
      excludedCount: d.excludedCount,
    }));
  }

  async toView(d: MatchRunDoc): Promise<MatchRunView> {
    const [allowed, active] = await Promise.all([
      this.config.get('matching.overridableRules'),
      this.invitations
        .find(
          {
            positionId: d.positionId,
            status: { $in: ['SENT', 'VIEWED', 'RESPONDED_INTERESTED', 'RESPONDED_DECLINED'] },
          },
          { recipient: 1, status: 1 },
        )
        .lean<InvitationDoc[]>()
        .exec(),
    ]);
    const invByProvider = new Map(
      active.map((i) => [
        i.recipient.kind === 'PROFESSIONAL'
          ? i.recipient.professionalId.toHexString()
          : i.recipient.vendorId.toHexString(),
        { id: i._id.toHexString(), status: i.status },
      ]),
    );
    return {
      id: d._id.toHexString(),
      jobId: d.jobId.toHexString(),
      positionId: d.positionId.toHexString(),
      runBy: d.runBy.toHexString(),
      runAt: d.runAt.toISOString(),
      inputs: {
        skillId: d.inputs.skillId.toHexString(),
        siteLocation: d.inputs.siteLocation,
        schedule: d.inputs.schedule,
        minExperienceYears: d.inputs.minExperienceYears,
        requiredCertDocTypeCodes: d.inputs.requiredCertDocTypeCodes,
        maxRadiusKm: d.inputs.maxRadiusKm,
      },
      weights: d.weights,
      candidates: d.candidates.map((c) => ({
        kind: c.kind,
        providerId: c.providerId.toHexString(),
        name: c.name,
        ...(c.personId ? { personId: c.personId.toHexString() } : {}),
        distanceKm: c.distanceKm,
        score: c.score,
        breakdown: c.breakdown,
        rank: c.rank,
        ...(c.experienceYears !== undefined ? { experienceYears: c.experienceYears } : {}),
        ...(c.ratingAvg !== undefined ? { ratingAvg: c.ratingAvg } : {}),
        ...(c.eligibleWorkerCount !== undefined ? { eligibleWorkerCount: c.eligibleWorkerCount } : {}),
        ...(c.topWorkers
          ? {
              topWorkers: c.topWorkers.map((w) => ({
                workerId: w.workerId.toHexString(),
                name: w.name,
                score: w.score,
              })),
            }
          : {}),
        ...(c.overridden
          ? {
              overridden: {
                rule: c.overridden.rules,
                justification: c.overridden.justification,
                by: c.overridden.by.toHexString(),
                at: c.overridden.at.toISOString(),
              },
            }
          : {}),
        ...(invByProvider.has(c.providerId.toHexString())
          ? { invitation: invByProvider.get(c.providerId.toHexString()) }
          : {}),
      })),
      excluded: d.excluded.map((e) => ({
        kind: e.kind,
        providerId: e.providerId.toHexString(),
        name: e.name,
        reasons: e.reasons,
        ...(e.distanceKm !== undefined ? { distanceKm: e.distanceKm } : {}),
        overridable:
          !!e.candidate &&
          e.reasons.every(
            (r) => !NEVER_OVERRIDABLE.includes(r) && (allowed as readonly string[]).includes(r),
          ),
      })),
      excludedCount: d.excludedCount,
      overrides: d.overrides.map((o) => ({
        kind: o.kind,
        providerId: o.providerId.toHexString(),
        rules: o.rules,
        justification: o.justification,
        by: o.by.toHexString(),
        at: o.at.toISOString(),
      })),
      durationMs: d.durationMs,
    };
  }
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function emptyInput(pc: PositionContext) {
  return {
    experienceYears: 0,
    minExperienceYears: pc.position.minExperienceYears,
    ratingAvg: 0,
    ratingCount: 0,
    attendanceRate: 0,
    noShowCount: 0,
    pastAssignmentsWithCompany: 0,
    activeAssignments: 0,
  };
}

const LABELS: Record<MatchExclusionReason, string> = {
  DISTANCE: 'outside travel radius',
  EXPERIENCE: 'below minimum experience',
  DOCUMENTS: 'required documents missing or expiring',
  CALENDAR: 'calendar conflict',
  NOT_AVAILABLE: 'marked as not available for work',
  ON_LEAVE: 'on approved leave',
  COMMITMENT: 'already committed at that time',
  BLOCKED: 'blocked by the company',
  NO_ELIGIBLE_WORKERS: 'no eligible workers',
};

export function reasonLabel(r: MatchExclusionReason): string {
  return LABELS[r];
}
