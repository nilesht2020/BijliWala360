import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import {
  AD_SORT_FIELDS,
  AD_STATUS_ACTION_PERMISSIONS,
  adCreativeUrl,
  type AdBulkStatusInput,
  type AdBulkStatusResult,
  type AdListQuery,
  type AdPlacementFit,
  type AdPreviewView,
  type AdStatusAction,
  type AdStatusChangeInput,
  type AdvertisementInput,
  type AdvertisementView,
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
import { containsText, findPage } from '../../core/database/query';
import { SequenceService } from '../../core/database/sequence.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, ForbiddenError, NotFoundError } from '../../core/errors/domain-error';
import { AdAssetsService } from './assets.service';
import { packageMismatchError, placementsOutsidePackage } from './domain/packages';
import { assertDeletable, EXPIRABLE_STATUSES, stateAfterEdit, transition } from './domain/ad-state';
import {
  AD_CAMPAIGN_MODEL,
  AD_MODEL,
  AD_PLACEMENT_MODEL,
  type AdCampaignDoc,
  type AdCreativeDoc,
  type AdDoc,
  type AdPlacementDoc,
} from './schemas';
import { AdServingCache } from './serving-cache';

const ENTITY = 'Advertisement';
/** Image vs slot aspect-ratio difference above which the preview warns about scaling. */
const ASPECT_TOLERANCE = 0.25;

export function toAdView(a: AdDoc): AdvertisementView {
  const s = a.schedule;
  return {
    id: a._id.toHexString(),
    adNo: a.adNo,
    title: a.title,
    ...(a.description ? { description: a.description } : {}),
    ...(a.advertiserName ? { advertiserName: a.advertiserName } : {}),
    adType: a.adType,
    creative: {
      assetId: a.creative.assetId.toHexString(),
      imageUrl: adCreativeUrl(a.creative.assetId.toHexString()),
      altText: a.creative.altText,
      width: a.creative.width,
      height: a.creative.height,
      fileSize: a.creative.fileSize,
      mimeType: a.creative.mimeType,
    },
    ...(a.native?.headline ? { native: a.native } : {}),
    destinationUrl: a.destinationUrl,
    ...(a.callToAction ? { callToAction: a.callToAction } : {}),
    placementIds: a.placementIds,
    campaignId: a.campaignId ? a.campaignId.toHexString() : null,
    targeting: a.targeting ?? null,
    schedule: {
      startAt: s.startAt.toISOString(),
      endAt: s.endAt ? s.endAt.toISOString() : null,
      ...(s.daysOfWeek?.length ? { daysOfWeek: s.daysOfWeek } : {}),
      ...(s.dailyStartMin !== undefined && s.dailyStartMin !== null
        ? { dailyStartMin: s.dailyStartMin }
        : {}),
      ...(s.dailyEndMin !== undefined && s.dailyEndMin !== null ? { dailyEndMin: s.dailyEndMin } : {}),
    },
    priority: a.priority,
    rotationWeight: a.rotationWeight,
    status: a.status,
    approvalStatus: a.approvalStatus,
    ...(a.approvedBy ? { approvedBy: a.approvedBy.toHexString() } : {}),
    ...(a.approvedAt ? { approvedAt: a.approvedAt.toISOString() } : {}),
    ...(a.rejectionReason ? { rejectionReason: a.rejectionReason } : {}),
    createdBy: a.createdBy.toHexString(),
    ...(a.updatedBy ? { updatedBy: a.updatedBy.toHexString() } : {}),
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
    version: a.version,
  };
}

/** Compact, audit-friendly summary (no timestamps or derived fields). */
function auditSnapshot(
  a: Pick<AdDoc, 'title' | 'adType' | 'destinationUrl' | 'placementIds' | 'status'> & {
    creative: { assetId: Types.ObjectId };
  },
): Record<string, unknown> {
  return {
    title: a.title,
    adType: a.adType,
    destinationUrl: a.destinationUrl,
    placementIds: a.placementIds,
    assetId: a.creative.assetId.toHexString(),
    status: a.status,
  };
}

/** Did the edit change what visitors see or where they go? Such changes need re-approval. */
function isMaterialChange(before: AdDoc, input: AdvertisementInput): boolean {
  return (
    before.adType !== input.adType ||
    before.creative.assetId.toHexString() !== input.creative.assetId ||
    before.creative.altText !== input.creative.altText ||
    before.destinationUrl !== input.destinationUrl ||
    (before.callToAction ?? '') !== (input.callToAction ?? '') ||
    JSON.stringify(before.native?.headline ? before.native : null) !==
      JSON.stringify(input.adType === 'NATIVE' ? (input.native ?? null) : null)
  );
}

function parseSort(sort: string | undefined): Record<string, 1 | -1> {
  if (!sort) return { createdAt: -1, _id: -1 };
  const desc = sort.startsWith('-');
  const field = desc ? sort.slice(1) : sort;
  if (!(AD_SORT_FIELDS as readonly string[]).includes(field))
    throw new DomainError('VALIDATION_FAILED', `Cannot sort by ${field}.`, [{ field: 'sort' }]);
  return { [field]: desc ? -1 : 1, _id: -1 };
}

/**
 * Advertisement CRUD and lifecycle. Every write is a conditional update on `version` (409 on a
 * concurrent change) and is audited in the same transaction.
 */
@Injectable()
export class AdsService {
  private readonly logger = new Logger(AdsService.name);

  constructor(
    @InjectModel(AD_MODEL) private readonly ads: Model<AdDoc>,
    @InjectModel(AD_PLACEMENT_MODEL) private readonly placements: Model<AdPlacementDoc>,
    @InjectModel(AD_CAMPAIGN_MODEL) private readonly campaigns: Model<AdCampaignDoc>,
    private readonly assets: AdAssetsService,
    private readonly config: BusinessConfigService,
    private readonly sequences: SequenceService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
    private readonly servingCache: AdServingCache,
  ) {}

  /* ---------------------------------------------------------------- reads */

  async list(q: AdListQuery): Promise<{ items: AdvertisementView[]; meta: PageMeta }> {
    const filter: FilterQuery<AdDoc> = { deletedAt: null };
    if (q.status) filter.status = q.status;
    if (q.adType) filter.adType = q.adType;
    if (q.placementId) filter.placementIds = q.placementId;
    if (q.campaignId) filter.campaignId = new Types.ObjectId(q.campaignId);
    if (q.search) {
      const text = containsText(q.search);
      filter.$or = [{ title: text }, { adNo: text }, { advertiserName: text }];
    }
    const { docs, meta } = await findPage(this.ads, filter, q, parseSort(q.sort));
    return { items: docs.map(toAdView), meta };
  }

  async get(id: string): Promise<AdvertisementView> {
    return toAdView(await this.getDoc(id));
  }

  async preview(id: string, now = new Date()): Promise<AdPreviewView> {
    const ad = await this.getDoc(id);
    const placements = await this.placements
      .find({ placementId: { $in: ad.placementIds } })
      .lean<AdPlacementDoc[]>()
      .exec();
    const byId = new Map(placements.map((p) => [p.placementId, p]));

    const warnings: string[] = [];
    if (ad.status !== 'ACTIVE')
      warnings.push(`Not live: the ad is ${ad.status.toLowerCase().replace('_', ' ')}.`);
    if (ad.schedule.startAt.getTime() > now.getTime())
      warnings.push(`Scheduled to start on ${ad.schedule.startAt.toISOString().slice(0, 10)}.`);
    if (ad.schedule.endAt && ad.schedule.endAt.getTime() <= now.getTime())
      warnings.push('The schedule has ended.');
    if (ad.campaignId) {
      const campaign = await this.campaigns.findById(ad.campaignId).lean<AdCampaignDoc>().exec();
      if (!campaign || campaign.deletedAt) warnings.push('The campaign no longer exists.');
      else if (campaign.status !== 'ACTIVE')
        warnings.push(`The campaign "${campaign.campaignName}" is not active.`);
    }

    const fits: AdPlacementFit[] = ad.placementIds.flatMap((placementId) => {
      const p = byId.get(placementId);
      if (!p) return [];
      const fitWarnings: string[] = [];
      if (p.status !== 'ACTIVE') fitWarnings.push('This placement is switched off.');
      const formatOk = p.allowedFormats.includes(ad.adType as (typeof p.allowedFormats)[number]);
      if (!formatOk)
        fitWarnings.push(`This placement does not accept ${ad.adType.replace('_', ' ').toLowerCase()} ads.`);
      const imageRatio = ad.creative.width / ad.creative.height;
      const slotRatio = p.recommendedSize.width / p.recommendedSize.height;
      if (Math.abs(imageRatio - slotRatio) / slotRatio > ASPECT_TOLERANCE)
        fitWarnings.push(
          `The image is ${ad.creative.width}×${ad.creative.height}; this slot is designed for ${p.recommendedSize.width}×${p.recommendedSize.height}, so it will be letterboxed.`,
        );
      return [
        {
          placementId,
          name: p.name,
          status: p.status,
          recommendedSize: { width: p.recommendedSize.width, height: p.recommendedSize.height },
          supportedDevices: p.supportedDevices,
          canServe: p.status === 'ACTIVE' && formatOk,
          warnings: fitWarnings,
        },
      ];
    });
    return { ad: toAdView(ad), placements: fits, warnings };
  }

  /* ---------------------------------------------------------------- writes */

  async create(input: AdvertisementInput, user: AuthUser, ctx?: AuditContext): Promise<AdvertisementView> {
    const creative = await this.creativeFor(input);
    await this.assertPlacementsAccept(input);
    await this.assertCampaign(input.campaignId, input.placementIds);
    const prefix = await this.config.get('ads.adPrefix');

    const id = await this.txn.run(async (session) => {
      const adNo = await this.sequences.formatted('ad', prefix, 6, session);
      const [doc] = await this.ads.create(
        [
          {
            ...this.fieldsFrom(input, creative),
            adNo,
            status: 'DRAFT',
            approvalStatus: 'PENDING',
            createdBy: new Types.ObjectId(user.id),
            updatedBy: new Types.ObjectId(user.id),
            deletedAt: null,
            version: 0,
          },
        ],
        { session },
      );
      const created = doc!.toObject<AdDoc>();
      await this.record(
        actorFromUser(user),
        'ad.create',
        created._id,
        undefined,
        auditSnapshot(created),
        ctx,
        session,
      );
      return created._id;
    });
    return this.get(id.toHexString());
  }

  async update(
    id: string,
    input: AdvertisementInput,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx?: AuditContext,
  ): Promise<AdvertisementView> {
    const before = await this.getDoc(id);
    if (expectedVersion !== undefined && expectedVersion !== before.version) throw versionMismatch();
    const creative =
      before.creative.assetId.toHexString() === input.creative.assetId
        ? { ...before.creative, altText: input.creative.altText }
        : await this.creativeFor(input);
    await this.assertPlacementsAccept(input);
    await this.assertCampaign(input.campaignId, input.placementIds);

    const approvalRequired = await this.config.get('ads.approvalRequired');
    const material = isMaterialChange(before, input);
    const next = stateAfterEdit(before, material, approvalRequired);
    const backToReview = next.status !== before.status;

    await this.txn.run(async (session) => {
      const res = await this.ads.updateOne(
        { _id: before._id, version: before.version, deletedAt: null },
        {
          $set: {
            ...this.fieldsFrom(input, creative),
            status: next.status,
            approvalStatus: next.approvalStatus,
            updatedBy: new Types.ObjectId(user.id),
          },
          ...(backToReview ? { $unset: { approvedBy: 1, approvedAt: 1, rejectionReason: 1 } } : {}),
          $inc: { version: 1 },
        },
        { session },
      );
      if (res.matchedCount === 0) throw versionMismatch();
      const after = auditSnapshot({
        title: input.title,
        adType: input.adType,
        destinationUrl: input.destinationUrl,
        placementIds: input.placementIds,
        status: next.status,
        creative: { assetId: creative.assetId },
      });
      await this.record(
        actorFromUser(user),
        'ad.update',
        before._id,
        auditSnapshot(before),
        { ...after, materialChange: material },
        ctx,
        session,
      );
    });
    await this.servingCache.invalidate();
    return this.get(id);
  }

  async remove(id: string, user: AuthUser, ctx?: AuditContext): Promise<void> {
    const before = await this.getDoc(id);
    assertDeletable(before.status);
    await this.txn.run(async (session) => {
      const res = await this.ads.updateOne(
        { _id: before._id, version: before.version, deletedAt: null, status: { $ne: 'ACTIVE' } },
        { $set: { deletedAt: new Date(), updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
        { session },
      );
      if (res.matchedCount === 0) throw versionMismatch();
      await this.record(
        actorFromUser(user),
        'ad.delete',
        before._id,
        auditSnapshot(before),
        undefined,
        ctx,
        session,
      );
    });
    await this.servingCache.invalidate();
  }

  async changeStatus(
    id: string,
    input: AdStatusChangeInput,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx?: AuditContext,
  ): Promise<AdvertisementView> {
    this.assertMayPerform(user, input.action);
    const before = await this.getDoc(id);
    if (expectedVersion !== undefined && expectedVersion !== before.version) throw versionMismatch();
    await this.applyTransition(before, input.action, user, input.reason, ctx);
    return this.get(id);
  }

  /**
   * Bulk activate or pause. "activate" activates APPROVED ads and resumes PAUSED ones; anything
   * else is reported per ad without stopping the rest.
   */
  async bulkStatus(
    input: AdBulkStatusInput,
    user: AuthUser,
    ctx?: AuditContext,
  ): Promise<AdBulkStatusResult> {
    this.assertMayPerform(user, input.action);
    const result: AdBulkStatusResult = { updated: [], failed: [] };
    for (const id of [...new Set(input.ids)]) {
      try {
        const before = await this.getDoc(id);
        const action: AdStatusAction =
          input.action === 'activate' && before.status === 'PAUSED' ? 'resume' : input.action;
        await this.applyTransition(before, action, user, undefined, ctx);
        result.updated.push(id);
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        result.failed.push({ id, code: err.code, message: err.message });
      }
    }
    return result;
  }

  /** Scheduled job: moves approved, live and paused ads whose schedule has ended to EXPIRED. */
  async expireDue(now = new Date()): Promise<number> {
    const due = await this.ads
      .find(
        {
          status: { $in: EXPIRABLE_STATUSES },
          'schedule.endAt': { $ne: null, $lte: now },
          deletedAt: null,
        },
        { _id: 1, status: 1, version: 1 },
      )
      .lean<Array<Pick<AdDoc, '_id' | 'status' | 'version'>>>()
      .exec();
    let expired = 0;
    for (const ad of due) {
      const res = await this.ads.updateOne(
        { _id: ad._id, version: ad.version, status: ad.status },
        { $set: { status: 'EXPIRED' }, $inc: { version: 1 } },
      );
      if (res.modifiedCount === 1) {
        expired += 1;
        await this.record(
          { system: 'worker:ads-expiry' },
          'ad.status.expire',
          ad._id,
          { status: ad.status },
          { status: 'EXPIRED' },
        );
      }
    }
    if (expired > 0) {
      this.logger.log(`Expired ${expired} advertisement(s)`);
      await this.servingCache.invalidate();
    }
    return expired;
  }

  /* ---------------------------------------------------------------- helpers */

  private async applyTransition(
    before: AdDoc,
    action: AdStatusAction,
    user: AuthUser,
    reason: string | undefined,
    ctx?: AuditContext,
  ): Promise<void> {
    const approvalRequired = await this.config.get('ads.approvalRequired');
    const next = transition(before, action, {
      approvalRequired,
      endAt: before.schedule.endAt,
      now: new Date(),
    });
    const set: Record<string, unknown> = {
      status: next.status,
      approvalStatus: next.approvalStatus,
      updatedBy: new Types.ObjectId(user.id),
    };
    const unset: Record<string, 1> = {};
    if (action === 'approve') {
      set.approvedBy = new Types.ObjectId(user.id);
      set.approvedAt = new Date();
    }
    if (action === 'reject') set.rejectionReason = reason;
    if (action === 'submit') {
      unset.rejectionReason = 1;
      if (next.status === 'PENDING_APPROVAL') Object.assign(unset, { approvedBy: 1, approvedAt: 1 });
    }

    await this.txn.run(async (session) => {
      const res = await this.ads.updateOne(
        { _id: before._id, version: before.version, status: before.status, deletedAt: null },
        { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), $inc: { version: 1 } },
        { session },
      );
      if (res.matchedCount === 0)
        throw new DomainError('STATE_CONFLICT', 'This ad was changed by someone else. Reload and retry.');
      await this.record(
        actorFromUser(user),
        `ad.status.${action}`,
        before._id,
        { status: before.status, approvalStatus: before.approvalStatus },
        { status: next.status, approvalStatus: next.approvalStatus },
        ctx,
        session,
        reason,
      );
    });
    await this.servingCache.invalidate();
  }

  private assertMayPerform(user: AuthUser, action: AdStatusAction): void {
    if (!user.permissions.has(AD_STATUS_ACTION_PERMISSIONS[action])) throw new ForbiddenError();
  }

  private async creativeFor(input: AdvertisementInput): Promise<AdCreativeDoc> {
    const asset = await this.assets.requireReady(input.creative.assetId);
    return {
      assetId: asset._id,
      altText: input.creative.altText,
      width: asset.width ?? 0,
      height: asset.height ?? 0,
      fileSize: asset.fileSize,
      mimeType: asset.mimeType,
    };
  }

  private async assertPlacementsAccept(input: AdvertisementInput): Promise<void> {
    const placements = await this.placements
      .find({ placementId: { $in: input.placementIds } })
      .lean<AdPlacementDoc[]>()
      .exec();
    const refused = input.placementIds.filter((id) => {
      const p = placements.find((x) => x.placementId === id);
      return !p || !p.allowedFormats.includes(input.adType);
    });
    if (refused.length > 0)
      throw new DomainError(
        'AD_PLACEMENT_FORMAT_MISMATCH',
        `${refused.join(', ')} ${refused.length === 1 ? 'does' : 'do'} not accept ${input.adType.replace('_', ' ').toLowerCase()} ads.`,
        [{ field: 'placementIds' }],
      );
  }

  /** The campaign exists and, when it is sold on a package, the package covers the ad's placements. */
  private async assertCampaign(
    campaignId: string | null | undefined,
    placementIds: readonly string[],
  ): Promise<void> {
    if (!campaignId) return;
    const campaign = await this.campaigns
      .findOne({ _id: new Types.ObjectId(campaignId), deletedAt: null }, { packageSnapshot: 1 })
      .lean<Pick<AdCampaignDoc, '_id' | 'packageSnapshot'>>()
      .exec();
    if (!campaign)
      throw new DomainError('VALIDATION_FAILED', 'That campaign does not exist.', [{ field: 'campaignId' }]);
    const outside = placementsOutsidePackage(campaign.packageSnapshot, placementIds);
    if (outside.length) throw packageMismatchError(campaign.packageSnapshot!.name, outside);
  }

  private fieldsFrom(input: AdvertisementInput, creative: AdCreativeDoc): Partial<AdDoc> {
    return {
      title: input.title,
      description: input.description,
      advertiserName: input.advertiserName,
      adType: input.adType,
      creative,
      native: input.adType === 'NATIVE' ? input.native : undefined,
      destinationUrl: input.destinationUrl,
      callToAction: input.callToAction,
      placementIds: input.placementIds,
      campaignId: input.campaignId ? new Types.ObjectId(input.campaignId) : null,
      targeting:
        input.targeting && (input.targeting.conditions.length > 0 || input.targeting.groups.length > 0)
          ? input.targeting
          : null,
      schedule: {
        startAt: input.schedule.startAt,
        endAt: input.schedule.endAt ?? null,
        daysOfWeek: input.schedule.daysOfWeek?.length ? input.schedule.daysOfWeek : undefined,
        dailyStartMin: input.schedule.dailyStartMin,
        dailyEndMin: input.schedule.dailyEndMin,
      },
      priority: input.priority,
      rotationWeight: input.rotationWeight,
    };
  }

  private async getDoc(id: string): Promise<AdDoc> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Advertisement', id);
    const doc = await this.ads.findOne({ _id: id, deletedAt: null }).lean<AdDoc>().exec();
    if (!doc) throw new NotFoundError('Advertisement', id);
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
    reason?: string,
  ): Promise<void> {
    return this.audit.record(
      {
        actor,
        action,
        entityType: ENTITY,
        entityId: entityId.toHexString(),
        before,
        after,
        ...(reason ? { reason } : {}),
        ...(context ? { context } : {}),
      },
      session,
    );
  }
}

function versionMismatch(): DomainError {
  return new DomainError('VERSION_MISMATCH', 'This ad was changed by someone else. Reload and retry.');
}
