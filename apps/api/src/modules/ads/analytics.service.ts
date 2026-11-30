import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type FilterQuery, type Model, type PipelineStage } from 'mongoose';
import {
  AD_PLACEMENT_REGISTRY,
  ctrPercent,
  type AdAnalyticsExportQuery,
  type AdAnalyticsOverview,
  type AdAnalyticsQuery,
  type AdMetrics,
  type AdPerformanceRow,
  type AdPlacementId,
  type AdTrendPoint,
  type CampaignPerformanceRow,
  type PlacementPerformanceRow,
} from '@bijliwala/contracts';
import { addDays } from '../../core/database/query';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { toCsv, toXlsx, type ReportColumn } from './domain/report-export';
import {
  AD_CAMPAIGN_MODEL,
  AD_DAILY_STATS_MODEL,
  AD_EVENT_MODEL,
  AD_MODEL,
  AD_PLACEMENT_MODEL,
  type AdCampaignDoc,
  type AdDailyStatsDoc,
  type AdDoc,
  type AdEventDoc,
  type AdPlacementDoc,
} from './schemas';

type GroupKey = 'date' | 'adId' | 'placementId' | 'campaignId' | null;
interface Counts {
  impressions: number;
  clicks: number;
}

const ROLLUP_BATCH = 5000;

export const metrics = (c: Counts): AdMetrics => ({
  impressions: c.impressions,
  clicks: c.clicks,
  ctr: ctrPercent(c.clicks, c.impressions),
});

/**
 * Advertisement analytics (docs/ad-management/analytics.md). Every figure comes from recorded
 * events: `ad_daily_stats` (rolled up) plus raw `ad_events` not yet rolled up, so reports are
 * complete up to the last event without double counting. Nothing is estimated.
 */
@Injectable()
export class AdAnalyticsService {
  private readonly logger = new Logger(AdAnalyticsService.name);

  constructor(
    @InjectModel(AD_DAILY_STATS_MODEL) private readonly stats: Model<AdDailyStatsDoc>,
    @InjectModel(AD_EVENT_MODEL) private readonly events: Model<AdEventDoc>,
    @InjectModel(AD_MODEL) private readonly ads: Model<AdDoc>,
    @InjectModel(AD_CAMPAIGN_MODEL) private readonly campaigns: Model<AdCampaignDoc>,
    @InjectModel(AD_PLACEMENT_MODEL) private readonly placements: Model<AdPlacementDoc>,
    private readonly txn: TransactionRunner,
  ) {}

  /* ---------------------------------------------------------------- reports */

  async overview(q: AdAnalyticsQuery, now = new Date()): Promise<AdAnalyticsOverview> {
    const [byStatus, scheduled, activeNow, totals, anyStats, anyEvents] = await Promise.all([
      this.ads.aggregate<{ _id: string; n: number }>([
        { $match: { deletedAt: null } },
        { $group: { _id: '$status', n: { $sum: 1 } } },
      ]),
      this.ads.countDocuments({
        deletedAt: null,
        status: { $in: ['APPROVED', 'ACTIVE'] },
        'schedule.startAt': { $gt: now },
      }),
      this.ads.countDocuments({ deletedAt: null, status: 'ACTIVE', 'schedule.startAt': { $lte: now } }),
      this.grouped(q, null),
      this.stats.exists({}),
      this.events.exists({}),
    ]);
    const count = (s: string) => byStatus.find((r) => r._id === s)?.n ?? 0;
    return {
      range: { from: q.from, to: q.to },
      ads: {
        total: byStatus.reduce((sum, r) => sum + r.n, 0),
        active: activeNow,
        paused: count('PAUSED'),
        scheduled,
        expired: count('EXPIRED'),
        pendingApproval: count('PENDING_APPROVAL'),
        draft: count('DRAFT'),
      },
      totals: metrics(totals.get('all') ?? { impressions: 0, clicks: 0 }),
      hasEvents: !!(anyStats || anyEvents),
    };
  }

  /** One point per day in the range, zeros included, so charts have a continuous axis. */
  async trends(q: AdAnalyticsQuery): Promise<AdTrendPoint[]> {
    const byDate = await this.grouped(q, 'date');
    const points: AdTrendPoint[] = [];
    for (let d = q.from; d <= q.to; d = addDays(d, 1))
      points.push({ date: d, ...metrics(byDate.get(d) ?? { impressions: 0, clicks: 0 }) });
    return points;
  }

  /** Per ad, most impressions first (then clicks). Includes deleted ads that had events. */
  async byAd(q: AdAnalyticsQuery): Promise<AdPerformanceRow[]> {
    const grouped = await this.grouped(q, 'adId');
    const ids = [...grouped.keys()].map((id) => new Types.ObjectId(id));
    const docs = await this.ads
      .find({ _id: { $in: ids } }, { adNo: 1, title: 1, status: 1, adType: 1, deletedAt: 1 })
      .lean<AdDoc[]>()
      .exec();
    const byId = new Map(docs.map((d) => [d._id.toHexString(), d]));
    return [...grouped.entries()]
      .map(([adId, c]) => {
        const ad = byId.get(adId);
        return {
          adId,
          adNo: ad?.adNo ?? '—',
          title: ad?.title ?? 'Unknown ad',
          status: !ad || ad.deletedAt ? ('DELETED' as const) : ad.status,
          adType: ad?.adType ?? 'IMAGE_BANNER',
          ...metrics(c),
        };
      })
      .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks || a.adNo.localeCompare(b.adNo));
  }

  /** Every placement, in registry order, zeros included. */
  async byPlacement(q: AdAnalyticsQuery): Promise<PlacementPerformanceRow[]> {
    const [grouped, docs] = await Promise.all([
      this.grouped(q, 'placementId'),
      this.placements.find({}, { placementId: 1, name: 1 }).lean<AdPlacementDoc[]>().exec(),
    ]);
    const names = new Map(docs.map((p) => [p.placementId, p.name]));
    return AD_PLACEMENT_REGISTRY.filter((p) => !q.placementId || p.placementId === q.placementId).map(
      (p) => ({
        placementId: p.placementId as AdPlacementId,
        name: names.get(p.placementId) ?? p.name,
        ...metrics(grouped.get(p.placementId) ?? { impressions: 0, clicks: 0 }),
      }),
    );
  }

  /** Campaigns with events in the range, most impressions first. */
  async byCampaign(q: AdAnalyticsQuery): Promise<CampaignPerformanceRow[]> {
    const grouped = await this.grouped(q, 'campaignId');
    grouped.delete('none');
    const ids = [...grouped.keys()].map((id) => new Types.ObjectId(id));
    const docs = await this.campaigns
      .find({ _id: { $in: ids } }, { campaignNo: 1, campaignName: 1, status: 1, deletedAt: 1 })
      .lean<AdCampaignDoc[]>()
      .exec();
    const byId = new Map(docs.map((d) => [d._id.toHexString(), d]));
    return [...grouped.entries()]
      .map(([campaignId, c]) => {
        const campaign = byId.get(campaignId);
        return {
          campaignId,
          campaignNo: campaign?.campaignNo ?? '—',
          campaignName: campaign?.campaignName ?? 'Unknown campaign',
          status: !campaign || campaign.deletedAt ? ('DELETED' as const) : campaign.status,
          ...metrics(c),
        };
      })
      .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks);
  }

  /* ---------------------------------------------------------------- export */

  /** CSV or Excel file of one report, built from the same queries as the screens. */
  async export(q: AdAnalyticsExportQuery): Promise<{ fileName: string; contentType: string; body: Buffer }> {
    const filters: Array<[string, string]> = [
      ['Report', q.report],
      ['From', q.from],
      ['To', q.to],
      ['Advertisement', q.adId ?? 'All'],
      ['Campaign', q.campaignId ?? 'All'],
      ['Placement', q.placementId ?? 'All'],
      ['Device', q.device ?? 'All'],
      ['Generated', new Date().toISOString()],
      ['CTR', 'clicks / impressions × 100'],
    ];
    const m = <T extends AdMetrics>(): ReportColumn<T>[] => [
      { header: 'Impressions', value: (r) => r.impressions, width: 13 },
      { header: 'Clicks', value: (r) => r.clicks, width: 10 },
      { header: 'CTR (%)', value: (r) => r.ctr, width: 10, numFmt: '0.00' },
    ];
    const file = async <T>(rows: T[], columns: ReportColumn<T>[], sheet: string) =>
      q.format === 'csv' ? toCsv(rows, columns) : toXlsx(sheet, rows, columns, filters);

    let body: Buffer;
    switch (q.report) {
      case 'daily':
        body = await file(
          await this.trends(q),
          [{ header: 'Date', value: (r) => r.date, width: 12 }, ...m<AdTrendPoint>()],
          'Daily',
        );
        break;
      case 'placements':
        body = await file(
          await this.byPlacement(q),
          [
            { header: 'Placement ID', value: (r) => r.placementId, width: 22 },
            { header: 'Name', value: (r) => r.name, width: 36 },
            ...m<PlacementPerformanceRow>(),
          ],
          'Placements',
        );
        break;
      case 'campaigns':
        body = await file(
          await this.byCampaign(q),
          [
            { header: 'Campaign number', value: (r) => r.campaignNo, width: 16 },
            { header: 'Name', value: (r) => r.campaignName, width: 36 },
            { header: 'Status', value: (r) => r.status, width: 12 },
            ...m<CampaignPerformanceRow>(),
          ],
          'Campaigns',
        );
        break;
      default:
        body = await file(
          await this.byAd(q),
          [
            { header: 'Ad number', value: (r) => r.adNo, width: 12 },
            { header: 'Title', value: (r) => r.title, width: 40 },
            { header: 'Format', value: (r) => r.adType, width: 14 },
            { header: 'Status', value: (r) => r.status, width: 18 },
            ...m<AdPerformanceRow>(),
          ],
          'Advertisements',
        );
    }
    return {
      fileName: `ad-report-${q.report}-${q.from}-to-${q.to}.${q.format}`,
      contentType:
        q.format === 'csv'
          ? 'text/csv; charset=utf-8'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      body,
    };
  }

  /* ---------------------------------------------------------------- roll-up */

  /**
   * Adds raw events to `ad_daily_stats` and marks them aggregated, in one transaction per batch, so
   * a crash or a second worker can never count an event twice. Safe to run at any time.
   */
  async rollup(): Promise<{ events: number }> {
    let total = 0;
    for (;;) {
      const batch = await this.events
        .find({ aggregated: false }, { _id: 1 })
        .sort({ _id: 1 })
        .limit(ROLLUP_BATCH)
        .lean<Array<{ _id: Types.ObjectId }>>()
        .exec();
      if (batch.length === 0) break;
      const ids = batch.map((e) => e._id);
      const counted = await this.txn.run(async (session) => {
        const rows = await this.events
          .aggregate<{
            _id: {
              date: string;
              adId: Types.ObjectId;
              placementId: string;
              device: string;
              campaignId: Types.ObjectId | null;
            };
            impressions: number;
            clicks: number;
          }>([
            { $match: { _id: { $in: ids }, aggregated: false } },
            {
              $group: {
                _id: {
                  date: '$eventDate',
                  adId: '$adId',
                  placementId: '$placementId',
                  device: '$device',
                  campaignId: '$campaignId',
                },
                impressions: { $sum: { $cond: [{ $eq: ['$type', 'IMPRESSION'] }, 1, 0] } },
                clicks: { $sum: { $cond: [{ $eq: ['$type', 'CLICK'] }, 1, 0] } },
              },
            },
          ])
          .session(session);
        if (rows.length > 0)
          await this.stats.bulkWrite(
            rows.map((r) => ({
              updateOne: {
                filter: {
                  date: r._id.date,
                  adId: r._id.adId,
                  placementId: r._id.placementId,
                  device: r._id.device,
                },
                update: {
                  $inc: { impressions: r.impressions, clicks: r.clicks },
                  $set: { campaignId: r._id.campaignId ?? null },
                },
                upsert: true,
              },
            })),
            { session },
          );
        const res = await this.events.updateMany(
          { _id: { $in: ids }, aggregated: false },
          { $set: { aggregated: true } },
          { session },
        );
        return res.modifiedCount;
      });
      total += counted;
      if (batch.length < ROLLUP_BATCH) break;
    }
    if (total > 0) this.logger.log(`Rolled up ${total} ad event(s)`);
    return { events: total };
  }

  /* ---------------------------------------------------------------- query core */

  /**
   * Impressions and clicks grouped by one dimension (or all together when `key` is null), from
   * daily stats plus not-yet-rolled-up raw events matching the same filters.
   */
  private async grouped(q: AdAnalyticsQuery, key: GroupKey): Promise<Map<string, Counts>> {
    const statsMatch: FilterQuery<AdDailyStatsDoc> = { date: { $gte: q.from, $lte: q.to } };
    const eventsMatch: FilterQuery<AdEventDoc> = {
      aggregated: false,
      eventDate: { $gte: q.from, $lte: q.to },
    };
    for (const m of [statsMatch, eventsMatch] as Array<Record<string, unknown>>) {
      if (q.adId) m.adId = new Types.ObjectId(q.adId);
      if (q.campaignId) m.campaignId = new Types.ObjectId(q.campaignId);
      if (q.placementId) m.placementId = q.placementId;
      if (q.device) m.device = q.device;
    }
    const field =
      key === null
        ? null
        : key === 'date'
          ? { stats: '$date', events: '$eventDate' }
          : { stats: `$${key}`, events: `$${key}` };
    const statsPipeline: PipelineStage[] = [
      { $match: statsMatch },
      {
        $group: {
          _id: field ? field.stats : 'all',
          impressions: { $sum: '$impressions' },
          clicks: { $sum: '$clicks' },
        },
      },
    ];
    const eventsPipeline: PipelineStage[] = [
      { $match: eventsMatch },
      {
        $group: {
          _id: field ? field.events : 'all',
          impressions: { $sum: { $cond: [{ $eq: ['$type', 'IMPRESSION'] }, 1, 0] } },
          clicks: { $sum: { $cond: [{ $eq: ['$type', 'CLICK'] }, 1, 0] } },
        },
      },
    ];
    const [fromStats, fromEvents] = await Promise.all([
      this.stats.aggregate<{ _id: unknown; impressions: number; clicks: number }>(statsPipeline),
      this.events.aggregate<{ _id: unknown; impressions: number; clicks: number }>(eventsPipeline),
    ]);
    const out = new Map<string, Counts>();
    for (const row of [...fromStats, ...fromEvents]) {
      const id =
        row._id === null || row._id === undefined
          ? 'none'
          : row._id instanceof Types.ObjectId
            ? row._id.toHexString()
            : String(row._id);
      const prev = out.get(id) ?? { impressions: 0, clicks: 0 };
      out.set(id, { impressions: prev.impressions + row.impressions, clicks: prev.clicks + row.clicks });
    }
    return out;
  }
}
