import type { ServedPlacementView } from '@bijliwala/contracts';
import { AdsModule } from '../../src/modules/ads/ads.module';
import { AdsService } from '../../src/modules/ads/ads.service';
import { deriveTrackingKey, verifyToken } from '../../src/modules/ads/domain/tokens';
import { AdServingCache } from '../../src/modules/ads/serving-cache';
import { AdServingService } from '../../src/modules/ads/serving.service';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { pngHeader } from '../support/ad-images';
import { adBody, uploadCreative } from '../support/ads-helpers';
import { adminSignIn, seedAdmin } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/**
 * Public ad serving (Phase 6). Covers the brief's scenarios 3–6 and 10: an admin assigns an ad to a
 * homepage placement and activates it, a visitor's page asks for the placement and gets it, it
 * disappears when it expires; plus every eligibility rule and the click redirect.
 */
describe('Advertisements: public serving', () => {
  let t: TestApp;
  let superToken: string;
  let adminToken: string;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

  /** Creates, submits, approves (Super Admin) and activates an ad. */
  async function liveAd(over: Record<string, unknown> = {}): Promise<string> {
    const assetId = await uploadCreative(t, adminToken, pngHeader(970, 250));
    const created = await t
      .http()
      .post('/api/v1/admin/ads')
      .set(bearer(adminToken))
      .send(adBody(assetId, over))
      .expect(201);
    const id = created.body.data.id as string;
    const act = (action: string, token: string) =>
      t.http().patch(`/api/v1/admin/ads/${id}/status`).set(bearer(token)).send({ action }).expect(200);
    await act('submit', adminToken);
    await act('approve', superToken);
    await act('activate', adminToken);
    return id;
  }

  async function serve(
    placementId: string,
    query: Record<string, string> = {},
  ): Promise<ServedPlacementView> {
    const res = await t
      .http()
      .get(`/api/v1/public/ads/${placementId}`)
      .query({ page: 'home', device: 'DESKTOP', ...query })
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    return res.body.data as ServedPlacementView;
  }
  const servedIds = async (placementId: string, query: Record<string, string> = {}) =>
    (await serve(placementId, query)).ads.map((a) => a.adId);

  beforeAll(async () => {
    t = await createTestApp({ realAuth: true, imports: [UsersModule, AuthModule, AdsModule] });
    superToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['SUPER_ADMIN']));
    adminToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['AD_ADMIN']));
  });

  beforeEach(async () => {
    await t.redis.flushall();
    // Each test starts with nothing live, so ads from earlier tests do not compete.
    await t.connection
      .collection('ad_advertisements')
      .updateMany({ status: 'ACTIVE' }, { $set: { status: 'PAUSED' } });
    await t.connection.collection('ad_placements').updateMany({}, { $set: { status: 'ACTIVE' } });
    await t.app.get(AdServingCache).invalidate();
  });

  afterAll(async () => {
    await t?.close();
  });

  it('serves a live homepage ad to an anonymous visitor, with render data and tokens only', async () => {
    const id = await liveAd({ placementIds: ['AD_HOME_TOP'] });
    const res = await serve('AD_HOME_TOP');
    expect(res).toMatchObject({ placementId: 'AD_HOME_TOP', recommendedSize: { width: 970, height: 250 } });
    expect(res.ads).toHaveLength(1);
    const [ad] = res.ads;
    expect(ad).toMatchObject({
      adId: id,
      adType: 'IMAGE_BANNER',
      image: { altText: 'Cable drums', width: 970, height: 250 },
    });
    expect(JSON.stringify(res)).not.toContain('example.com'); // destination is never exposed
    expect(ad!.clickUrl).toMatch(/^\/api\/v1\/public\/ads\/click\//);
    await t.http().get(ad!.image.url).expect(200);

    const key = deriveTrackingKey(process.env.HASH_PEPPER!);
    expect(verifyToken(ad!.impressionToken, key, 'i')).toMatchObject({
      ok: true,
      payload: { a: id, p: 'AD_HOME_TOP', g: 'home', d: 'DESKTOP' },
    });
  });

  it('serves nothing for drafts, approved-but-inactive and paused ads', async () => {
    const assetId = await uploadCreative(t, adminToken);
    await t.http().post('/api/v1/admin/ads').set(bearer(adminToken)).send(adBody(assetId)).expect(201);
    expect(await servedIds('AD_HOME_TOP')).toEqual([]);

    const id = await liveAd();
    expect(await servedIds('AD_HOME_TOP')).toEqual([id]);
    await t
      .http()
      .patch(`/api/v1/admin/ads/${id}/status`)
      .set(bearer(adminToken))
      .send({ action: 'pause' })
      .expect(200);
    expect(await servedIds('AD_HOME_TOP')).toEqual([]); // cache invalidated immediately
  });

  it('only serves on the placement, page and device it is meant for', async () => {
    const id = await liveAd({ placementIds: ['AD_HOME_TOP'] });
    expect(await servedIds('AD_FOOTER')).toEqual([]);
    expect(await servedIds('AD_HOME_TOP', { page: 'category' })).toEqual([]);
    const sticky = await liveAd({ placementIds: ['AD_MOBILE_STICKY'] });
    expect(await servedIds('AD_MOBILE_STICKY', { device: 'DESKTOP' })).toEqual([]);
    expect(await servedIds('AD_MOBILE_STICKY', { device: 'MOBILE' })).toEqual([sticky]);
    expect(await servedIds('AD_HOME_TOP')).toEqual([id]);
  });

  it('serves nothing from a switched-off placement, and 404s an unknown one', async () => {
    await liveAd();
    await t
      .http()
      .patch('/api/v1/admin/ad-placements/AD_HOME_TOP/status')
      .set(bearer(superToken))
      .send({ status: 'INACTIVE' })
      .expect(200);
    expect(await servedIds('AD_HOME_TOP')).toEqual([]);
    await t.http().get('/api/v1/public/ads/AD_ARTICLE_TOP').expect(404);
    await t.http().get('/api/v1/public/ads/AD_HOME_TOP?device=SMART_TV').expect(400);
  });

  it('respects the schedule, and stops serving at the end date even before the expiry job runs', async () => {
    const future = await liveAd({ schedule: { startAt: days(2), endAt: days(10) } });
    expect(await servedIds('AD_HOME_TOP')).toEqual([]);

    const id = await liveAd({ schedule: { startAt: days(-1), endAt: days(1) } });
    expect(await servedIds('AD_HOME_TOP')).toEqual([id]);
    const serving = t.app.get(AdServingService);
    const later = await serving.serve(
      'AD_HOME_TOP',
      { page: 'home', device: 'DESKTOP' },
      new Date(Date.now() + 2 * 86_400_000),
    );
    expect(later.ads.map((a) => a.adId)).not.toContain(id);
    expect(later.ads.map((a) => a.adId)).toContain(future); // the future ad has started by then

    // Scenario 10: the job marks it EXPIRED and it is no longer served.
    await t.app.get(AdsService).expireDue(new Date(Date.now() + 2 * 86_400_000));
    const raw = await t.connection.collection('ad_advertisements').findOne({ status: 'EXPIRED' });
    expect(raw?._id.toHexString()).toBe(id);
    expect(await servedIds('AD_HOME_TOP')).not.toContain(id);
  });

  it('applies device, page-category and day targeting', async () => {
    const mobileOnly = await liveAd({
      placementIds: ['AD_CATEGORY_TOP'],
      targeting: {
        operator: 'AND',
        conditions: [{ field: 'deviceType', operator: 'IN', value: ['MOBILE'] }],
      },
    });
    const electrical = await liveAd({
      placementIds: ['AD_CATEGORY_TOP'],
      priority: 40,
      targeting: {
        operator: 'AND',
        conditions: [{ field: 'pageCategory', operator: 'IN', value: ['electrical'] }],
      },
    });
    const q = { page: 'category' };
    expect(await servedIds('AD_CATEGORY_TOP', { ...q, device: 'MOBILE', pageCategory: 'plumbing' })).toEqual([
      mobileOnly,
    ]);
    expect(
      await servedIds('AD_CATEGORY_TOP', { ...q, device: 'DESKTOP', pageCategory: 'electrical' }),
    ).toEqual([electrical]);
    expect(await servedIds('AD_CATEGORY_TOP', { ...q, device: 'DESKTOP', pageCategory: 'hvac' })).toEqual([]);
  });

  it('serves campaign ads only while the campaign is active', async () => {
    const campaign = await t
      .http()
      .post('/api/v1/admin/ad-campaigns')
      .set(bearer(adminToken))
      .send({ campaignName: 'Diwali', startDate: days(-1).slice(0, 10), endDate: days(5).slice(0, 10) })
      .expect(201);
    const cid = campaign.body.data.id as string;
    const id = await liveAd({ campaignId: cid });
    expect(await servedIds('AD_HOME_TOP')).toEqual([]); // campaign is a draft
    await t
      .http()
      .patch(`/api/v1/admin/ad-campaigns/${cid}/status`)
      .set(bearer(adminToken))
      .send({ action: 'activate' })
      .expect(200);
    expect(await servedIds('AD_HOME_TOP')).toEqual([id]);
    await t
      .http()
      .patch(`/api/v1/admin/ad-campaigns/${cid}/status`)
      .set(bearer(adminToken))
      .send({ action: 'pause' })
      .expect(200);
    expect(await servedIds('AD_HOME_TOP')).toEqual([]);
  });

  it('drops ads whose format the placement stopped accepting', async () => {
    await liveAd({
      adType: 'NATIVE',
      native: { headline: 'Pumps', body: 'Save 10%', ctaLabel: 'Shop' },
      placementIds: ['AD_HOME_MIDDLE'],
    });
    const served = await serve('AD_HOME_MIDDLE');
    expect(served.ads[0]).toMatchObject({
      adType: 'NATIVE',
      native: { headline: 'Pumps', ctaLabel: 'Shop' },
    });
    await t
      .http()
      .put('/api/v1/admin/ad-placements/AD_HOME_MIDDLE')
      .set(bearer(superToken))
      .send({
        name: 'Home middle',
        allowedFormats: ['IMAGE_BANNER'],
        supportedDevices: ['MOBILE', 'TABLET', 'DESKTOP'],
        maxAds: 1,
        rotationStrategy: 'ROUND_ROBIN',
      })
      .expect(200);
    expect(await servedIds('AD_HOME_MIDDLE')).toEqual([]);
  });

  it('PRIORITY always shows the highest priority; maxAds limits the count', async () => {
    const low = await liveAd({ priority: 20 });
    const high = await liveAd({ priority: 80 });
    for (let i = 0; i < 3; i += 1) expect(await servedIds('AD_HOME_TOP')).toEqual([high]);

    const a = await liveAd({ placementIds: ['AD_HOME_BOTTOM'] });
    const b = await liveAd({ placementIds: ['AD_HOME_BOTTOM'] });
    const c = await liveAd({ placementIds: ['AD_HOME_BOTTOM'] });
    const two = await servedIds('AD_HOME_BOTTOM');
    expect(two).toHaveLength(2); // AD_HOME_BOTTOM defaults to maxAds 2
    expect(new Set(two).size).toBe(2);
    expect([a, b, c]).toEqual(expect.arrayContaining(two));
    expect(low).toBeDefined();
  });

  it('ROUND_ROBIN rotates equal ads in turn', async () => {
    const a = await liveAd({ placementIds: ['AD_FOOTER'] });
    const b = await liveAd({ placementIds: ['AD_FOOTER'] });
    const seen = [];
    for (let i = 0; i < 4; i += 1) seen.push((await servedIds('AD_FOOTER'))[0]);
    expect(seen.filter((x) => x === a)).toHaveLength(2);
    expect(seen.filter((x) => x === b)).toHaveLength(2);
    expect(seen[0]).not.toBe(seen[1]);
  });

  it('honours the browser frequency-cap exclude list and reports the cap', async () => {
    const a = await liveAd({ placementIds: ['AD_CATEGORY_SIDEBAR'], priority: 90 });
    const b = await liveAd({ placementIds: ['AD_CATEGORY_SIDEBAR'], priority: 10 });
    const q = { page: 'category', device: 'DESKTOP' };
    expect(await servedIds('AD_CATEGORY_SIDEBAR', q)).toEqual([a]);
    expect(await servedIds('AD_CATEGORY_SIDEBAR', { ...q, exclude: a })).toEqual([b]);
    expect((await serve('AD_CATEGORY_SIDEBAR', q)).frequencyCapPerDay).toBe(0);
    await t.http().get('/api/v1/public/ads/AD_CATEGORY_SIDEBAR?exclude=not-an-id').expect(400);
  });

  describe('click redirect', () => {
    it('sends the visitor to the stored destination', async () => {
      await liveAd({ destinationUrl: 'https://shop.example.com/cables?utm_source=bijliwala' });
      const [ad] = (await serve('AD_HOME_TOP')).ads;
      const res = await t.http().get(ad!.clickUrl).expect(302);
      expect(res.headers.location).toBe('https://shop.example.com/cables?utm_source=bijliwala');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['x-robots-tag']).toContain('noindex');
    });

    it('sends forged, malformed or impression tokens home', async () => {
      await liveAd();
      const [ad] = (await serve('AD_HOME_TOP')).ads;
      const token = ad!.clickUrl.split('/').pop()!;
      const [body] = token.split('.');
      expect((await t.http().get(`/api/v1/public/ads/click/${body}.AAAA`).expect(302)).headers.location).toBe(
        '/',
      );
      expect((await t.http().get('/api/v1/public/ads/click/garbage').expect(302)).headers.location).toBe('/');
      expect(
        (await t.http().get(`/api/v1/public/ads/click/${ad!.impressionToken}`).expect(302)).headers.location,
      ).toBe('/');
    });

    it('sends clicks on a deleted ad home', async () => {
      const id = await liveAd();
      const [ad] = (await serve('AD_HOME_TOP')).ads;
      await t
        .http()
        .patch(`/api/v1/admin/ads/${id}/status`)
        .set(bearer(adminToken))
        .send({ action: 'pause' })
        .expect(200);
      await t.http().delete(`/api/v1/admin/ads/${id}`).set(bearer(adminToken)).expect(204);
      expect((await t.http().get(ad!.clickUrl).expect(302)).headers.location).toBe('/');
    });
  });
});
