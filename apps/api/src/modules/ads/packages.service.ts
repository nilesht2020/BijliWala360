import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import {
  AD_PACKAGE_SORT_FIELDS,
  type AdPackageInput,
  type AdPackageListQuery,
  type AdPackageStatus,
  type AdPackageView,
  type PageMeta,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { containsText, findPage } from '../../core/database/query';
import { SequenceService } from '../../core/database/sequence.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { packageAvailableOn } from './domain/packages';
import {
  AD_CAMPAIGN_MODEL,
  AD_PACKAGE_MODEL,
  type AdCampaignDoc,
  type AdPackageDoc,
  type AdPackageSnapshotDoc,
} from './schemas';

const ENTITY = 'AdPackage';

export function toPackageView(p: AdPackageDoc, campaignCount = 0): AdPackageView {
  return {
    id: p._id.toHexString(),
    code: p.code,
    name: p.name,
    ...(p.description ? { description: p.description } : {}),
    pricingModel: p.pricingModel,
    placementIds: p.placementIds,
    pricePaise: p.pricePaise,
    gstRateBp: p.gstRateBp,
    ...(p.minBudgetPaise != null ? { minBudgetPaise: p.minBudgetPaise } : {}),
    exclusive: p.exclusive ?? false,
    effectiveFrom: p.effectiveFrom,
    ...(p.effectiveTo ? { effectiveTo: p.effectiveTo } : {}),
    status: p.status,
    campaignCount,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    version: p.version,
  };
}

function parseSort(sort: string | undefined): Record<string, 1 | -1> {
  if (!sort) return { createdAt: -1, _id: -1 };
  const desc = sort.startsWith('-');
  const field = desc ? sort.slice(1) : sort;
  if (!(AD_PACKAGE_SORT_FIELDS as readonly string[]).includes(field))
    throw new DomainError('VALIDATION_FAILED', `Cannot sort by ${field}.`, [{ field: 'sort' }]);
  return { [field]: desc ? -1 : 1, _id: -1 };
}

/**
 * Ad packages (subscription plans): the advertising price list, managed by staff with
 * `ad.package.manage`. Packages are never deleted, only switched off, because campaigns refer to
 * them; a campaign keeps its own snapshot of the terms, so editing a price never re-prices it.
 */
@Injectable()
export class AdPackagesService {
  constructor(
    @InjectModel(AD_PACKAGE_MODEL) private readonly packages: Model<AdPackageDoc>,
    @InjectModel(AD_CAMPAIGN_MODEL) private readonly campaigns: Model<AdCampaignDoc>,
    private readonly config: BusinessConfigService,
    private readonly sequences: SequenceService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  async list(q: AdPackageListQuery): Promise<{ items: AdPackageView[]; meta: PageMeta }> {
    const filter: FilterQuery<AdPackageDoc> = {};
    if (q.status) filter.status = q.status;
    if (q.pricingModel) filter.pricingModel = q.pricingModel;
    if (q.placementId) filter.placementIds = q.placementId;
    if (q.search) {
      const text = containsText(q.search);
      filter.$or = [{ name: text }, { code: text }];
    }
    const { docs, meta } = await findPage(this.packages, filter, q, parseSort(q.sort));
    const counts = await this.campaignCounts(docs.map((d) => d._id));
    return { items: docs.map((d) => toPackageView(d, counts.get(d._id.toHexString()))), meta };
  }

  async get(id: string): Promise<AdPackageView> {
    const doc = await this.getDoc(id);
    return toPackageView(doc, (await this.campaignCounts([doc._id])).get(id));
  }

  async create(input: AdPackageInput, user: AuthUser, ctx?: AuditContext): Promise<AdPackageView> {
    const prefix = await this.config.get('ads.packagePrefix');
    const gstRateBp = input.gstRateBp ?? (await this.config.get('tax.defaultGstRateBp'));
    const id = await this.txn.run(async (session) => {
      const code = await this.sequences.formatted('adPackage', prefix, 4, session);
      const [doc] = await this.packages.create(
        [
          {
            code,
            ...this.fieldsFrom(input, gstRateBp),
            status: 'ACTIVE',
            createdBy: new Types.ObjectId(user.id),
            updatedBy: new Types.ObjectId(user.id),
            version: 0,
          },
        ],
        { session },
      );
      const created = doc!.toObject<AdPackageDoc>();
      await this.record(user, 'ad.package.create', created._id, undefined, input, ctx, session);
      return created._id.toHexString();
    });
    return this.get(id);
  }

  async update(
    id: string,
    input: AdPackageInput,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx?: AuditContext,
  ): Promise<AdPackageView> {
    const before = await this.getDoc(id);
    if (expectedVersion !== undefined && expectedVersion !== before.version) throw versionMismatch();
    const gstRateBp = input.gstRateBp ?? before.gstRateBp;
    const res = await this.packages.updateOne(
      { _id: before._id, version: before.version },
      {
        $set: { ...this.fieldsFrom(input, gstRateBp), updatedBy: new Types.ObjectId(user.id) },
        // Optional fields that were cleared on the form.
        $unset: {
          ...(input.description ? {} : { description: 1 }),
          ...(input.minBudgetPaise != null ? {} : { minBudgetPaise: 1 }),
          ...(input.effectiveTo ? {} : { effectiveTo: 1 }),
        },
        $inc: { version: 1 },
      },
    );
    if (res.matchedCount === 0) throw versionMismatch();
    await this.record(user, 'ad.package.update', before._id, this.auditable(before), input, ctx);
    return this.get(id);
  }

  async setStatus(
    id: string,
    status: AdPackageStatus,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx?: AuditContext,
  ): Promise<AdPackageView> {
    const before = await this.getDoc(id);
    if (expectedVersion !== undefined && expectedVersion !== before.version) throw versionMismatch();
    if (before.status === status) return this.get(id);
    const res = await this.packages.updateOne(
      { _id: before._id, version: before.version, status: before.status },
      { $set: { status, updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
    );
    if (res.matchedCount === 0) throw versionMismatch();
    await this.record(
      user,
      status === 'ACTIVE' ? 'ad.package.activate' : 'ad.package.deactivate',
      before._id,
      { status: before.status },
      { status },
      ctx,
    );
    return this.get(id);
  }

  /**
   * The terms to freeze onto a campaign starting on `startDate`. Refuses inactive packages and
   * packages whose validity window does not include the start date.
   */
  async snapshotFor(packageId: string, startDate: string): Promise<AdPackageSnapshotDoc> {
    const doc = Types.ObjectId.isValid(packageId)
      ? await this.packages.findById(packageId).lean<AdPackageDoc>().exec()
      : null;
    if (!doc)
      throw new DomainError('VALIDATION_FAILED', 'That package does not exist.', [{ field: 'packageId' }]);
    if (!packageAvailableOn(doc, startDate))
      throw new DomainError(
        'AD_PACKAGE_NOT_AVAILABLE',
        doc.status !== 'ACTIVE'
          ? `Package ${doc.name} is switched off.`
          : `Package ${doc.name} is not on sale for a campaign starting ${startDate}.`,
        [{ field: 'packageId' }],
      );
    return {
      packageId: doc._id,
      code: doc.code,
      name: doc.name,
      pricingModel: doc.pricingModel,
      placementIds: doc.placementIds,
      pricePaise: doc.pricePaise,
      gstRateBp: doc.gstRateBp,
      ...(doc.minBudgetPaise != null ? { minBudgetPaise: doc.minBudgetPaise } : {}),
      ...(doc.exclusive ? { exclusive: true } : {}),
    };
  }

  private fieldsFrom(input: AdPackageInput, gstRateBp: number): Partial<AdPackageDoc> {
    return {
      name: input.name,
      ...(input.description ? { description: input.description } : {}),
      pricingModel: input.pricingModel,
      placementIds: input.placementIds,
      pricePaise: input.pricePaise,
      gstRateBp,
      ...(input.minBudgetPaise != null ? { minBudgetPaise: input.minBudgetPaise } : {}),
      exclusive: input.exclusive ?? false,
      effectiveFrom: input.effectiveFrom,
      ...(input.effectiveTo ? { effectiveTo: input.effectiveTo } : {}),
    };
  }

  private auditable(p: AdPackageDoc): Record<string, unknown> {
    return {
      name: p.name,
      pricingModel: p.pricingModel,
      placementIds: p.placementIds,
      pricePaise: p.pricePaise,
      gstRateBp: p.gstRateBp,
      minBudgetPaise: p.minBudgetPaise,
      exclusive: p.exclusive ?? false,
      effectiveFrom: p.effectiveFrom,
      effectiveTo: p.effectiveTo,
    };
  }

  private async campaignCounts(ids: Types.ObjectId[]): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    const rows = await this.campaigns
      .aggregate<{
        _id: Types.ObjectId;
        n: number;
      }>([
        { $match: { 'packageSnapshot.packageId': { $in: ids }, deletedAt: null } },
        { $group: { _id: '$packageSnapshot.packageId', n: { $sum: 1 } } },
      ])
      .exec();
    return new Map(rows.map((r) => [r._id.toHexString(), r.n]));
  }

  private async getDoc(id: string): Promise<AdPackageDoc> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Package', id);
    const doc = await this.packages.findById(id).lean<AdPackageDoc>().exec();
    if (!doc) throw new NotFoundError('Package', id);
    return doc;
  }

  private record(
    user: AuthUser,
    action: string,
    entityId: Types.ObjectId,
    before: unknown,
    after: unknown,
    context?: AuditContext,
    session?: ClientSession,
  ): Promise<void> {
    return this.audit.record(
      {
        actor: actorFromUser(user),
        action,
        entityType: ENTITY,
        entityId: entityId.toHexString(),
        before,
        after,
        ...(context ? { context } : {}),
      },
      session,
    );
  }
}

function versionMismatch(): DomainError {
  return new DomainError('VERSION_MISMATCH', 'This package was changed by someone else. Reload and retry.');
}
