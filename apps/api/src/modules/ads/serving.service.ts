import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import {
  adCreativeUrl,
  destinationUrlProblem,
  placementDefinition,
  type AdPlacementId,
  type AdServeQuery,
  type ServedAdView,
  type ServedPlacementView,
} from '@bijliwala/contracts';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { AppConfig } from '../../core/config/app-config';
import { NotFoundError } from '../../core/errors/domain-error';
import { InjectRedis, type RedisClient } from '../../core/redis/redis.module';
import {
  isWithinCampaignDates,
  isWithinSchedule,
  matchesTargeting,
  type ServeContext,
} from './domain/eligibility';
import { selectAds } from './domain/selection';
import { deriveTrackingKey, newServeId, signToken, verifyToken, type TrackingPayload } from './domain/tokens';
import { AdServingCache } from './serving-cache';
import { AD_MODEL, AD_PLACEMENT_MODEL, type AdDoc, type AdPlacementDoc } from './schemas';

/** Where a click goes when the ad cannot be resolved (bad token, deleted ad). */
export const CLICK_FALLBACK_URL = '/';

/**
 * Advertisement serving engine (docs/ad-management/advertisement-serving-flow.md).
 * Decides which ads a placement shows for one request. Pure filters live in domain/; this class
 * wires them to the cached snapshot, the round-robin counter and token signing.
 */
@Injectable()
export class AdServingService {
  private readonly key: Buffer;

  constructor(
    private readonly cache: AdServingCache,
    private readonly config: BusinessConfigService,
    @InjectModel(AD_PLACEMENT_MODEL) private readonly placements: Model<AdPlacementDoc>,
    @InjectModel(AD_MODEL) private readonly ads: Model<AdDoc>,
    @InjectRedis() private readonly redis: RedisClient,
    appConfig: AppConfig,
  ) {
    this.key = deriveTrackingKey(appConfig.env.HASH_PEPPER);
  }

  async serve(placementId: string, q: AdServeQuery, now = new Date()): Promise<ServedPlacementView> {
    // 1. Validate the placement id against the registry (unknown ids are a 404, not an empty slot).
    const def = placementDefinition(placementId);
    if (!def) throw new NotFoundError('Placement', placementId);
    const [snap, frequencyCapPerDay] = await Promise.all([
      this.cache.get(now.getTime()),
      this.config.get('ads.frequencyCapPerDay'),
    ]);
    const placement = snap.placements.get(placementId);
    const empty: ServedPlacementView = {
      placementId: def.placementId,
      recommendedSize: placement?.recommendedSize ?? def.recommendedSize,
      ads: [],
      frequencyCapPerDay,
    };

    // 2. Placement switched on, on this page, for this device.
    if (!placement || placement.status !== 'ACTIVE') return empty;
    if (!placement.pages.includes(q.page) || !placement.supportedDevices.includes(q.device)) return empty;

    // 3–11. Eligible ads: live (status and approval already filtered by the snapshot), format accepted,
    // campaign running, schedule open, targeting matched, not capped for this browser.
    const ctx: ServeContext = {
      page: q.page,
      device: q.device,
      now,
      ...(q.pageCategory ? { pageCategory: q.pageCategory } : {}),
      ...(q.lang ? { language: q.lang } : {}),
      ...(q.state ? { state: q.state } : {}),
    };
    const excluded = new Set(q.exclude ? q.exclude.split(',') : []);
    const eligible = (snap.adsByPlacement.get(placementId) ?? []).filter((ad) => {
      if (excluded.has(ad._id.toHexString())) return false;
      if (!placement.allowedFormats.includes(ad.adType as (typeof placement.allowedFormats)[number]))
        return false;
      if (ad.campaignId) {
        const campaign = snap.campaigns.get(ad.campaignId.toHexString());
        if (!campaign || campaign.status !== 'ACTIVE' || !isWithinCampaignDates(campaign, now)) return false;
      }
      if (!isWithinSchedule(ad.schedule, now)) return false;
      return matchesTargeting(ad.targeting, ctx);
    });
    if (eligible.length === 0) return empty;

    // 12–13. Priority and rotation.
    const cursor =
      placement.rotationStrategy === 'ROUND_ROBIN' && eligible.length > 1
        ? await this.nextCursor(placementId)
        : 0;
    const chosen = selectAds(
      eligible.map((ad) => ({
        id: ad._id.toHexString(),
        priority: ad.priority,
        rotationWeight: ad.rotationWeight,
        createdAt: ad.createdAt,
        ad,
      })),
      placement.rotationStrategy,
      placement.maxAds,
      cursor,
    );

    // 14. Render data plus signed, single-use tracking tokens. The destination URL is never sent.
    const ttl = await this.config.get('ads.tokenTtlSeconds');
    const exp = Math.floor(now.getTime() / 1000) + ttl;
    return { ...empty, ads: chosen.map(({ ad }) => this.toServed(ad, placementId as AdPlacementId, q, exp)) };
  }

  /**
   * Resolves a click token to the stored destination. An expired but genuine token still
   * redirects (a visitor who left the tab open should reach the advertiser); forged or
   * malformed tokens, deleted ads and unsafe URLs go to the home page.
   */
  async resolveClick(
    token: string,
    now = new Date(),
  ): Promise<{ url: string; payload: TrackingPayload | null; valid: boolean }> {
    const result = verifyToken(token, this.key, 'c', now);
    const payload = result.ok
      ? result.payload
      : result.reason === 'expired'
        ? (result.payload ?? null)
        : null;
    if (!payload) return { url: CLICK_FALLBACK_URL, payload: null, valid: false };
    const ad = await this.ads
      .findOne({ _id: new Types.ObjectId(payload.a), deletedAt: null }, { destinationUrl: 1 })
      .lean<Pick<AdDoc, 'destinationUrl'>>()
      .exec();
    if (!ad || destinationUrlProblem(ad.destinationUrl))
      return { url: CLICK_FALLBACK_URL, payload, valid: false };
    return { url: ad.destinationUrl, payload, valid: result.ok };
  }

  private toServed(ad: AdDoc, placementId: AdPlacementId, q: AdServeQuery, exp: number): ServedAdView {
    const base: Omit<TrackingPayload, 't'> = {
      s: newServeId(),
      a: ad._id.toHexString(),
      p: placementId,
      g: q.page,
      d: q.device,
      x: exp,
      ...(q.pageCategory ? { k: q.pageCategory } : {}),
      ...(ad.campaignId ? { c: ad.campaignId.toHexString() } : {}),
    };
    const clickToken = signToken({ ...base, t: 'c' }, this.key);
    return {
      adId: ad._id.toHexString(),
      adType: ad.adType === 'NATIVE' ? 'NATIVE' : 'IMAGE_BANNER',
      image: {
        url: adCreativeUrl(ad.creative.assetId.toHexString()),
        altText: ad.creative.altText,
        width: ad.creative.width,
        height: ad.creative.height,
      },
      ...(ad.adType === 'NATIVE' && ad.native?.headline ? { native: ad.native } : {}),
      ...(ad.callToAction ? { callToAction: ad.callToAction } : {}),
      impressionToken: signToken({ ...base, t: 'i' }, this.key),
      clickUrl: `/api/v1/public/ads/click/${clickToken}`,
    };
  }

  /** Shared round-robin counter: Redis INCR, or an atomic Mongo $inc when Redis is down. */
  private async nextCursor(placementId: string): Promise<number> {
    try {
      return (await this.redis.incr(`ads:rr:${placementId}`)) - 1;
    } catch {
      const doc = await this.placements
        .findOneAndUpdate({ placementId }, { $inc: { rrCursor: 1 } }, { projection: { rrCursor: 1 } })
        .lean<Pick<AdPlacementDoc, 'rrCursor'>>()
        .exec();
      return doc?.rrCursor ?? 0;
    }
  }
}
