import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import type { WorkSchedule } from '@bijliwala/contracts';
import { DomainError } from '../../core/errors/domain-error';
import { JobsService } from '../jobs/jobs.module';
import { PersonsService } from '../persons/persons.module';
import { overlaps } from './domain/schedule';
import { COMMITMENT_MODEL, type CommitmentDoc } from './schemas';

export interface HoldInput {
  personId: Types.ObjectId;
  jobId: Types.ObjectId;
  positionId: Types.ObjectId;
  proposalId: Types.ObjectId;
  schedule: WorkSchedule;
}

export function scheduleOf(
  c: Pick<CommitmentDoc, 'startDate' | 'endDate' | 'weekdays' | 'excludedDates' | 'shift'>,
): WorkSchedule {
  return {
    startDate: c.startDate,
    endDate: c.endDate,
    weekdays: c.weekdays,
    excludedDates: c.excludedDates ?? [],
    shift: c.shift,
  };
}

/**
 * Person double-booking guard (ARCHITECTURE §6.3 guard 3, BR-ALC-04). Every hold and confirmation
 * first writes the person's `scheduleVersion`, then checks overlaps against the person's live
 * commitments, all inside the caller's transaction.
 */
@Injectable()
export class CommitmentsService {
  constructor(
    @InjectModel(COMMITMENT_MODEL) private readonly commitments: Model<CommitmentDoc>,
    private readonly persons: PersonsService,
    private readonly jobs: JobsService,
  ) {}

  /** Live (HELD or CONFIRMED) commitments of these persons that overlap the schedule. */
  async overlapping(
    personIds: Types.ObjectId[],
    schedule: WorkSchedule,
    opts: { excludeProposalId?: Types.ObjectId; excludeIds?: Types.ObjectId[]; session?: ClientSession } = {},
  ): Promise<Map<string, CommitmentDoc[]>> {
    const result = new Map<string, CommitmentDoc[]>();
    if (personIds.length === 0) return result;
    // One day of slack each side catches shifts that cross midnight.
    const filter: FilterQuery<CommitmentDoc> = {
      personId: { $in: personIds },
      status: { $in: ['HELD', 'CONFIRMED'] },
      startDate: { $lte: shiftDate(schedule.endDate, 1) },
      endDate: { $gte: shiftDate(schedule.startDate, -1) },
    };
    if (opts.excludeProposalId) filter.proposalId = { $ne: opts.excludeProposalId };
    if (opts.excludeIds?.length) filter._id = { $nin: opts.excludeIds };
    const docs = await this.commitments
      .find(filter, undefined, { session: opts.session })
      .lean<CommitmentDoc[]>()
      .exec();
    for (const c of docs) {
      if (!overlaps(scheduleOf(c), schedule)) continue;
      const key = c.personId.toHexString();
      result.set(key, [...(result.get(key) ?? []), c]);
    }
    return result;
  }

  /** Human-readable descriptions of conflicting commitments, per person. */
  async describe(conflicts: Map<string, CommitmentDoc[]>): Promise<Map<string, string[]>> {
    const jobIds = [...new Set([...conflicts.values()].flat().map((c) => c.jobId.toHexString()))].map(
      (id) => new Types.ObjectId(id),
    );
    const numbers = await this.jobs.numbersByIds(jobIds);
    const out = new Map<string, string[]>();
    for (const [personId, list] of conflicts)
      out.set(
        personId,
        list.map(
          (c) =>
            `${c.status === 'HELD' ? 'held by a pending proposal on' : 'assigned to'} job ${numbers.get(c.jobId.toHexString()) ?? c.jobId.toHexString()} (${c.startDate} to ${c.endDate})`,
        ),
      );
    return out;
  }

  /**
   * Holds the persons' time for a submitted proposal. Locks every person first, then re-checks
   * overlaps (the lock serialises concurrent holds of the same person), then inserts HELD rows.
   */
  async hold(inputs: HoldInput[], session: ClientSession): Promise<Types.ObjectId[]> {
    if (inputs.length === 0) return [];
    await this.persons.lockSchedules(
      [...new Set(inputs.map((i) => i.personId.toHexString()))].map((id) => new Types.ObjectId(id)),
      session,
    );
    const conflicts: Array<{ personId: string; with: string[] }> = [];
    for (const input of inputs) {
      const found = await this.overlapping([input.personId], input.schedule, { session });
      const list = found.get(input.personId.toHexString());
      if (list?.length)
        conflicts.push({
          personId: input.personId.toHexString(),
          with: (await this.describe(found)).get(input.personId.toHexString()) ?? [],
        });
    }
    if (conflicts.length > 0)
      throw new DomainError(
        'COMMITMENT_CONFLICT',
        'Someone on this proposal is already committed at the same time.',
        conflicts.map((c) => ({ personId: c.personId, conflictWith: c.with.join('; ') })),
      );
    const docs = await this.commitments.insertMany(
      inputs.map((i) => ({
        personId: i.personId,
        jobId: i.jobId,
        positionId: i.positionId,
        proposalId: i.proposalId,
        status: 'HELD',
        startDate: i.schedule.startDate,
        endDate: i.schedule.endDate,
        weekdays: i.schedule.weekdays,
        excludedDates: i.schedule.excludedDates,
        shift: i.schedule.shift,
      })),
      { session, ordered: true },
    );
    return docs.map((d) => d._id as Types.ObjectId);
  }

  /** HELD → CONFIRMED with the assignment it backs; fails if the hold was released meanwhile. */
  async confirm(
    commitmentId: Types.ObjectId,
    assignmentId: Types.ObjectId,
    session: ClientSession,
  ): Promise<void> {
    const res = await this.commitments.updateOne(
      { _id: commitmentId, status: 'HELD' },
      { $set: { status: 'CONFIRMED', assignmentId } },
      { session },
    );
    if (res.matchedCount === 0)
      throw new DomainError(
        'COMMITMENT_CONFLICT',
        'A hold on this proposal was released before approval. Reload the proposal.',
        [{ commitmentId: commitmentId.toHexString() }],
      );
  }

  async releaseForProposal(
    proposalId: Types.ObjectId,
    reason: string,
    session: ClientSession,
  ): Promise<void> {
    await this.commitments.updateMany(
      { proposalId, status: 'HELD' },
      { $set: { status: 'RELEASED', releasedAt: new Date(), releaseReason: reason } },
      { session },
    );
  }

  /** FR-ASG-06: cancelled, replaced or completed-early assignments free the person's time. */
  async releaseById(commitmentId: Types.ObjectId, reason: string, session: ClientSession): Promise<void> {
    await this.commitments.updateOne(
      { _id: commitmentId, status: { $in: ['HELD', 'CONFIRMED'] } },
      { $set: { status: 'RELEASED', releasedAt: new Date(), releaseReason: reason } },
      { session },
    );
  }

  /** Locks then checks a single person: used when confirming at approval (§6.3 step 4). */
  async lock(personIds: Types.ObjectId[], session: ClientSession): Promise<void> {
    await this.persons.lockSchedules(personIds, session);
  }
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
