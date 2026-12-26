import type { ServedAdView } from '@bijliwala/contracts';
import { todayIn } from '../../src/core/database/query';
import { AdsModule } from '../../src/modules/ads/ads.module';
import { AdAnalyticsService } from '../../src/modules/ads/analytics.service';
import { deriveTrackingKey, signToken, verifyToken } from '../../src/modules/ads/domain/tokens';
import { AdTrackingService, type TrackingRequest } from '../../src/modules/ads/tracking.service';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { adBody, BROWSER, uploadCreative } from '../support/ads-helpers';
import { adminSignIn, seedAdmin } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/** Counting ad views and clicks (SRS FR-ADD-03, FR-ADD-04, FR-ADM-05), through the public endpoints. */
describe('Advertisements: view and click counting', () => {
  let t: TestApp;
  let superToken: string;
  let adId: string;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const events = () => t.connection.collection('ad_events');
  const count = (type: 'IMPRESSION' | 'CLICK') => events().countDocuments({ type });

  async function serveAd(): Promise<ServedAdView> {
    const res = await t
      .http()
      .get('/api/v1/public/ads/AD_HOME_TOP')
      .query({ page: 'home', device: 'MOBILE' })
      .expect(200);
    return res.body.data.ads[0] as ServedAdView;
  }
  /** `trust proxy` is on, so X-Forwarded-For sets the visitor's address. */
  const view = (token: string, ip = '203.0.113.1', ua = BROWSER) =>
    t
      .http()
      .post('/api/v1/public/ads/impression')
      .set('User-Agent', ua)
      .set('X-Forwarded-For', ip)
      .send({ token });
  const click = (url: string, ip = '203.0.113.1', ua = BROWSER) =>
    t.http().get(url).set('User-Agent', ua).set('X-Forwarded-For', ip).expect(302);
  const setting = (key: string, value: number) =>
    t.http().put(`/api/v1/admin/ad-settings/${key}`).set(bearer(superToken)).send({ value }).expect(200);
  const payloadOf = (ad: ServedAdView) => {
    const result = verifyToken(
      ad.clickUrl.split('/').pop()!,
      deriveTrackingKey(process.env.HASH_PEPPER!),
      'c',
    );
    if (!result.ok) throw new Error('bad token');
    return result.payload;
  };
  const visitor = (ip: string): TrackingRequest => ({
    method: 'GET',
    ip,
    headers: { 'user-agent': BROWSER },
  });

  beforeAll(async () => {
    t = await createTestApp({ realAuth: true, imports: [UsersModule, AuthModule, AdsModule] });
    superToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['SUPER_ADMIN']));
    const assetId = await uploadCreative(t, superToken);
    const created = await t
      .http()
      .post('/api/v1/admin/ads')
      .set(bearer(superToken))
      .send(adBody(assetId))
      .expect(201);
    adId = created.body.data.id;
    for (const action of ['submit', 'approve', 'activate'])
      await t
        .http()
        .patch(`/api/v1/admin/ads/${adId}/status`)
        .set(bearer(superToken))
        .send({ action })
        .expect(200);
  });

  beforeEach(async () => {
    await t.redis.flushall();
    await events().deleteMany({});
    await t.connection.collection('ad_daily_stats').deleteMany({});
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await t?.close();
  });

  it('stores one view per served ad, without personal data', async () => {
    const ad = await serveAd();
    await Promise.all([1, 2, 3].map(() => view(ad.impressionToken).expect(204)));
    const docs = await events().find().toArray();
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({
      type: 'IMPRESSION',
      placementId: 'AD_HOME_TOP',
      page: 'home',
      device: 'MOBILE',
      campaignId: null,
      eventDate: todayIn('Asia/Kolkata'),
      aggregated: false,
    });
    expect(String(docs[0]!.adId)).toBe(adId);
    expect(JSON.stringify(docs[0])).not.toMatch(/203\.0\.113|Mozilla/);
  });

  it('counts once even on a database without the eventId index (production does not auto-create it)', async () => {
    await events().dropIndex('eventId_1');
    try {
      const ad = await serveAd();
      await Promise.all([1, 2, 3].map(() => view(ad.impressionToken).expect(204)));
      expect(await count('IMPRESSION')).toBe(1);
    } finally {
      await events().createIndex({ eventId: 1 }, { unique: true });
    }
  });

  it('counts a click, sends the visitor on, and ignores a double click', async () => {
    const ad = await serveAd();
    const res = await click(ad.clickUrl);
    expect(res.headers.location).toBe('https://example.com/offer');
    await click(ad.clickUrl);
    await click(ad.clickUrl, '203.0.113.2'); // same served ad, inside the 30-second window
    expect(await count('CLICK')).toBe(1);
  });

  it('counts repeat clicks from one connection once per 30 minutes; other visitors still count', async () => {
    await click((await serveAd()).clickUrl);
    await click((await serveAd()).clickUrl);
    expect(await count('CLICK')).toBe(1);
    await click((await serveAd()).clickUrl, '203.0.113.2');
    expect(await count('CLICK')).toBe(2);
  });

  it('applies the click window across a time-bucket boundary', async () => {
    const tracking = t.app.get(AdTrackingService);
    const payload = payloadOf(await serveAd());
    const boundary = Math.ceil(Date.now() / 30_000) * 30_000;
    const at = (ms: number) => new Date(boundary + ms);
    expect(await tracking.recordClick(payload, visitor('198.51.100.1'), at(-1000))).toBe(true);
    expect(await tracking.recordClick(payload, visitor('198.51.100.2'), at(1000))).toBe(false);
    expect(await tracking.recordClick(payload, visitor('198.51.100.3'), at(29_500))).toBe(true);
  });

  it('ignores robots, HEAD requests, prefetches and requests without a browser, but still redirects', async () => {
    const ad = await serveAd();
    const bot = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    await view(ad.impressionToken, '203.0.113.1', bot).expect(204);
    expect((await click(ad.clickUrl, '203.0.113.1', bot)).headers.location).toBe('https://example.com/offer');
    await t.http().head(ad.clickUrl).set('User-Agent', BROWSER).expect(302);
    await t.http().get(ad.clickUrl).set('User-Agent', BROWSER).set('Sec-Purpose', 'prefetch').expect(302);
    await t.http().get(ad.clickUrl).expect(302);
    expect(await events().countDocuments()).toBe(0);
  });

  it('ignores forged, swapped and expired tokens', async () => {
    const ad = await serveAd();
    const clickToken = ad.clickUrl.split('/').pop()!;
    await view(`${ad.impressionToken.split('.')[0]}.AAAA`).expect(204);
    await view(clickToken).expect(204);
    await view('short').expect(400);
    const key = deriveTrackingKey(process.env.HASH_PEPPER!);
    const old = { ...payloadOf(ad), x: Math.floor(Date.now() / 1000) - 10 };
    await view(signToken({ ...old, t: 'i' }, key)).expect(204);
    const res = await click(`/api/v1/public/ads/click/${signToken(old, key)}`);
    expect(res.headers.location).toBe('https://example.com/offer'); // the visitor still arrives
    expect(await events().countDocuments()).toBe(0);
  });

  it('caps views per visitor and hour, and follows the setting', async () => {
    await setting('ads.maxViewsPerVisitorPerHour', 2);
    try {
      for (let i = 0; i < 4; i += 1) await view((await serveAd()).impressionToken).expect(204);
      expect(await count('IMPRESSION')).toBe(2);
      await view((await serveAd()).impressionToken, '203.0.113.9').expect(204);
      expect(await count('IMPRESSION')).toBe(3);
    } finally {
      await setting('ads.maxViewsPerVisitorPerHour', 20);
    }
  });

  it('keeps the visitor limits when Redis is down', async () => {
    jest.spyOn(t.redis, 'set').mockRejectedValue(new Error('down'));
    await click((await serveAd()).clickUrl, '203.0.113.50');
    await click((await serveAd()).clickUrl, '203.0.113.50');
    expect(await count('CLICK')).toBe(1);
  });

  it('never blocks the visitor when recording fails', async () => {
    jest.spyOn(AdTrackingService.prototype, 'recordClick').mockRejectedValue(new Error('database down'));
    jest.spyOn(AdTrackingService.prototype, 'recordImpression').mockRejectedValue(new Error('database down'));
    const ad = await serveAd();
    await view(ad.impressionToken).expect(204);
    expect((await click(ad.clickUrl)).headers.location).toBe('https://example.com/offer');
  });

  it('reaches the reports, before and after the roll-up', async () => {
    const ad = await serveAd();
    await view(ad.impressionToken).expect(204);
    await view((await serveAd()).impressionToken).expect(204);
    await click(ad.clickUrl);
    const today = todayIn('Asia/Kolkata');
    const totals = async () =>
      (
        await t
          .http()
          .get('/api/v1/admin/ad-analytics/overview')
          .query({ from: today, to: today, adId })
          .set(bearer(superToken))
          .expect(200)
      ).body.data.totals;
    expect(await totals()).toEqual({ impressions: 2, clicks: 1, ctr: 50 });
    expect((await t.app.get(AdAnalyticsService).rollup()).events).toBe(3);
    expect(await totals()).toEqual({ impressions: 2, clicks: 1, ctr: 50 });
    // Sending the same token again after the roll-up still adds nothing.
    await view(ad.impressionToken).expect(204);
    expect(await totals()).toEqual({ impressions: 2, clicks: 1, ctr: 50 });
  });
});
