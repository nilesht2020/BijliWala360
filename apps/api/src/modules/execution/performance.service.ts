import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import type {
  PerformanceInputs,
  PerformanceSubject,
  PerformanceView,
  RatingCreateInput,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { vendorIdsOf } from '../../core/auth/guards';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { AssignmentsService } from '../allocation/assignments.service';
import { ProviderDirectory } from '../allocation/providers.service';
import { ComplaintsService } from './complaints.service';
import { performanceScore } from './domain';
import {
  ATTENDANCE_MODEL,
  PERFORMANCE_MODEL,
  RATING_MODEL,
  type AttendanceDoc,
  type PerformanceDoc,
  type RatingDoc,
} from './schemas';

interface AttendanceAgg {
  due: number;
  attended: number;
  noShows: number;
}

/**
 * Ratings (FR-PERF-01) and the performance score (FR-PERF-02). The score is recomputed nightly
 * (and for the rated person right after a rating) from ratings, attendance reliability, no-shows,
 * valid complaints and approved provider cancellations, with `performance.weights`. The result
 * is written onto professionals and workers (read by matching) and kept as snapshots.
 */
@Injectable()
export class PerformanceService {
  private readonly logger = new Logger(PerformanceService.name);

  constructor(
    @InjectModel(RATING_MODEL) private readonly ratings: Model<RatingDoc>,
    @InjectModel(PERFORMANCE_MODEL) private readonly snapshots: Model<PerformanceDoc>,
    @InjectModel(ATTENDANCE_MODEL) private readonly attendance: Model<AttendanceDoc>,
    private readonly assignments: AssignmentsService,
    private readonly providers: ProviderDirectory,
    private readonly complaints: ComplaintsService,
    private readonly config: BusinessConfigService,
    private readonly audit: AuditService,
  ) {}

  /* ---------------------------------------------------------------- ratings */

  async rate(
    user: AuthUser,
    assignmentId: string,
    input: RatingCreateInput,
    ctx: AuditContext,
  ): Promise<RatingDoc> {
    if (user.userType !== 'COMPANY') throw new NotFoundError('Assignment', assignmentId);
    const a = await this.assignments.findVisible(user, assignmentId);
    if (!a) throw new NotFoundError('Assignment', assignmentId);
    if (a.status !== 'COMPLETED')
      throw new DomainError(
        'ASSIGNMENT_NOT_COMPLETED',
        'You can rate the work once the assignment is completed.',
      );
    let rating: RatingDoc;
    try {
      const [doc] = await this.ratings.create([
        {
          assignmentId: a._id,
          companyId: a.companyId,
          ratedBy: new Types.ObjectId(user.id),
          targetKind: a.assigneeKind,
          ...(a.professionalId ? { professionalId: a.professionalId } : {}),
          ...(a.vendorId ? { vendorId: a.vendorId } : {}),
          ...(a.workerId ? { workerId: a.workerId } : {}),
          stars: input.stars,
          ...(input.comment ? { comment: input.comment } : {}),
        },
      ]);
      rating = (doc as unknown as { toObject(): RatingDoc }).toObject();
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError('RATING_EXISTS', 'This assignment was already rated.');
      throw err;
    }
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'rating.create',
      entityType: 'Assignment',
      entityId: assignmentId,
      after: { stars: input.stars },
      context: ctx,
    });
    await this.recompute({
      professionalIds: a.professionalId ? [a.professionalId] : [],
      workerIds: a.workerId ? [a.workerId] : [],
      vendorIds: a.vendorId ? [a.vendorId] : [],
    });
    return rating;
  }

  async ratedAssignmentIds(assignmentIds: Types.ObjectId[]): Promise<Set<string>> {
    if (assignmentIds.length === 0) return new Set();
    const ids = await this.ratings.distinct('assignmentId', { assignmentId: { $in: assignmentIds } });
    return new Set(ids.map(String));
  }

  /* ---------------------------------------------------------------- recompute */

  async recomputeAll(): Promise<number> {
    const subjects = await this.assignments.assignedSubjects();
    const n = await this.recompute(subjects);
    this.logger.log(`Performance recomputed for ${n} subject(s)`);
    return n;
  }

  async recompute(subjects: {
    professionalIds: Types.ObjectId[];
    workerIds: Types.ObjectId[];
    vendorIds: Types.ObjectId[];
  }): Promise<number> {
    const [weights, weightsVersion, cancellations, noShowAssignments, proComplaints, workerComplaints] =
      await Promise.all([
        this.config.get('performance.weights'),
        this.config.versionOf('performance.weights'),
        this.assignments.providerCancellationsByPerson(),
        this.assignments.noShowAssignmentsByPerson(),
        this.complaints.validCountsAgainst('PROFESSIONAL'),
        this.complaints.validCountsAgainst('VENDOR_WORKER'),
      ]);
    const [pros, workers] = await Promise.all([
      this.providers.professionalsByIds(subjects.professionalIds),
      this.providers.workersByIds(subjects.workerIds),
    ]);
    const personIds = [
      ...[...pros.values()].flatMap((p) => (p.personId ? [p.personId] : [])),
      ...[...workers.values()].flatMap((w) => (w.personId ? [w.personId] : [])),
    ];
    const [attendance, proRatings, workerRatings] = await Promise.all([
      this.attendanceByPerson(personIds),
      this.ratingAgg('professionalId', subjects.professionalIds),
      this.ratingAgg('workerId', subjects.workerIds),
    ]);
    const now = new Date();
    const snapshots: Array<Omit<PerformanceDoc, '_id'>> = [];

    const inputsFor = (
      personId: Types.ObjectId | undefined,
      rating: { avg: number; count: number } | undefined,
      complaints: number,
    ): PerformanceInputs => {
      const key = personId?.toHexString() ?? '';
      const att = attendance.get(key) ?? { due: 0, attended: 0, noShows: 0 };
      return {
        ratingAvg: Math.round((rating?.avg ?? 0) * 100) / 100,
        ratingCount: rating?.count ?? 0,
        attendanceRate: att.due > 0 ? Math.round((att.attended / att.due) * 1000) / 1000 : 0,
        attendedDays: att.attended,
        dueDays: att.due,
        noShows: att.noShows + (noShowAssignments.get(key) ?? 0),
        validComplaints: complaints,
        cancellations: cancellations.get(key) ?? 0,
      };
    };
    const perfOf = (i: PerformanceInputs, score: number) => ({
      score,
      ratingAvg: i.ratingAvg,
      ratingCount: i.ratingCount,
      attendanceRate: i.attendanceRate,
      noShowCount: i.noShows,
    });

    const proOps = [];
    for (const p of pros.values()) {
      const inputs = inputsFor(
        p.personId,
        proRatings.get(p._id.toHexString()),
        proComplaints.get(p._id.toHexString()) ?? 0,
      );
      const score = performanceScore(inputs, weights);
      snapshots.push({
        subjectKind: 'PROFESSIONAL',
        subjectId: p._id,
        computedAt: now,
        weightsVersion,
        inputs,
        score,
      });
      proOps.push({
        updateOne: { filter: { _id: p._id }, update: { $set: { performance: perfOf(inputs, score) } } },
      });
    }
    const workerOps = [];
    const byVendor = new Map<string, Array<{ score: number; rating?: { avg: number; count: number } }>>();
    for (const w of workers.values()) {
      const rating = workerRatings.get(w._id.toHexString());
      const inputs = inputsFor(w.personId, rating, workerComplaints.get(w._id.toHexString()) ?? 0);
      const score = performanceScore(inputs, weights);
      snapshots.push({
        subjectKind: 'VENDOR_WORKER',
        subjectId: w._id,
        computedAt: now,
        weightsVersion,
        inputs,
        score,
      });
      workerOps.push({
        updateOne: { filter: { _id: w._id }, update: { $set: { performance: perfOf(inputs, score) } } },
      });
      const key = w.vendorId.toHexString();
      byVendor.set(key, [...(byVendor.get(key) ?? []), { score, ...(rating ? { rating } : {}) }]);
    }
    // Vendors: the average of their workers' scores, and their workers' ratings combined.
    const vendorOps = [];
    for (const vendorId of subjects.vendorIds) {
      const list = byVendor.get(vendorId.toHexString()) ?? [];
      if (list.length === 0) continue;
      const count = list.reduce((a, x) => a + (x.rating?.count ?? 0), 0);
      const sum = list.reduce((a, x) => a + (x.rating ? x.rating.avg * x.rating.count : 0), 0);
      const score = Math.round((list.reduce((a, x) => a + x.score, 0) / list.length) * 10) / 10;
      const ratingAvg = count ? Math.round((sum / count) * 100) / 100 : 0;
      snapshots.push({
        subjectKind: 'VENDOR',
        subjectId: vendorId,
        computedAt: now,
        weightsVersion,
        inputs: {
          ratingAvg,
          ratingCount: count,
          attendanceRate: 0,
          attendedDays: 0,
          dueDays: 0,
          noShows: 0,
          validComplaints: 0,
          cancellations: 0,
        },
        score,
      });
      vendorOps.push({
        updateOne: {
          filter: { _id: vendorId },
          update: { $set: { performance: { score, ratingAvg, ratingCount: count } } },
        },
      });
    }
    if (proOps.length) await this.providers.professionals.bulkWrite(proOps);
    if (workerOps.length) await this.providers.workers.bulkWrite(workerOps);
    if (vendorOps.length) await this.providers.vendors.bulkWrite(vendorOps);
    if (snapshots.length) await this.snapshots.insertMany(snapshots);
    return snapshots.length;
  }

  private async attendanceByPerson(personIds: Types.ObjectId[]): Promise<Map<string, AttendanceAgg>> {
    if (personIds.length === 0) return new Map();
    const rows = await this.attendance
      .aggregate<{ _id: Types.ObjectId; due: number; attended: number; noShows: number }>([
        { $match: { personId: { $in: personIds } } },
        {
          $group: {
            _id: '$personId',
            due: { $sum: 1 },
            attended: { $sum: { $cond: [{ $ifNull: ['$checkIn', false] }, 1, 0] } },
            noShows: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$noShow', true] }, { $not: [{ $ifNull: ['$checkIn', false] }] }] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ])
      .exec();
    return new Map(
      rows.map((r) => [r._id.toHexString(), { due: r.due, attended: r.attended, noShows: r.noShows }]),
    );
  }

  private async ratingAgg(field: 'professionalId' | 'workerId', ids: Types.ObjectId[]) {
    if (ids.length === 0) return new Map<string, { avg: number; count: number }>();
    const rows = await this.ratings
      .aggregate<{
        _id: Types.ObjectId;
        avg: number;
        count: number;
      }>([
        { $match: { [field]: { $in: ids } } },
        { $group: { _id: `$${field}`, avg: { $avg: '$stars' }, count: { $sum: 1 } } },
      ])
      .exec();
    return new Map(rows.map((r) => [r._id.toHexString(), { avg: r.avg, count: r.count }]));
  }

  /* ---------------------------------------------------------------- reads */

  async view(kind: PerformanceSubject, id: string): Promise<PerformanceView> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Performance', id);
    const docs = await this.snapshots
      .find({ subjectKind: kind, subjectId: new Types.ObjectId(id) })
      .sort({ computedAt: -1 })
      .limit(12)
      .lean<PerformanceDoc[]>()
      .exec();
    const [latest] = docs;
    if (!latest)
      return {
        subjectKind: kind,
        subjectId: id,
        score: 0,
        inputs: {
          ratingAvg: 0,
          ratingCount: 0,
          attendanceRate: 0,
          attendedDays: 0,
          dueDays: 0,
          noShows: 0,
          validComplaints: 0,
          cancellations: 0,
        },
        computedAt: new Date(0).toISOString(),
        history: [],
      };
    return {
      subjectKind: kind,
      subjectId: id,
      score: latest.score,
      inputs: latest.inputs,
      computedAt: latest.computedAt.toISOString(),
      history: docs.map((d) => ({ score: d.score, computedAt: d.computedAt.toISOString() })),
    };
  }

  /** A provider's own card: professionals see theirs, vendor admins their vendor's. */
  async mine(user: AuthUser): Promise<PerformanceView> {
    if (user.userType === 'PROFESSIONAL') {
      const p = await this.providers.professionalOfUser(user.id);
      if (!p) throw new DomainError('PROVIDER_PROFILE_MISSING', 'Create your profile first.');
      return this.view('PROFESSIONAL', p._id.toHexString());
    }
    const [vendorId] = vendorIdsOf(user);
    if (user.userType === 'VENDOR' && vendorId) return this.view('VENDOR', vendorId);
    throw new DomainError('FORBIDDEN', 'Only providers have a performance score.');
  }
}
