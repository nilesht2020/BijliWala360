import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { InjectRedis, type RedisClient } from '../../core/redis/redis.module';
import {
  AD_CAMPAIGN_MODEL,
  AD_MODEL,
  AD_PLACEMENT_MODEL,
  type AdCampaignDoc,
  type AdDoc,
  type AdPlacementDoc,
} from './schemas';

/** Everything the serving engine needs, loaded in three small queries. */
export interface ServingSnapshot {
  placements: Map<string, AdPlacementDoc>;
  /** Live ads per placement id. */
  adsByPlacement: Map<string, AdDoc[]>;
  campaigns: Map<string, AdCampaignDoc>;
}

/** Safety net: even without an invalidation, the snapshot is rebuilt this often. */
export const SNAPSHOT_TTL_MS = 30_000;
const VERSION_KEY = 'ads:serving:version';

/**
 * In-process cache of live ads for the public serving endpoint.
 *
 * Why cache: every public page view asks for up to five placements; without a cache each would
 * query three collections. The data is small (live ads only) and changes rarely.
 *
 * Invalidation: every admin write calls invalidate(), which drops this process's snapshot and bumps
 * a version counter in Redis so other API instances reload on their next request. If Redis is
 * unavailable, snapshots simply expire after SNAPSHOT_TTL_MS.
 */
@Injectable()
export class AdServingCache {
  private readonly logger = new Logger(AdServingCache.name);
  private snapshot: { data: ServingSnapshot; loadedAt: number; version: string | null } | null = null;
  private loading: Promise<ServingSnapshot> | null = null;

  constructor(
    @InjectModel(AD_MODEL) private readonly ads: Model<AdDoc>,
    @InjectModel(AD_PLACEMENT_MODEL) private readonly placements: Model<AdPlacementDoc>,
    @InjectModel(AD_CAMPAIGN_MODEL) private readonly campaigns: Model<AdCampaignDoc>,
    @InjectRedis() private readonly redis: RedisClient,
  ) {}

  async get(now = Date.now()): Promise<ServingSnapshot> {
    const version = await this.remoteVersion();
    const current = this.snapshot;
    if (current && now - current.loadedAt < SNAPSHOT_TTL_MS && current.version === version)
      return current.data;
    // Concurrent requests share one load.
    this.loading ??= this.load(version).finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  /** Call after any change that can affect what is served. Never throws. */
  async invalidate(): Promise<void> {
    this.snapshot = null;
    await this.redis.incr(VERSION_KEY).catch(() => undefined);
  }

  private async remoteVersion(): Promise<string | null> {
    try {
      return await this.redis.get(VERSION_KEY);
    } catch {
      return null;
    }
  }

  private async load(version: string | null): Promise<ServingSnapshot> {
    const started = Date.now();
    const [placements, ads] = await Promise.all([
      this.placements.find().lean<AdPlacementDoc[]>().exec(),
      this.ads
        .find({ status: 'ACTIVE', deletedAt: null, approvalStatus: { $in: ['APPROVED', 'NOT_REQUIRED'] } })
        .lean<AdDoc[]>()
        .exec(),
    ]);
    const campaignIds = [...new Set(ads.flatMap((a) => (a.campaignId ? [a.campaignId.toHexString()] : [])))];
    const campaigns = campaignIds.length
      ? await this.campaigns
          .find({ _id: { $in: campaignIds }, deletedAt: null })
          .lean<AdCampaignDoc[]>()
          .exec()
      : [];

    const adsByPlacement = new Map<string, AdDoc[]>();
    for (const ad of ads)
      for (const p of ad.placementIds) adsByPlacement.set(p, [...(adsByPlacement.get(p) ?? []), ad]);

    const data: ServingSnapshot = {
      placements: new Map(placements.map((p) => [p.placementId, p])),
      adsByPlacement,
      campaigns: new Map(campaigns.map((c) => [c._id.toHexString(), c])),
    };
    this.snapshot = { data, loadedAt: started, version };
    this.logger.debug(`Serving snapshot loaded: ${ads.length} live ad(s)`);
    return data;
  }
}
