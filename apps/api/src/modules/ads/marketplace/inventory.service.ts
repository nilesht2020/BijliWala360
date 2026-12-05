import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { AnyBulkWriteOperation, ClientSession, Model } from 'mongoose';
import type { AdInventoryQuery, AdInventoryView, AdPlacementId } from '@bijliwala/contracts';
import { BusinessConfigService } from '../../../core/business-config/business-config.service';
import { DomainError } from '../../../core/errors/domain-error';
import { AD_PLACEMENT_MODEL, type AdPlacementDoc } from '../schemas';
import { datesBetween, freeOn } from './domain';
import { AD_INVENTORY_MODEL, type AdInventoryDoc } from './schemas';

export interface Slot {
  placementId: AdPlacementId;
  date: string;
}

/**
 * Placement inventory (FR-ADS-01..03, DEVELOPMENT_PLAN 8.2): bookings per placement per IST day,
 * capped by the placement's daily capacity. Reservations are taken on approval and released when a
 * campaign lapses, is rejected, stopped or runs out of budget.
 */
@Injectable()
export class AdInventoryService {
  constructor(
    @InjectModel(AD_INVENTORY_MODEL) private readonly inventory: Model<AdInventoryDoc>,
    @InjectModel(AD_PLACEMENT_MODEL) private readonly placements: Model<AdPlacementDoc>,
    private readonly config: BusinessConfigService,
  ) {}

  async capacities(
    session?: ClientSession,
  ): Promise<Map<AdPlacementId, { doc: AdPlacementDoc; capacity: number }>> {
    const [docs, fallback] = await Promise.all([
      this.placements.find({}, undefined, { session }).lean<AdPlacementDoc[]>().exec(),
      this.config.get('ads.marketplace.defaultDailyCapacity'),
    ]);
    return new Map(
      docs.map((d) => [
        d.placementId,
        { doc: d, capacity: d.status === 'ACTIVE' ? (d.dailyCapacity ?? fallback) : 0 },
      ]),
    );
  }

  /** Free bookings per placement and day; switched-off placements show no capacity. */
  async availability(q: AdInventoryQuery): Promise<AdInventoryView[]> {
    const days = datesBetween(q.from, q.to);
    const [caps, rows] = await Promise.all([
      this.capacities(),
      this.inventory
        .find({ date: { $gte: q.from, $lte: q.to } })
        .lean<AdInventoryDoc[]>()
        .exec(),
    ]);
    const byKey = new Map(rows.map((r) => [`${r.placementId}|${r.date}`, r]));
    const exclusive = q.exclusive ?? false;
    return [...caps.values()]
      .sort((a, b) => a.doc.placementId.localeCompare(b.doc.placementId))
      .map(({ doc, capacity }) => {
        const list = days.map((date) => {
          const row = byKey.get(`${doc.placementId}|${date}`);
          return {
            date,
            reserved: row?.reserved ?? 0,
            exclusive: row?.exclusive ?? false,
            free: freeOn(row, capacity, exclusive),
          };
        });
        return {
          placementId: doc.placementId,
          name: doc.name,
          location: doc.location,
          recommendedSize: { width: doc.recommendedSize.width, height: doc.recommendedSize.height },
          supportedDevices: doc.supportedDevices,
          capacity,
          minFree: list.reduce((m, d) => Math.min(m, d.free), Number.POSITIVE_INFINITY),
          fullDates: list.filter((d) => d.free === 0).map((d) => d.date),
          days: list,
        };
      });
  }

  /** Days (of the given slots) that cannot take one more booking of this kind right now. */
  async unavailable(slots: Slot[], exclusive: boolean): Promise<Slot[]> {
    if (slots.length === 0) return [];
    const caps = await this.capacities();
    const dates = [...new Set(slots.map((s) => s.date))];
    const rows = await this.inventory
      .find({ date: { $in: dates }, placementId: { $in: [...new Set(slots.map((s) => s.placementId))] } })
      .lean<AdInventoryDoc[]>()
      .exec();
    const byKey = new Map(rows.map((r) => [`${r.placementId}|${r.date}`, r]));
    return slots.filter(
      (s) =>
        freeOn(byKey.get(`${s.placementId}|${s.date}`), caps.get(s.placementId)?.capacity ?? 0, exclusive) ===
        0,
    );
  }

  /**
   * Takes one booking on every slot, inside the caller's transaction. Each day moves through a
   * conditional increment, so concurrent approvals can never oversell; if any day is full the whole
   * transaction is aborted with AD_INVENTORY_UNAVAILABLE.
   */
  async reserve(slots: Slot[], exclusive: boolean, session: ClientSession): Promise<void> {
    if (slots.length === 0) return;
    const caps = await this.capacities(session);
    await this.inventory.bulkWrite(
      slots.map((s) => ({
        updateOne: {
          filter: { placementId: s.placementId, date: s.date },
          update: {
            $setOnInsert: { placementId: s.placementId, date: s.date, reserved: 0, exclusive: false },
          },
          upsert: true,
        },
      })),
      { session, ordered: false },
    );
    const full: Slot[] = [];
    for (const s of slots) {
      const capacity = caps.get(s.placementId)?.capacity ?? 0;
      const res =
        capacity <= 0
          ? { modifiedCount: 0 }
          : await this.inventory.updateOne(
              exclusive
                ? { placementId: s.placementId, date: s.date, reserved: 0 }
                : { placementId: s.placementId, date: s.date, exclusive: false, reserved: { $lt: capacity } },
              exclusive ? { $set: { exclusive: true }, $inc: { reserved: 1 } } : { $inc: { reserved: 1 } },
              { session },
            );
      if (res.modifiedCount !== 1) full.push(s);
    }
    if (full.length > 0) throw unavailableError(full);
  }

  /** Gives the slots back (inside the caller's transaction). */
  async release(slots: Slot[], exclusive: boolean, session: ClientSession): Promise<void> {
    if (slots.length === 0) return;
    const ops: AnyBulkWriteOperation<AdInventoryDoc>[] = slots.map((s) => ({
      updateOne: {
        filter: { placementId: s.placementId, date: s.date, reserved: { $gt: 0 } },
        update: exclusive
          ? { $set: { exclusive: false }, $inc: { reserved: -1 } }
          : { $inc: { reserved: -1 } },
      },
    }));
    await this.inventory.bulkWrite(ops, { session, ordered: false });
  }
}

export function unavailableError(full: Slot[]): DomainError {
  const shown = full.slice(0, 5).map((s) => `${s.placementId} on ${s.date}`);
  return new DomainError(
    'AD_INVENTORY_UNAVAILABLE',
    `These placements are fully booked: ${shown.join(', ')}${full.length > 5 ? ` and ${full.length - 5} more` : ''}.`,
    full.slice(0, 20).map((s) => ({ field: 'placementIds', message: `${s.placementId} ${s.date}` })),
  );
}
