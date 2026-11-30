import ExcelJS from 'exceljs';
import { Types } from 'mongoose';
import { AdAnalyticsService } from '../../src/modules/ads/analytics.service';
import { AdsModule } from '../../src/modules/ads/ads.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { createAd } from '../support/ads-helpers';
import { adminSignIn, seedAdmin } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/**
 * Analytics (Phase 8). Tracking (Phase 7) is not built, so the events the reports read are inserted
 * here exactly as the tracking endpoints would store them. The reports themselves run for real.
 */
describe('Advertisements: analytics and reports', () => {
  let t: TestApp;
  let superToken: string;
  let adminToken: string;
  let analystToken: string;
  let opsToken: string;
  let adA: string;
  let adB: string;
  let campaignId: string;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const range = { from: '2026-11-01', to: '2026-11-07' };

  let seq = 0;
  async function events(
    adId: string,
    date: string,
    impressions: number,
    clicks: number,
    over: Record<string, unknown> = {},
  ): Promise<void> {
    const docs = [
      ...Array.from({ length: impressions }, () => 'IMPRESSION'),
      ...Array.from({ length: clicks }, () => 'CLICK'),
    ].map((type) => ({
      eventId: `evt-${(seq += 1)}`,
      type,
      adId: new Types.ObjectId(adId),
      placementId: 'AD_HOME_TOP',
      campaignId: null,
      page: 'home',
      device: 'DESKTOP',
      at: new Date(`${date}T06:00:00Z`),
      eventDate: date,
      aggregated: false,
      expiresAt: new Date(Date.now() + 90 * 86_400_000),
      ...over,
    }));
    if (docs.length) await t.connection.collection('ad_events').insertMany(docs);
  }

  const get = (path: string, token: string, query: Record<string, string> = {}) =>
    t
      .http()
      .get(`/api/v1/admin/ad-analytics/${path}`)
      .set(bearer(token))
      .query({ ...range, ...query });

  beforeAll(async () => {
    t = await createTestApp({ realAuth: true, imports: [UsersModule, AuthModule, AdsModule] });
    superToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['SUPER_ADMIN']));
    adminToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['AD_ADMIN']));
    analystToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['AD_ANALYST']));
    opsToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['OPS_ADMIN']));

    const campaign = await t
      .http()
      .post('/api/v1/admin/ad-campaigns')
      .set(bearer(adminToken))
      .send({ campaignName: 'Monsoon', startDate: '2026-11-01', endDate: '2026-11-30' })
      .expect(201);
    campaignId = campaign.body.data.id;
    adA = (await createAd(t, adminToken, { title: 'Cables' })).id;
    adB = (await createAd(t, adminToken, { title: 'Pumps', placementIds: ['AD_FOOTER'] })).id;

    // Ad A: 2 days on the home page (desktop) + mobile footer traffic in the campaign.
    await events(adA, '2026-11-02', 100, 4);
    await events(adA, '2026-11-03', 50, 1);
    await events(adA, '2026-11-03', 20, 2, {
      placementId: 'AD_FOOTER',
      device: 'MOBILE',
      campaignId: new Types.ObjectId(campaignId),
    });
    // Ad B: fewer impressions, inside the range; plus one event outside it.
    await events(adB, '2026-11-05', 30, 3, { placementId: 'AD_FOOTER' });
    await events(adB, '2026-10-31', 999, 99, { placementId: 'AD_FOOTER' });
  });

  beforeEach(async () => {
    await t.redis.flushall();
  });

  afterAll(async () => {
    await t?.close();
  });

  it('totals real events in the range, with CTR', async () => {
    const res = await get('overview', analystToken).expect(200);
    expect(res.body.data).toMatchObject({
      range,
      totals: { impressions: 200, clicks: 10, ctr: 5 },
      hasEvents: true,
      ads: { total: 2, draft: 2, active: 0, paused: 0, scheduled: 0, expired: 0, pendingApproval: 0 },
    });
  });

  it('returns a continuous daily series with zero days included', async () => {
    const res = await get('trends', analystToken).expect(200);
    expect(res.body.data).toHaveLength(7);
    expect(res.body.data[0]).toEqual({ date: '2026-11-01', impressions: 0, clicks: 0, ctr: 0 });
    expect(res.body.data[1]).toEqual({ date: '2026-11-02', impressions: 100, clicks: 4, ctr: 4 });
    expect(res.body.data[2]).toEqual({ date: '2026-11-03', impressions: 70, clicks: 3, ctr: 4.29 });
  });

  it('ranks ads, lists every placement and groups campaigns', async () => {
    const ads = (await get('ads', analystToken).expect(200)).body.data;
    expect(ads.map((a: { title: string }) => a.title)).toEqual(['Cables', 'Pumps']);
    expect(ads[0]).toMatchObject({ adId: adA, impressions: 170, clicks: 7, ctr: 4.12, status: 'DRAFT' });

    const placements = (await get('placements', analystToken).expect(200)).body.data;
    expect(placements).toHaveLength(7);
    expect(placements.find((p: { placementId: string }) => p.placementId === 'AD_FOOTER')).toMatchObject({
      impressions: 50,
      clicks: 5,
      ctr: 10,
    });
    expect(
      placements.find((p: { placementId: string }) => p.placementId === 'AD_MOBILE_STICKY').impressions,
    ).toBe(0);

    const campaigns = (await get('campaigns', analystToken).expect(200)).body.data;
    expect(campaigns).toEqual([
      expect.objectContaining({ campaignId, campaignName: 'Monsoon', impressions: 20, clicks: 2, ctr: 10 }),
    ]);
  });

  it('filters by ad, campaign, placement and device', async () => {
    const total = async (q: Record<string, string>) =>
      (await get('overview', analystToken, q).expect(200)).body.data.totals;
    expect(await total({ adId: adB })).toMatchObject({ impressions: 30, clicks: 3 });
    expect(await total({ campaignId })).toMatchObject({ impressions: 20, clicks: 2 });
    expect(await total({ placementId: 'AD_HOME_TOP' })).toMatchObject({ impressions: 150, clicks: 5 });
    expect(await total({ device: 'MOBILE' })).toMatchObject({ impressions: 20, clicks: 2 });
    expect(await total({ from: '2026-10-31', to: '2026-10-31' })).toMatchObject({
      impressions: 999,
      clicks: 99,
    });
  });

  it('rolls events up into daily stats exactly once, and reports stay the same', async () => {
    const before = (await get('trends', analystToken).expect(200)).body.data;
    const service = t.app.get(AdAnalyticsService);
    expect((await service.rollup()).events).toBe(1308);
    expect((await service.rollup()).events).toBe(0); // nothing counted twice
    expect(await t.connection.collection('ad_events').countDocuments({ aggregated: false })).toBe(0);
    const row = await t.connection
      .collection('ad_daily_stats')
      .findOne({ date: '2026-11-02', adId: new Types.ObjectId(adA) });
    expect(row).toMatchObject({ impressions: 100, clicks: 4, placementId: 'AD_HOME_TOP', device: 'DESKTOP' });
    expect((await get('trends', analystToken).expect(200)).body.data).toEqual(before);

    // New events after the roll-up are still counted (stats + raw).
    await events(adB, '2026-11-07', 10, 0, { placementId: 'AD_FOOTER' });
    const after = (await get('overview', analystToken).expect(200)).body.data.totals;
    expect(after).toMatchObject({ impressions: 210, clicks: 10 });
  });

  it('exports CSV and Excel files matching the screens', async () => {
    const csv = await get('export', adminToken, { report: 'ads', format: 'csv' }).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toBe(
      'attachment; filename="ad-report-ads-2026-11-01-to-2026-11-07.csv"',
    );
    const BOM = String.fromCharCode(0xfeff);
    const lines = csv.text.replace(BOM, '').trim().split('\r\n');
    expect(lines[0]).toBe('Ad number,Title,Format,Status,Impressions,Clicks,CTR (%)');
    expect(lines[1]).toMatch(/^AD-\d{6},Cables,IMAGE_BANNER,DRAFT,170,7,4.12$/);

    const xlsx = await get('export', superToken, { report: 'daily', format: 'xlsx' })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(xlsx.body as ArrayBuffer);
    const sheet = book.getWorksheet('Daily')!;
    expect(sheet.rowCount).toBe(8); // header + 7 days
    expect(sheet.getRow(3).values).toEqual([undefined, '2026-11-02', 100, 4, 4]);
  });

  it('enforces read and export permissions', async () => {
    await get('overview', opsToken).expect(403);
    await get('overview', analystToken).expect(200);
    await get('export', analystToken, { report: 'ads' }).expect(403); // export not granted by default
    await t.http().get('/api/v1/admin/ad-analytics/overview').query(range).expect(401);
  });

  it('validates the date range and filters', async () => {
    const backwards = await get('overview', analystToken, { from: '2026-11-07', to: '2026-11-01' }).expect(
      400,
    );
    expect(backwards.body.error.code).toBe('VALIDATION_FAILED');
    await get('overview', analystToken, { from: '2025-01-01', to: '2026-11-01' }).expect(400);
    await get('overview', analystToken, { placementId: 'AD_HEADER' }).expect(400);
    await get('export', adminToken, { format: 'pdf' }).expect(400);
  });
});
