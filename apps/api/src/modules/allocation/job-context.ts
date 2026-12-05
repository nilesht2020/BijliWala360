import { Injectable } from '@nestjs/common';
import { Types, type ClientSession } from 'mongoose';
import type { WorkSchedule } from '@bijliwala/contracts';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { CompaniesService, type CompanyDoc, type SiteDoc } from '../companies/companies.module';
import type { PositionDoc } from '../jobs/domain';
import { JobsService, type JobDoc } from '../jobs/jobs.module';
import { ALLOCATABLE_JOB_STATUSES } from './domain/states';

export interface PositionContext {
  job: JobDoc;
  position: PositionDoc;
  company: CompanyDoc;
  site: SiteDoc;
  schedule: WorkSchedule;
}

export function positionSchedule(job: JobDoc, position: PositionDoc): WorkSchedule {
  return {
    startDate: job.schedule.startDate,
    endDate: job.schedule.endDate,
    weekdays: job.schedule.weekdays,
    excludedDates: job.schedule.excludedDates ?? [],
    shift: { startMin: position.shift.startMin, endMin: position.shift.endMin },
  };
}

export function findPosition(job: JobDoc, positionId: string | Types.ObjectId): PositionDoc {
  const id = String(positionId);
  const position = job.positions.find((p) => p._id.toHexString() === id);
  if (!position) throw new NotFoundError('Position', id);
  return position;
}

/** Loads a job and its company and site for allocation work, refusing jobs that are not live. */
@Injectable()
export class JobContextLoader {
  constructor(
    private readonly jobs: JobsService,
    private readonly companies: CompaniesService,
  ) {}

  async load(
    jobId: string | Types.ObjectId,
    session?: ClientSession,
  ): Promise<Omit<PositionContext, 'position' | 'schedule'>> {
    const job = await this.jobs.getDoc(jobId, session);
    const [company, sites] = await Promise.all([
      this.companies.getById(job.companyId, session),
      this.companies.sitesByIds([job.siteId]),
    ]);
    const site = sites.get(job.siteId.toHexString());
    if (!site) throw new NotFoundError('Site', job.siteId.toHexString());
    return { job, company, site };
  }

  async forPosition(
    jobId: string | Types.ObjectId,
    positionId: string | Types.ObjectId,
    opts: { requireAllocatable?: boolean; session?: ClientSession } = {},
  ): Promise<PositionContext> {
    const ctx = await this.load(jobId, opts.session);
    if (opts.requireAllocatable !== false) assertAllocatable(ctx.job);
    const position = findPosition(ctx.job, positionId);
    return { ...ctx, position, schedule: positionSchedule(ctx.job, position) };
  }
}

export function assertAllocatable(job: JobDoc): void {
  if (!(ALLOCATABLE_JOB_STATUSES as readonly string[]).includes(job.status))
    throw new DomainError(
      'JOB_NOT_ALLOCATABLE',
      `Job ${job.jobNo} is ${job.status.toLowerCase().replace(/_/g, ' ')}; allocation work is not possible.`,
    );
}
