import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import {
  AD_CAMPAIGN_SORT_FIELDS,
  adPackageEstimate,
  type AdPackageSnapshot,
  type AdCampaignAction,
  type AdCampaignInput,
  type AdCampaignListQuery,
  type AdCampaignView,
  type PageMeta,
} from '@bijliwala/contracts';
import {
  actorFromUser,
  AuditService,
  type AuditActor,
  type AuditContext,
} from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { containsText, findPage, todayIn } from '../../core/database/query';
import { SequenceService } from '../../core/database/sequence.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { assertCampaignDeletable, assertCampaignOpen, campaignTransition } from './domain/campaign-state';
import { packageMismatchError, placementsOutsidePackage } from './domain/packages';
import { AdPackagesService } from './packages.service';
import { AdServingCache } from './serving-cache';
import {
  AD_CAMPAIGN_MODEL,
  AD_MODEL,
  type AdCampaignDoc,
  type AdDoc,
  type AdPackageSnapshotDoc,
} from './schemas';

const ENTITY = 'AdCampaign';
type Counts = AdCampaignView['adCounts'];

export function toSnapshotView(p: AdPackageSnapshotDoc): AdPackageSnapshot {
  return {
    packageId: p.packageId.toHexString(),
    code: p.code,
    name: p.name,
    pricingModel: p.pricingModel,
    placementIds: p.placementIds,
    pricePaise: p.pricePaise,
    gstRateBp: p.gstRateBp,
    ...(p.minBudgetPaise != null ? { minBudgetPaise: p.minBudgetPaise } : {}),
    ...(p.exclusive ? { exclusive: true } : {}),
  };
}

/** Campaigns bought by an advertiser are run by the marketplace (status, dates and package). */
function assertNotMarketplace(c: AdCampaignDoc): void {
  if (c.advertiserId)
    throw new DomainError(
      'AD_NOT_EDITABLE',
      'This campaign was bought by an advertiser. Manage it under Advertising → Advertiser campaigns.',
    );
}

export function toCampaignView(c: AdCampaignDoc, adCounts: Counts = { total: 0, active: 0 }): AdCampaignView {
  const pkg = c.packageSnapshot ?? null;
  return {
    id: c._id.toHexString(),
    campaignNo: c.campaignNo,
    campaignName: c.campaignName,
    ...(c.description ? { description: c.description } : {}),
    startDate: c.startDate,
    endDate: c.endDate,
    status: c.status,
    adCounts,
    package: pkg ? toSnapshotView(pkg) : null,
    estimate: pkg ? adPackageEstimate(pkg, c.startDate, c.endDate) : null,
    createdBy: c.createdBy.toHexString(),
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    version: c.version,
  };
}

function parseSort(sort: string | undefined): Record<string, 1 | -1> {
  if (!sort) return { createdAt: -1, _id: -1 };
  const desc = sort.startsWith('-');
  const field = desc ? sort.slice(1) : sort;
  if (!(AD_CAMPAIGN_SORT_FIELDS as readonly string[]).includes(field))
    throw new DomainError('VALIDATION_FAILED', `Cannot sort by ${field}.`, [{ field: 'sort' }]);
  return { [field]: desc ? -1 : 1, _id: -1 };
}

/**
 * Campaigns: an optional, lightweight grouping of ads with their own dates and on/off switch.
 * No advertiser accounts or billing (that is the Phase 8b marketplace).
 */
@Injectable()
export class AdCampaignsService {
  private readonly logger = new Logger(AdCampaignsService.name);

  constructor(
    @InjectModel(AD_CAMPAIGN_MODEL) private readonly campaigns: Model<AdCampaignDoc>,
    @InjectModel(AD_MODEL) private readonly ads: Model<AdDoc>,
    private readonly config: BusinessConfigService,
    private readonly sequences: SequenceService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
    private readonly servingCache: AdServingCache,
    private readonly packages: AdPackagesService,
  ) {}

  async list(q: AdCampaignListQuery): Promise<{ items: AdCampaignView[]; meta: PageMeta }> {
    const filter: FilterQuery<AdCampaignDoc> = { deletedAt: null };
    if (q.status) filter.status = q.status;
    if (q.search) {
      const text = containsText(q.search);
      filter.$or = [{ campaignName: text }, { campaignNo: text }];
    }
    const { docs, meta } = await findPage(this.campaigns, filter, q, parseSort(q.sort));
    const counts = await this.adCounts(docs.map((d) => d._id));
    return { items: docs.map((d) => toCampaignView(d, counts.get(d._id.toHexString()))), meta };
  }

  async get(id: string): Promise<AdCampaignView> {
    const doc = await this.getDoc(id);
    return toCampaignView(doc, (await this.adCounts([doc._id])).get(id));
  }

  async create(input: AdCampaignInput, user: AuthUser, ctx?: AuditContext): Promise<AdCampaignView> {
    const prefix = await this.config.get('ads.campaignPrefix');
    const packageSnapshot = input.packageId
      ? await this.packages.snapshotFor(input.packageId, input.startDate)
      : null;
    const id = await this.txn.run(async (session) => {
      const campaignNo = await this.sequences.formatted('adCampaign', prefix, 5, session);
      const [doc] = await this.campaigns.create(
        [
          {
            campaignNo,
            campaignName: input.campaignName,
            description: input.description,
            startDate: input.startDate,
            endDate: input.endDate,
            status: 'DRAFT',
            advertiserId: null,
            packageSnapshot,
            createdBy: new Types.ObjectId(user.id),
            updatedBy: new Types.ObjectId(user.id),
            deletedAt: null,
            version: 0,
          },
        ],
        { session },
      );
      const created = doc!.toObject<AdCampaignDoc>();
      await this.record(
        actorFromUser(user),
        'ad.campaign.create',
        created._id,
        undefined,
        input,
        ctx,
        session,
      );
      return created._id.toHexString();
    });
    return this.get(id);
  }

  async update(
    id: string,
    input: AdCampaignInput,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx?: AuditContext,
  ): Promise<AdCampaignView> {
    const before = await this.getDoc(id);
    assertNotMarketplace(before);
    if (before.status === 'ENDED')
      throw new DomainError('AD_NOT_EDITABLE', 'An ended campaign cannot be changed.');
    if (expectedVersion !== undefined && expectedVersion !== before.version) throw versionMismatch();
    const packageSnapshot = await this.packageAfterEdit(before, input);
    const res = await this.campaigns.updateOne(
      { _id: before._id, version: before.version, deletedAt: null },
      {
        $set: {
          campaignName: input.campaignName,
          description: input.description,
          startDate: input.startDate,
          endDate: input.endDate,
          packageSnapshot,
          updatedBy: new Types.ObjectId(user.id),
        },
        $inc: { version: 1 },
      },
    );
    if (res.matchedCount === 0) throw versionMismatch();
    await this.record(
      actorFromUser(user),
      'ad.campaign.update',
      before._id,
      {
        campaignName: before.campaignName,
        startDate: before.startDate,
        endDate: before.endDate,
        packageCode: before.packageSnapshot?.code ?? null,
      },
      { ...input, packageCode: packageSnapshot?.code ?? null },
      ctx,
    );
    await this.servingCache.invalidate();
    return this.get(id);
  }

  /** Deletes a draft campaign; its ads stay and simply no longer belong to a campaign. */
  async remove(id: string, user: AuthUser, ctx?: AuditContext): Promise<void> {
    const before = await this.getDoc(id);
    assertNotMarketplace(before);
    assertCampaignDeletable(before.status);
    await this.txn.run(async (session) => {
      const res = await this.campaigns.updateOne(
        { _id: before._id, version: before.version, status: 'DRAFT', deletedAt: null },
        { $set: { deletedAt: new Date(), updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
        { session },
      );
      if (res.matchedCount === 0) throw versionMismatch();
      const detached = await this.ads.updateMany(
        { campaignId: before._id },
        { $set: { campaignId: null }, $inc: { version: 1 } },
        { session },
      );
      await this.record(
        actorFromUser(user),
        'ad.campaign.delete',
        before._id,
        { campaignName: before.campaignName },
        { detachedAds: detached.modifiedCount },
        ctx,
        session,
      );
    });
    await this.servingCache.invalidate();
  }

  async changeStatus(
    id: string,
    action: AdCampaignAction,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx?: AuditContext,
  ): Promise<AdCampaignView> {
    const before = await this.getDoc(id);
    assertNotMarketplace(before);
    if (expectedVersion !== undefined && expectedVersion !== before.version) throw versionMismatch();
    const next = campaignTransition(before.status, action, { endDate: before.endDate, today: todayIn() });
    const res = await this.campaigns.updateOne(
      { _id: before._id, version: before.version, status: before.status },
      { $set: { status: next, updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
    );
    if (res.matchedCount === 0)
      throw new DomainError('STATE_CONFLICT', 'This campaign was changed by someone else. Reload and retry.');
    await this.record(
      actorFromUser(user),
      `ad.campaign.${action}`,
      before._id,
      { status: before.status },
      { status: next },
      ctx,
    );
    await this.servingCache.invalidate();
    return this.get(id);
  }

  /** Puts ads into this campaign (moving them out of any other). Returns the number changed. */
  async assignAds(id: string, adIds: string[], user: AuthUser, ctx?: AuditContext): Promise<AdCampaignView> {
    const campaign = await this.getDoc(id);
    assertCampaignOpen(campaign.status);
    const ids = [...new Set(adIds)].map((a) => new Types.ObjectId(a));
    const found = await this.ads
      .find({ _id: { $in: ids }, deletedAt: null }, { placementIds: 1 })
      .lean<Pick<AdDoc, '_id' | 'placementIds'>[]>()
      .exec();
    if (found.length !== ids.length)
      throw new DomainError('VALIDATION_FAILED', 'Some of these ads do not exist.', [{ field: 'adIds' }]);
    const outside = placementsOutsidePackage(
      campaign.packageSnapshot,
      found.flatMap((a) => a.placementIds),
    );
    if (outside.length) throw packageMismatchError(campaign.packageSnapshot!.name, outside);
    await this.txn.run(async (session) => {
      await this.ads.updateMany(
        { _id: { $in: ids }, deletedAt: null, campaignId: { $ne: campaign._id } },
        { $set: { campaignId: campaign._id, updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
        { session },
      );
      await this.record(
        actorFromUser(user),
        'ad.campaign.assign',
        campaign._id,
        undefined,
        { adIds },
        ctx,
        session,
      );
    });
    await this.servingCache.invalidate();
    return this.get(id);
  }

  async unassignAds(
    id: string,
    adIds: string[],
    user: AuthUser,
    ctx?: AuditContext,
  ): Promise<AdCampaignView> {
    const campaign = await this.getDoc(id);
    const ids = [...new Set(adIds)].map((a) => new Types.ObjectId(a));
    await this.txn.run(async (session) => {
      await this.ads.updateMany(
        { _id: { $in: ids }, campaignId: campaign._id },
        { $set: { campaignId: null, updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
        { session },
      );
      await this.record(
        actorFromUser(user),
        'ad.campaign.unassign',
        campaign._id,
        undefined,
        { adIds },
        ctx,
        session,
      );
    });
    await this.servingCache.invalidate();
    return this.get(id);
  }

  /** Scheduled job: campaigns past their end date are ENDED. */
  async endDue(today = todayIn()): Promise<number> {
    const due = await this.campaigns
      .find({ status: { $in: ['ACTIVE', 'PAUSED'] }, endDate: { $lt: today }, deletedAt: null })
      .lean<AdCampaignDoc[]>()
      .exec();
    let ended = 0;
    for (const c of due) {
      const res = await this.campaigns.updateOne(
        { _id: c._id, version: c.version, status: c.status },
        { $set: { status: 'ENDED' }, $inc: { version: 1 } },
      );
      if (res.modifiedCount === 1) {
        ended += 1;
        await this.record(
          { system: 'worker:ads-expiry' },
          'ad.campaign.end',
          c._id,
          { status: c.status },
          { status: 'ENDED' },
        );
      }
    }
    if (ended > 0) {
      this.logger.log(`Ended ${ended} campaign(s)`);
      await this.servingCache.invalidate();
    }
    return ended;
  }

  /**
   * Package terms after an edit. `packageId` left out or unchanged keeps the frozen snapshot (a
   * price change on the package never re-prices a campaign); null removes it; a different package
   * is checked for sale on the start date and must cover every placement the campaign's ads use.
   */
  private async packageAfterEdit(
    before: AdCampaignDoc,
    input: AdCampaignInput,
  ): Promise<AdPackageSnapshotDoc | null> {
    const current = before.packageSnapshot ?? null;
    if (input.packageId === undefined) return current;
    if (input.packageId === null) return null;
    if (current && current.packageId.toHexString() === input.packageId) return current;
    const next = await this.packages.snapshotFor(input.packageId, input.startDate);
    const used = await this.ads.distinct('placementIds', { campaignId: before._id, deletedAt: null });
    const outside = placementsOutsidePackage(next, used as string[]);
    if (outside.length) throw packageMismatchError(next.name, outside);
    return next;
  }

  private async adCounts(ids: Types.ObjectId[]): Promise<Map<string, Counts>> {
    if (ids.length === 0) return new Map();
    const rows = await this.ads
      .aggregate<{ _id: Types.ObjectId; total: number; active: number }>([
        { $match: { campaignId: { $in: ids }, deletedAt: null } },
        {
          $group: {
            _id: '$campaignId',
            total: { $sum: 1 },
            active: { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
          },
        },
      ])
      .exec();
    return new Map(rows.map((r) => [r._id.toHexString(), { total: r.total, active: r.active }]));
  }

  private async getDoc(id: string): Promise<AdCampaignDoc> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Campaign', id);
    const doc = await this.campaigns.findOne({ _id: id, deletedAt: null }).lean<AdCampaignDoc>().exec();
    if (!doc) throw new NotFoundError('Campaign', id);
    return doc;
  }

  private record(
    actor: AuditActor,
    action: string,
    entityId: Types.ObjectId,
    before: unknown,
    after: unknown,
    context?: AuditContext,
    session?: ClientSession,
  ): Promise<void> {
    return this.audit.record(
      {
        actor,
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
  return new DomainError('VERSION_MISMATCH', 'This campaign was changed by someone else. Reload and retry.');
}
