import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import {
  AD_PLACEMENT_REGISTRY,
  type AdPlacementId,
  type AdPlacementStatus,
  type AdPlacementUpdateInput,
  type AdPlacementView,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { AdServingCache } from './serving-cache';
import { AD_MODEL, AD_PLACEMENT_MODEL, type AdDoc, type AdPlacementDoc } from './schemas';

type Counts = AdPlacementView['adCounts'];

export function toPlacementView(
  p: AdPlacementDoc,
  adCounts: Counts = { total: 0, active: 0 },
): AdPlacementView {
  return {
    id: p._id.toHexString(),
    placementId: p.placementId,
    name: p.name,
    ...(p.description ? { description: p.description } : {}),
    location: p.location,
    pages: p.pages,
    recommendedSize: { width: p.recommendedSize.width, height: p.recommendedSize.height },
    allowedFormats: p.allowedFormats,
    supportedDevices: p.supportedDevices,
    maxAds: p.maxAds,
    rotationStrategy: p.rotationStrategy,
    dailyCapacity: p.dailyCapacity ?? null,
    status: p.status,
    adCounts,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    version: p.version,
  };
}

function snapshot(
  p: Pick<AdPlacementDoc, Exclude<keyof AdPlacementUpdateInput, 'dailyCapacity'> | 'status'> & {
    dailyCapacity?: number | null;
  },
): Record<string, unknown> {
  return {
    dailyCapacity: p.dailyCapacity ?? null,
    name: p.name,
    description: p.description,
    allowedFormats: p.allowedFormats,
    supportedDevices: p.supportedDevices,
    maxAds: p.maxAds,
    rotationStrategy: p.rotationStrategy,
    status: p.status,
  };
}

/**
 * Ad placements are fixed by the website's integration points (AD_PLACEMENT_REGISTRY). On start-up
 * every registry entry is ensured in `ad_placements`:
 * - fields the code owns (location, pages, recommended size) are refreshed from the registry;
 * - fields admins configure (name, formats, devices, max ads, rotation, status) are only set on
 *   first insert, so restarts never overwrite an admin's settings.
 * Admins configure placements; they cannot create or delete them.
 */
@Injectable()
export class AdPlacementsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdPlacementsService.name);

  constructor(
    @InjectModel(AD_PLACEMENT_MODEL) private readonly placements: Model<AdPlacementDoc>,
    @InjectModel(AD_MODEL) private readonly ads: Model<AdDoc>,
    private readonly audit: AuditService,
    private readonly servingCache: AdServingCache,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.seedRegistry();
  }

  async seedRegistry(): Promise<void> {
    for (const def of AD_PLACEMENT_REGISTRY) {
      try {
        await this.placements.updateOne(
          { placementId: def.placementId },
          {
            $set: {
              location: def.location,
              pages: [...def.pages],
              recommendedSize: { ...def.recommendedSize },
            },
            $setOnInsert: {
              placementId: def.placementId,
              name: def.name,
              description: def.description,
              allowedFormats: [...def.defaults.allowedFormats],
              supportedDevices: [...def.defaults.supportedDevices],
              maxAds: def.defaults.maxAds,
              rotationStrategy: def.defaults.rotationStrategy,
              status: 'ACTIVE',
              rrCursor: 0,
              version: 0,
            },
          },
          { upsert: true },
        );
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err; // concurrent seeding by api + worker
      }
    }
    this.logger.log(`Ad placements ensured (${AD_PLACEMENT_REGISTRY.length})`);
  }

  async list(): Promise<AdPlacementView[]> {
    const order = new Map(AD_PLACEMENT_REGISTRY.map((p, i) => [p.placementId, i]));
    const [docs, counts] = await Promise.all([
      this.placements.find().lean<AdPlacementDoc[]>().exec(),
      this.adCounts(),
    ]);
    return docs
      .sort((a, b) => (order.get(a.placementId) ?? 99) - (order.get(b.placementId) ?? 99))
      .map((p) => toPlacementView(p, counts.get(p.placementId)));
  }

  async getByPlacementId(placementId: AdPlacementId): Promise<AdPlacementView> {
    const doc = await this.getDoc(placementId);
    return toPlacementView(doc, (await this.adCounts(placementId)).get(placementId));
  }

  async update(
    placementId: AdPlacementId,
    input: AdPlacementUpdateInput,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx?: AuditContext,
  ): Promise<AdPlacementView> {
    const before = await this.getDoc(placementId);
    if (expectedVersion !== undefined && expectedVersion !== before.version) throw versionMismatch();
    const next = {
      name: input.name,
      description: input.description,
      allowedFormats: [...new Set(input.allowedFormats)],
      supportedDevices: [...new Set(input.supportedDevices)],
      maxAds: input.maxAds,
      rotationStrategy: input.rotationStrategy,
      dailyCapacity: input.dailyCapacity === undefined ? (before.dailyCapacity ?? null) : input.dailyCapacity,
    };
    const res = await this.placements.updateOne(
      { _id: before._id, version: before.version },
      { $set: { ...next, updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
    );
    if (res.matchedCount === 0) throw versionMismatch();
    await this.servingCache.invalidate();
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'ad.placement.update',
      entityType: 'AdPlacement',
      entityId: placementId,
      before: snapshot(before),
      after: snapshot({ ...next, status: before.status }),
      ...(ctx ? { context: ctx } : {}),
    });
    return this.getByPlacementId(placementId);
  }

  /** Switching a placement off stops every ad in it from being served; ads keep their own status. */
  async setStatus(
    placementId: AdPlacementId,
    status: AdPlacementStatus,
    user: AuthUser,
    ctx?: AuditContext,
  ): Promise<AdPlacementView> {
    const before = await this.getDoc(placementId);
    if (before.status !== status) {
      const res = await this.placements.updateOne(
        { _id: before._id, status: before.status },
        { $set: { status, updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
      );
      if (res.matchedCount === 0)
        throw new DomainError(
          'STATE_CONFLICT',
          'This placement was changed by someone else. Reload and retry.',
        );
      await this.servingCache.invalidate();
      await this.audit.record({
        actor: actorFromUser(user),
        action: status === 'ACTIVE' ? 'ad.placement.activate' : 'ad.placement.deactivate',
        entityType: 'AdPlacement',
        entityId: placementId,
        before: { status: before.status },
        after: { status },
        ...(ctx ? { context: ctx } : {}),
      });
    }
    return this.getByPlacementId(placementId);
  }

  private async getDoc(placementId: AdPlacementId): Promise<AdPlacementDoc> {
    const doc = await this.placements.findOne({ placementId }).lean<AdPlacementDoc>().exec();
    if (!doc) throw new NotFoundError('Placement', placementId);
    return doc;
  }

  private async adCounts(placementId?: AdPlacementId): Promise<Map<string, Counts>> {
    const rows = await this.ads
      .aggregate<{ _id: string; total: number; active: number }>([
        { $match: { deletedAt: null, ...(placementId ? { placementIds: placementId } : {}) } },
        { $unwind: '$placementIds' },
        ...(placementId ? [{ $match: { placementIds: placementId } }] : []),
        {
          $group: {
            _id: '$placementIds',
            total: { $sum: 1 },
            active: { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
          },
        },
      ])
      .exec();
    return new Map(rows.map((r) => [r._id, { total: r.total, active: r.active }]));
  }
}

function versionMismatch(): DomainError {
  return new DomainError('VERSION_MISMATCH', 'This placement was changed by someone else. Reload and retry.');
}
