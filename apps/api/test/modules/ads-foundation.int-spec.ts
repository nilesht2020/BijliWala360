import { getModelToken } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AD_PLACEMENT_IDS } from '@bijliwala/contracts';
import { AdsModule } from '../../src/modules/ads/ads.module';
import { AdPlacementsService } from '../../src/modules/ads/placements.service';
import {
  AD_DAILY_STATS_MODEL,
  AD_EVENT_MODEL,
  AD_MODEL,
  AD_PLACEMENT_MODEL,
  type AdDailyStatsDoc,
  type AdEventDoc,
  type AdPlacementDoc,
} from '../../src/modules/ads/schemas';
import { createTestApp, type TestApp } from '../setup/harness';

describe('Ads module foundation (Phase 2)', () => {
  let t: TestApp;
  let placements: Model<AdPlacementDoc>;

  beforeAll(async () => {
    t = await createTestApp({ imports: [AdsModule] });
    placements = t.app.get(getModelToken(AD_PLACEMENT_MODEL));
  });

  afterAll(async () => {
    await t?.close();
  });

  it('seeds one placement per registry entry on start-up', async () => {
    const docs = await placements.find().lean<AdPlacementDoc[]>();
    expect(docs.map((d) => d.placementId).sort()).toEqual([...AD_PLACEMENT_IDS].sort());
    const sticky = docs.find((d) => d.placementId === 'AD_MOBILE_STICKY');
    expect(sticky).toMatchObject({ status: 'ACTIVE', supportedDevices: ['MOBILE'], maxAds: 1 });
  });

  it('re-seeding keeps admin settings but refreshes code-owned fields', async () => {
    await placements.updateOne(
      { placementId: 'AD_HOME_TOP' },
      { $set: { name: 'Renamed by admin', maxAds: 3, status: 'INACTIVE', location: 'stale' } },
    );
    await t.app.get(AdPlacementsService).seedRegistry();

    const doc = await placements.findOne({ placementId: 'AD_HOME_TOP' }).lean<AdPlacementDoc>();
    expect(doc).toMatchObject({ name: 'Renamed by admin', maxAds: 3, status: 'INACTIVE' });
    expect(doc?.location).toBe('Home page, after the hero');
    expect(await placements.countDocuments()).toBe(AD_PLACEMENT_IDS.length);
  });

  it('lists placements in registry order', async () => {
    const list = await t.app.get(AdPlacementsService).list();
    expect(list.map((p) => p.placementId)).toEqual([...AD_PLACEMENT_IDS]);
  });

  it('rejects a duplicate tracking event id', async () => {
    const events: Model<AdEventDoc> = t.app.get(getModelToken(AD_EVENT_MODEL));
    const row = {
      eventId: 'evt-hash-1',
      type: 'IMPRESSION' as const,
      adId: new Types.ObjectId(),
      placementId: 'AD_HOME_TOP' as const,
      page: 'home' as const,
      device: 'MOBILE' as const,
      at: new Date(),
      eventDate: '2026-11-29',
      expiresAt: new Date(Date.now() + 86_400_000),
    };
    await events.create(row);
    await expect(events.create(row)).rejects.toMatchObject({ code: 11000 });
  });

  it('keeps one daily stats row per date, ad, placement and device', async () => {
    const stats: Model<AdDailyStatsDoc> = t.app.get(getModelToken(AD_DAILY_STATS_MODEL));
    const key = {
      date: '2026-11-29',
      adId: new Types.ObjectId(),
      placementId: 'AD_FOOTER',
      device: 'DESKTOP',
    };
    await stats.create({ ...key, impressions: 1 });
    await expect(stats.create({ ...key, impressions: 2 })).rejects.toMatchObject({ code: 11000 });
  });

  it('declares the serving, schedule and retention indexes', async () => {
    const adIndexes = await t.connection.collection('ad_advertisements').indexes();
    const keys = adIndexes.map((i) => JSON.stringify(i.key));
    expect(keys).toEqual(
      expect.arrayContaining([
        JSON.stringify({ status: 1, placementIds: 1, priority: -1 }),
        JSON.stringify({ 'schedule.startAt': 1 }),
        JSON.stringify({ 'schedule.endAt': 1 }),
      ]),
    );
    expect(t.app.get(getModelToken(AD_MODEL))).toBeDefined();

    const eventIndexes = await t.connection.collection('ad_events').indexes();
    const ttl = eventIndexes.find((i) => JSON.stringify(i.key) === JSON.stringify({ expiresAt: 1 }));
    expect(ttl?.expireAfterSeconds).toBe(0);
  });
});
