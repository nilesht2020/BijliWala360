import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Schema, Types, type Model } from 'mongoose';
import type { PushConfigView, PushSubscriptionInput } from '@bijliwala/contracts';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { AppConfig } from '../../core/config/app-config';
import { DomainError } from '../../core/errors/domain-error';
import {
  encryptPayload,
  isAllowedPushEndpoint,
  isValidPushKeys,
  vapidAuthorization,
  type VapidKeys,
} from '../../core/channels/web-push';

export const PUSH_SUBSCRIPTION_MODEL = 'PushSubscription';

/** `push_subscriptions` (DATABASE §15.6): one per browser; an endpoint belongs to one user. */
export interface PushSubscriptionDoc {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
  lastSeenAt: Date;
  failures: number;
}

export const pushSubscriptionSchema = new Schema<PushSubscriptionDoc>(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    endpoint: { type: String, required: true },
    keys: { type: new Schema({ p256dh: String, auth: String }, { _id: false }), required: true },
    userAgent: String,
    lastSeenAt: { type: Date, required: true },
    failures: { type: Number, default: 0 },
  },
  { collection: 'push_subscriptions', timestamps: true, versionKey: false },
);
pushSubscriptionSchema.index({ endpoint: 1 }, { unique: true });
pushSubscriptionSchema.index({ userId: 1 });

/** At most this many browsers per user; the oldest is dropped. */
const MAX_PER_USER = 10;
/** A subscription that fails this many times in a row is removed. */
const MAX_FAILURES = 5;

export interface PushMessage {
  title: string;
  body?: string;
  link?: string;
  tag?: string;
}

/**
 * Browser push (ARCHITECTURE §11.7). Every new in-app notification is also pushed to the user's
 * subscribed browsers, best effort: push never blocks or fails the in-app message. Gone
 * subscriptions (404/410) are deleted.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  /** Replaceable in tests. */
  fetchFn: typeof fetch = (...args) => fetch(...args);

  constructor(
    @InjectModel(PUSH_SUBSCRIPTION_MODEL) private readonly subs: Model<PushSubscriptionDoc>,
    private readonly app: AppConfig,
    private readonly config: BusinessConfigService,
  ) {}

  private get vapid(): VapidKeys | null {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = this.app.env;
    return VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY
      ? { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY }
      : null;
  }

  private async enabled(): Promise<boolean> {
    return !!this.vapid && (await this.config.get('notification.webPushEnabled'));
  }

  async publicConfig(userId: string): Promise<PushConfigView> {
    const enabled = await this.enabled();
    return {
      enabled,
      ...(enabled ? { publicKey: this.vapid!.publicKey } : {}),
      subscriptions: await this.subs.countDocuments({ userId: new Types.ObjectId(userId) }),
    };
  }

  async subscribe(userId: string, input: PushSubscriptionInput, userAgent?: string): Promise<PushConfigView> {
    if (!(await this.enabled()))
      throw new DomainError('INVALID_STATE_TRANSITION', 'Browser notifications are not available.');
    if (!isAllowedPushEndpoint(input.endpoint))
      throw new DomainError('VALIDATION_FAILED', 'This browser push service is not supported.', [
        { field: 'endpoint' },
      ]);
    if (!isValidPushKeys(input.keys))
      throw new DomainError('VALIDATION_FAILED', 'Invalid push keys.', [{ field: 'keys' }]);
    const uid = new Types.ObjectId(userId);
    // An endpoint moves to whoever signed in on that browser last.
    await this.subs.updateOne(
      { endpoint: input.endpoint },
      {
        $set: {
          userId: uid,
          keys: input.keys,
          lastSeenAt: new Date(),
          failures: 0,
          ...(userAgent ? { userAgent: userAgent.slice(0, 300) } : {}),
        },
      },
      { upsert: true },
    );
    const extra = await this.subs
      .find({ userId: uid }, { _id: 1 })
      .sort({ lastSeenAt: -1 })
      .skip(MAX_PER_USER)
      .lean<PushSubscriptionDoc[]>()
      .exec();
    if (extra.length) await this.subs.deleteMany({ _id: { $in: extra.map((e) => e._id) } });
    return this.publicConfig(userId);
  }

  async unsubscribe(userId: string, endpoint: string): Promise<PushConfigView> {
    await this.subs.deleteOne({ userId: new Types.ObjectId(userId), endpoint });
    return this.publicConfig(userId);
  }

  /** Sends to every browser of a user; returns how many accepted it. Never throws. */
  async sendToUser(userId: Types.ObjectId | string, message: PushMessage): Promise<number> {
    try {
      if (!(await this.enabled())) return 0;
      const subs = await this.subs
        .find({ userId: new Types.ObjectId(userId) })
        .lean<PushSubscriptionDoc[]>()
        .exec();
      if (!subs.length) return 0;
      const payload = Buffer.from(JSON.stringify(message), 'utf8');
      const results = await Promise.all(subs.map((s) => this.sendOne(s, payload)));
      return results.filter(Boolean).length;
    } catch (err) {
      this.logger.warn({ err }, 'Push delivery failed');
      return 0;
    }
  }

  private async sendOne(sub: PushSubscriptionDoc, payload: Buffer): Promise<boolean> {
    const vapid = this.vapid!;
    if (!isAllowedPushEndpoint(sub.endpoint)) {
      await this.subs.deleteOne({ _id: sub._id });
      return false;
    }
    try {
      const res = await this.fetchFn(sub.endpoint, {
        method: 'POST',
        headers: {
          TTL: '86400',
          Urgency: 'normal',
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          Authorization: vapidAuthorization(sub.endpoint, vapid, this.app.env.VAPID_SUBJECT),
        },
        body: encryptPayload(payload, sub.keys),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 404 || res.status === 410) {
        await this.subs.deleteOne({ _id: sub._id });
        return false;
      }
      if (!res.ok) throw new Error(`push service returned ${res.status}`);
      await this.subs.updateOne({ _id: sub._id }, { $set: { failures: 0, lastSeenAt: new Date() } });
      return true;
    } catch (err) {
      const updated = await this.subs
        .findOneAndUpdate({ _id: sub._id }, { $inc: { failures: 1 } }, { new: true })
        .lean<PushSubscriptionDoc>()
        .exec();
      if (updated && updated.failures >= MAX_FAILURES) await this.subs.deleteOne({ _id: sub._id });
      this.logger.debug(`Push to ${new URL(sub.endpoint).host} failed: ${(err as Error).message}`);
      return false;
    }
  }
}
