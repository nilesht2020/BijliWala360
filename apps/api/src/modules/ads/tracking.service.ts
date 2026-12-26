import { createHmac, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import type { AdEventType } from '@bijliwala/contracts';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { AppConfig } from '../../core/config/app-config';
import { todayIn } from '../../core/database/query';
import { InjectRedis, type RedisClient } from '../../core/redis/redis.module';
import { deriveTrackingKey, verifyToken, type TrackingPayload } from './domain/tokens';
import {
  clickEventId,
  eventObjectId,
  impressionEventId,
  isAutomatedAgent,
  isPrefetch,
} from './domain/traffic';
import { AD_EVENT_MODEL, type AdEventDoc } from './schemas';

/** What the tracking rules need to know about the caller. Nothing here is stored. */
export interface TrackingRequest {
  method: string;
  ip: string | undefined;
  headers: Record<string, string | string[] | undefined>;
}

const MAX_LOCAL_COUNTERS = 20_000;

/**
 * Records ad views and clicks (docs/ad-management/advertisement-serving-flow.md, "Counting").
 * An event is stored only for a genuine unexpired token, a real browser, and within the
 * per-visitor limits, because pay-per-click and pay-per-view campaigns are charged from these rows.
 * Every method resolves to whether the event was counted; callers never tell the visitor.
 */
@Injectable()
export class AdTrackingService {
  private readonly logger = new Logger(AdTrackingService.name);
  private readonly key: Buffer;
  /** Per-visitor counters when Redis is unavailable (this process only). */
  private readonly local = new Map<string, { count: number; expiresAt: number }>();

  constructor(
    @InjectModel(AD_EVENT_MODEL) private readonly events: Model<AdEventDoc>,
    private readonly config: BusinessConfigService,
    @InjectRedis() private readonly redis: RedisClient,
    appConfig: AppConfig,
  ) {
    this.key = deriveTrackingKey(appConfig.env.HASH_PEPPER);
  }

  /** One impression per served ad, whatever the browser sends. */
  async recordImpression(token: string, req: TrackingRequest, now = new Date()): Promise<boolean> {
    const result = verifyToken(token, this.key, 'i', now);
    if (!result.ok || !this.isVisitor(req)) return false;
    const { payload } = result;
    const limit = await this.config.get('ads.maxViewsPerVisitorPerHour');
    if (!(await this.withinLimit(`v:${payload.p}`, req.ip, limit, 3600, now))) return false;
    return this.insert('IMPRESSION', impressionEventId(payload.s), payload, now);
  }

  /** `payload` comes from a click token that AdServingService has already verified as unexpired. */
  async recordClick(payload: TrackingPayload, req: TrackingRequest, now = new Date()): Promise<boolean> {
    if (req.method !== 'GET' || !this.isVisitor(req)) return false;
    const [windowSeconds, repeatMinutes] = await Promise.all([
      this.config.get('ads.clickDedupeSeconds'),
      this.config.get('ads.repeatClickMinutes'),
    ]);

    let eventId = clickEventId(randomUUID(), 0);
    if (windowSeconds > 0) {
      const bucket = Math.floor(now.getTime() / 1000 / windowSeconds);
      eventId = clickEventId(payload.s, bucket);
      // A click just before the bucket boundary still blocks one just after it.
      const recent = await this.events.exists({
        _id: eventObjectId(clickEventId(payload.s, bucket - 1)),
        at: { $gt: new Date(now.getTime() - windowSeconds * 1000) },
      });
      if (recent) return false;
    }
    const limit = repeatMinutes > 0 ? 1 : 0;
    if (!(await this.withinLimit(`c:${payload.a}`, req.ip, limit, repeatMinutes * 60, now))) return false;
    return this.insert('CLICK', eventId, payload, now);
  }

  private isVisitor(req: TrackingRequest): boolean {
    const agent = req.headers['user-agent'];
    return !isPrefetch(req.headers) && !isAutomatedAgent(Array.isArray(agent) ? agent[0] : agent);
  }

  private async insert(type: AdEventType, eventId: string, p: TrackingPayload, now: Date): Promise<boolean> {
    const retentionDays = await this.config.get('ads.eventRetentionDays');
    try {
      await this.events.create({
        _id: eventObjectId(eventId),
        eventId,
        type,
        adId: new Types.ObjectId(p.a),
        placementId: p.p,
        campaignId: p.c ? new Types.ObjectId(p.c) : null,
        page: p.g,
        ...(p.k ? { pageCategory: p.k } : {}),
        device: p.d,
        at: now,
        eventDate: todayIn('Asia/Kolkata', now),
        aggregated: false,
        expiresAt: new Date(now.getTime() + retentionDays * 86_400_000),
      });
      return true;
    } catch (err) {
      if ((err as { code?: number }).code === 11000) return false; // already counted
      throw err;
    }
  }

  /**
   * Counts this caller in a window that starts with their first event. The IP address is used only
   * as a keyed hash that expires with the window. `limit` 0 means no limit.
   */
  private async withinLimit(
    scope: string,
    ip: string | undefined,
    limit: number,
    seconds: number,
    now: Date,
  ): Promise<boolean> {
    if (limit <= 0) return true;
    const visitor = createHmac('sha256', this.key)
      .update(ip ?? 'unknown')
      .digest('base64url')
      .slice(0, 22);
    const key = `ads:visitor:${scope}:${visitor}`;
    try {
      // The expiry is set with the key, so a crash cannot leave a counter that never resets.
      if ((await this.redis.set(key, '1', 'EX', seconds, 'NX')) === 'OK') return true;
      return (await this.redis.incr(key)) <= limit;
    } catch {
      return this.localCount(key, seconds, now.getTime()) <= limit;
    }
  }

  private localCount(key: string, seconds: number, now: number): number {
    const current = this.local.get(key);
    if (current && current.expiresAt > now) return (current.count += 1);
    if (this.local.size >= MAX_LOCAL_COUNTERS) {
      for (const [k, v] of this.local) if (v.expiresAt <= now) this.local.delete(k);
      const oldest = this.local.keys().next();
      if (this.local.size >= MAX_LOCAL_COUNTERS && !oldest.done) this.local.delete(oldest.value);
    }
    this.local.set(key, { count: 1, expiresAt: now + seconds * 1000 });
    return 1;
  }

  /** For callers that must carry on whatever happens: logs and reports "not counted". */
  async quietly(work: () => Promise<boolean>): Promise<boolean> {
    try {
      return await work();
    } catch (err) {
      this.logger.warn({ err: (err as Error).message }, 'Ad event could not be recorded');
      return false;
    }
  }
}
