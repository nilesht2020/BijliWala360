import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Connection, type Model } from 'mongoose';
import type { WorkSchedule } from '@bijliwala/contracts';
import type { CompanyDoc } from '../companies/companies.module';
import { DocumentsService } from '../documents/documents.service';
import type { PositionDoc } from '../jobs/domain';
import { PROFESSIONAL_MODEL, type ProfessionalDoc } from '../professionals/professionals.module';
import { RolesService } from '../users/roles.service';
import { VENDOR_MODEL, WORKER_MODEL, type VendorDoc, type WorkerDoc } from '../vendors/vendors.module';
import { calendarConflicts, workingDates } from './domain/schedule';

/**
 * Read access to providers for the allocation core: who they are, and whether they may still be
 * allocated to a position (FR-MAT-02, FR-ALC-04 (a)). Providers' own modules stay the writers.
 */
@Injectable()
export class ProviderDirectory {
  constructor(
    @InjectModel(PROFESSIONAL_MODEL) readonly professionals: Model<ProfessionalDoc>,
    @InjectModel(VENDOR_MODEL) readonly vendors: Model<VendorDoc>,
    @InjectModel(WORKER_MODEL) readonly workers: Model<WorkerDoc>,
    private readonly documents: DocumentsService,
    private readonly roles: RolesService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  /**
   * Persons with approved leave on any working date of the schedule (Phase 6 leave blocks matching
   * and allocation). `leave_requests` belongs to the Execution module, which depends on this one,
   * so the collection is read directly instead of importing the module.
   */
  async onLeave(
    personIds: Types.ObjectId[],
    schedule: WorkSchedule,
    session?: ClientSession,
  ): Promise<Set<string>> {
    const out = new Set<string>();
    if (personIds.length === 0) return out;
    const leaves = await this.connection
      .collection<{ personId: Types.ObjectId; from: string; to: string }>('leave_requests')
      .find(
        {
          personId: { $in: personIds },
          status: 'APPROVED',
          from: { $lte: schedule.endDate },
          to: { $gte: schedule.startDate },
        },
        { projection: { personId: 1, from: 1, to: 1 }, ...(session ? { session } : {}) },
      )
      .toArray();
    if (leaves.length === 0) return out;
    const dates = workingDates(schedule);
    for (const l of leaves)
      if (dates.some((d) => d >= l.from && d <= l.to)) out.add(l.personId.toHexString());
    return out;
  }

  async professionalsByIds(
    ids: Types.ObjectId[],
    session?: ClientSession,
  ): Promise<Map<string, ProfessionalDoc>> {
    if (ids.length === 0) return new Map();
    const docs = await this.professionals
      .find({ _id: { $in: ids } }, undefined, { session })
      .lean<ProfessionalDoc[]>()
      .exec();
    return new Map(docs.map((d) => [d._id.toHexString(), d]));
  }

  async vendorsByIds(ids: Types.ObjectId[], session?: ClientSession): Promise<Map<string, VendorDoc>> {
    if (ids.length === 0) return new Map();
    const docs = await this.vendors
      .find({ _id: { $in: ids } }, undefined, { session })
      .lean<VendorDoc[]>()
      .exec();
    return new Map(docs.map((d) => [d._id.toHexString(), d]));
  }

  async workersByIds(ids: Types.ObjectId[], session?: ClientSession): Promise<Map<string, WorkerDoc>> {
    if (ids.length === 0) return new Map();
    const docs = await this.workers
      .find({ _id: { $in: ids } }, undefined, { session })
      .lean<WorkerDoc[]>()
      .exec();
    return new Map(docs.map((d) => [d._id.toHexString(), d]));
  }

  async professionalOfUser(userId: string): Promise<ProfessionalDoc | null> {
    return this.professionals
      .findOne({ userId: new Types.ObjectId(userId) })
      .lean<ProfessionalDoc>()
      .exec();
  }

  async vendorAdminUserIds(vendorId: Types.ObjectId): Promise<Types.ObjectId[]> {
    const ids = await this.roles.userIdsInScope('VENDOR_ADMIN', { vendorId: vendorId.toHexString() });
    return ids.map((i) => new Types.ObjectId(i));
  }

  /** Active workers of a vendor holding the verified skill (matching and invitation responses). */
  async skilledWorkers(vendorId: Types.ObjectId, skillId: Types.ObjectId): Promise<WorkerDoc[]> {
    return this.workers
      .find({
        vendorId,
        status: 'ACTIVE',
        'eligibility.isMatchable': true,
        'eligibility.verifiedSkillIds': skillId,
      })
      .lean<WorkerDoc[]>()
      .exec();
  }

  /** Required certificate types not covered through the end of the schedule, per owner. */
  missingDocs(
    ownerType: 'PROFESSIONAL' | 'VENDOR_WORKER',
    ids: Types.ObjectId[],
    position: PositionDoc,
    schedule: WorkSchedule,
  ): Promise<Map<string, string[]>> {
    return this.documents.missingValidTypesByOwner(
      ownerType,
      ids,
      position.requiredCertDocTypeCodes,
      schedule.endDate,
    );
  }

  isBlocked(
    company: CompanyDoc,
    type: 'PROFESSIONAL' | 'VENDOR' | 'VENDOR_WORKER',
    id: Types.ObjectId,
  ): boolean {
    return company.blockedProviders.some((b) => b.type === type && b.id.equals(id));
  }

  /** FR-ALC-04 (a) for a professional: status, verified skill, documents, company block. */
  professionalProblems(
    p: ProfessionalDoc | undefined,
    position: PositionDoc,
    company: CompanyDoc,
    missingDocs: string[] | undefined,
  ): string[] {
    if (!p) return ['The professional no longer exists.'];
    const problems: string[] = [];
    if (p.status !== 'APPROVED' || !p.eligibility.isMatchable)
      problems.push(
        `The professional is ${p.status.toLowerCase().replace(/_/g, ' ')} and cannot be allocated.`,
      );
    if (!p.eligibility.verifiedSkillIds.some((s) => s.equals(position.skillId)))
      problems.push('The professional does not hold the verified skill for this position.');
    if (!p.personId) problems.push('The professional has no verified identity yet.');
    if (missingDocs?.length) problems.push(`Valid documents missing: ${missingDocs.join(', ')}.`);
    if (this.isBlocked(company, 'PROFESSIONAL', p._id))
      problems.push('The company has blocked this professional.');
    return problems;
  }

  /** FR-ALC-04 (a) for a vendor worker. */
  workerProblems(
    w: WorkerDoc | undefined,
    vendor: VendorDoc | undefined,
    position: PositionDoc,
    company: CompanyDoc,
    missingDocs: string[] | undefined,
  ): string[] {
    if (!w || !vendor) return ['The worker no longer exists.'];
    const problems: string[] = [];
    if (vendor.status !== 'APPROVED')
      problems.push(
        `The vendor is ${vendor.status.toLowerCase().replace(/_/g, ' ')} and cannot be allocated.`,
      );
    if (w.status !== 'ACTIVE' || !w.eligibility.isMatchable)
      problems.push(`The worker is ${w.status.toLowerCase().replace(/_/g, ' ')} and cannot be allocated.`);
    if (!w.eligibility.verifiedSkillIds.some((s) => s.equals(position.skillId)))
      problems.push('The worker does not hold the verified skill for this position.');
    if (!w.personId) problems.push('The worker has no verified identity.');
    if (missingDocs?.length) problems.push(`Valid documents missing: ${missingDocs.join(', ')}.`);
    if (this.isBlocked(company, 'VENDOR', vendor._id)) problems.push('The company has blocked this vendor.');
    if (this.isBlocked(company, 'VENDOR_WORKER', w._id))
      problems.push('The company has blocked this worker.');
    return problems;
  }

  calendarProblems(
    availability: ProfessionalDoc['availability'] | undefined,
    schedule: WorkSchedule,
  ): string[] {
    return calendarConflicts(availability, schedule);
  }
}
