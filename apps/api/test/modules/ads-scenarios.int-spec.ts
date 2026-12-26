import { Types } from 'mongoose';
import type { ServedPlacementView } from '@bijliwala/contracts';
import { AdsModule } from '../../src/modules/ads/ads.module';
import { AdsService } from '../../src/modules/ads/ads.service';
import { AdServingCache } from '../../src/modules/ads/serving-cache';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { todayIn } from '../../src/core/database/query';
import { pngHeader } from '../support/ad-images';
import { BROWSER } from '../support/ads-helpers';
import { adminSignIn, seedAdmin } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/**
 * The brief's integration scenarios (§20), in order, through HTTP with real roles and sign-in.
 * See docs/ad-management/testing.md.
 */
describe('Advertisement Management: end-to-end scenarios', () => {
  let t: TestApp;
  let superToken: string;
  let adminToken: string;
  let analystToken: string;
  let assetId: string;
  let adId: string;
  let served: ServedPlacementView;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    t = await createTestApp({ realAuth: true, imports: [UsersModule, AuthModule, AdsModule] });
    superToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['SUPER_ADMIN']));
    adminToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['AD_ADMIN']));
    analystToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['AD_ANALYST']));
  });

  beforeEach(async () => {
    await t.redis.flushall();
  });

  afterAll(async () => {
    await t?.close();
  });

  it('1. Admin creates an advertisement (draft, needs an image first)', async () => {
    const res = await t
      .http()
      .post('/api/v1/admin/ads')
      .set(bearer(adminToken))
      .send({
        title: 'Monsoon cable offer',
        adType: 'IMAGE_BANNER',
        creative: { assetId: new Types.ObjectId().toHexString(), altText: 'Cable drums' },
        destinationUrl: 'https://shop.example.com/cables',
        placementIds: ['AD_FOOTER'],
        schedule: {
          startAt: new Date(Date.now() - 60_000).toISOString(),
          endAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      })
      .expect(422);
    expect(res.body.error.code).toBe('AD_INVALID_CREATIVE'); // an ad cannot exist without a checked image
  });

  it('2. Admin uploads the creative', async () => {
    const bytes = pngHeader(970, 250);
    const intent = await t
      .http()
      .post('/api/v1/admin/ad-assets/upload-intent')
      .set(bearer(adminToken))
      .send({ fileName: 'monsoon.png', mimeType: 'image/png', sizeBytes: bytes.length })
      .expect(201);
    await t.http().put(intent.body.data.uploadUrl).set(intent.body.data.headers).send(bytes).expect(200);
    const done = await t
      .http()
      .post(`/api/v1/admin/ad-assets/${intent.body.data.asset.id}/complete`)
      .set(bearer(adminToken))
      .expect(200);
    expect(done.body.data).toMatchObject({ status: 'READY', width: 970, height: 250 });
    assetId = done.body.data.id;

    const created = await t
      .http()
      .post('/api/v1/admin/ads')
      .set(bearer(adminToken))
      .send({
        title: 'Monsoon cable offer',
        adType: 'IMAGE_BANNER',
        creative: { assetId, altText: 'Cable drums' },
        destinationUrl: 'https://shop.example.com/cables',
        placementIds: ['AD_FOOTER'],
        schedule: {
          startAt: new Date(Date.now() - 60_000).toISOString(),
          endAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      })
      .expect(201);
    adId = created.body.data.id;
    expect(created.body.data.status).toBe('DRAFT');
  });

  it('3. Admin assigns the advertisement to a homepage placement', async () => {
    const current = (await t.http().get(`/api/v1/admin/ads/${adId}`).set(bearer(adminToken))).body.data;
    const res = await t
      .http()
      .put(`/api/v1/admin/ads/${adId}`)
      .set(bearer(adminToken))
      .set('If-Match', String(current.version))
      .send({
        title: current.title,
        adType: current.adType,
        creative: { assetId, altText: current.creative.altText },
        destinationUrl: current.destinationUrl,
        placementIds: ['AD_HOME_TOP'],
        schedule: current.schedule,
      })
      .expect(200);
    expect(res.body.data.placementIds).toEqual(['AD_HOME_TOP']);
  });

  it('4. Admin activates the advertisement (after Super Admin approval)', async () => {
    const act = (action: string, token: string) =>
      t.http().patch(`/api/v1/admin/ads/${adId}/status`).set(bearer(token)).send({ action });
    await act('activate', adminToken).expect(422); // not approved yet
    await act('submit', adminToken).expect(200);
    await act('approve', adminToken).expect(403); // the Advertising Admin cannot approve
    await act('approve', superToken).expect(200);
    const res = await act('activate', adminToken).expect(200);
    expect(res.body.data).toMatchObject({ status: 'ACTIVE', approvalStatus: 'APPROVED' });
  });

  it('5. Visitor opens the homepage: the page asks for its placement', async () => {
    const res = await t
      .http()
      .get('/api/v1/public/ads/AD_HOME_TOP')
      .query({ page: 'home', device: 'DESKTOP', lang: 'en-IN' })
      .expect(200);
    served = res.body.data;
  });

  it('6. The advertisement appears', async () => {
    expect(served.ads).toHaveLength(1);
    expect(served.ads[0]).toMatchObject({ adId, image: { altText: 'Cable drums', width: 970, height: 250 } });
    await t.http().get(served.ads[0]!.image.url).expect(200);
  });

  it('7. Impression is recorded', async () => {
    await t
      .http()
      .post('/api/v1/public/ads/impression')
      .set('User-Agent', BROWSER)
      .send({ token: served.ads[0]!.impressionToken })
      .expect(204);
    expect(await t.connection.collection('ad_events').countDocuments({ type: 'IMPRESSION' })).toBe(1);
  });

  it('8–9. Visitor clicks and is redirected to the advertiser', async () => {
    const res = await t.http().get(served.ads[0]!.clickUrl).set('User-Agent', BROWSER).expect(302);
    expect(res.headers.location).toBe('https://shop.example.com/cables');
  });

  it('9. Click event is recorded and both show in the reports', async () => {
    const today = todayIn('Asia/Kolkata');
    const res = await t
      .http()
      .get('/api/v1/admin/ad-analytics/overview')
      .query({ from: today, to: today, adId })
      .set(bearer(analystToken))
      .expect(200);
    expect(res.body.data).toMatchObject({ totals: { impressions: 1, clicks: 1, ctr: 100 }, hasEvents: true });
  });

  it('10. Advertisement expires and is no longer displayed', async () => {
    const tomorrow = new Date(Date.now() + 2 * 86_400_000);
    expect(await t.app.get(AdsService).expireDue(tomorrow)).toBe(1);
    const ad = await t.http().get(`/api/v1/admin/ads/${adId}`).set(bearer(analystToken)).expect(200);
    expect(ad.body.data.status).toBe('EXPIRED');
    const res = await t
      .http()
      .get('/api/v1/public/ads/AD_HOME_TOP')
      .query({ page: 'home', device: 'DESKTOP' })
      .expect(200);
    expect(res.body.data.ads).toEqual([]);
  });

  it('11. Analyst can view reports but cannot modify advertisements', async () => {
    const q = { from: '2026-11-01', to: '2026-11-30' };
    await t.http().get('/api/v1/admin/ad-analytics/overview').query(q).set(bearer(analystToken)).expect(200);
    await t.http().get('/api/v1/admin/ad-analytics/trends').query(q).set(bearer(analystToken)).expect(200);
    await t.http().get('/api/v1/admin/ad-analytics/ads').query(q).set(bearer(analystToken)).expect(200);
    await t.http().get('/api/v1/admin/ads').set(bearer(analystToken)).expect(200);

    const current = (await t.http().get(`/api/v1/admin/ads/${adId}`).set(bearer(analystToken))).body.data;
    await t
      .http()
      .put(`/api/v1/admin/ads/${adId}`)
      .set(bearer(analystToken))
      .send({ ...current, placementIds: ['AD_FOOTER'] })
      .expect(403);
    await t.http().delete(`/api/v1/admin/ads/${adId}`).set(bearer(analystToken)).expect(403);
    await t
      .http()
      .patch(`/api/v1/admin/ads/${adId}/status`)
      .set(bearer(analystToken))
      .send({ action: 'submit' })
      .expect(403);
    await t
      .http()
      .post('/api/v1/admin/ad-campaigns')
      .set(bearer(analystToken))
      .send({ campaignName: 'X', startDate: q.from, endDate: q.to })
      .expect(403);
    await t
      .http()
      .put('/api/v1/admin/ad-settings/ads.approvalRequired')
      .set(bearer(analystToken))
      .send({ value: false })
      .expect(403);
  });

  it('12. The site keeps working when the advertisement service fails', async () => {
    const spy = jest
      .spyOn(AdServingCache.prototype, 'get')
      .mockRejectedValue(new Error('database unavailable'));
    try {
      const res = await t
        .http()
        .get('/api/v1/public/ads/AD_HOME_TOP')
        .query({ page: 'home', device: 'DESKTOP' });
      expect(res.status).toBe(500);
      expect(res.body).toMatchObject({ success: false, error: { code: 'INTERNAL_ERROR' } });
      expect(JSON.stringify(res.body)).not.toContain('database unavailable'); // no internals leaked
      // The rest of the API is unaffected, and a click still lands somewhere.
      await t.http().get('/health/live').expect(200);
      await t.http().get('/api/v1/public/ads/click/garbage').expect(302);
    } finally {
      spy.mockRestore();
    }
    // The web side of this scenario (the page renders, slots disappear) is covered in
    // apps/web/src/components/ads/advertisement.test.tsx.
  });

  describe('optimisation check: serving under load', () => {
    it('serves from the cache with low latency across 300 live ads', async () => {
      const now = Date.now();
      const docs = Array.from({ length: 300 }, (_, i) => ({
        adNo: `PERF-${i}`,
        title: `Perf ${i}`,
        adType: 'IMAGE_BANNER',
        creative: {
          assetId: new Types.ObjectId(assetId),
          altText: 'x',
          width: 970,
          height: 250,
          fileSize: 33,
          mimeType: 'image/png',
        },
        destinationUrl: 'https://example.com',
        placementIds: ['AD_FOOTER', 'AD_HOME_TOP'],
        campaignId: null,
        targeting:
          i % 3 === 0
            ? {
                operator: 'AND',
                conditions: [{ field: 'deviceType', operator: 'IN', value: ['MOBILE'] }],
                groups: [],
              }
            : null,
        schedule: { startAt: new Date(now - 86_400_000), endAt: new Date(now + 86_400_000) },
        priority: i % 100,
        rotationWeight: 1,
        status: 'ACTIVE',
        approvalStatus: 'APPROVED',
        createdBy: new Types.ObjectId(),
        deletedAt: null,
        version: 0,
        createdAt: new Date(now - i * 1000),
        updatedAt: new Date(now),
      }));
      await t.connection.collection('ad_advertisements').insertMany(docs);
      await t.app.get(AdServingCache).invalidate();

      const times: number[] = [];
      for (let i = 0; i < 200; i += 1) {
        const started = process.hrtime.bigint();
        const res = await t
          .http()
          .get('/api/v1/public/ads/AD_FOOTER')
          .query({ page: i % 2 ? 'home' : 'other', device: i % 2 ? 'MOBILE' : 'DESKTOP' })
          .expect(200);
        times.push(Number(process.hrtime.bigint() - started) / 1e6);
        expect(res.body.data.ads).toHaveLength(1);
      }
      times.sort((a, b) => a - b);
      const p50 = times[Math.floor(times.length * 0.5)]!;
      const p95 = times[Math.floor(times.length * 0.95)]!;
      // Recorded in docs/ad-management/testing.md. Generous bound: this is a regression tripwire,
      // not a benchmark (in-memory MongoDB on a developer machine, full HTTP stack).
      // eslint-disable-next-line no-console
      console.log(
        `serve latency over 200 requests, 300 live ads: p50 ${p50.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms`,
      );
      expect(p95).toBeLessThan(250);
    });
  });
});
