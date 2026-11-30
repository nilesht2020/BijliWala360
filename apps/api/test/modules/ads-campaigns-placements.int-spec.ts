import { AdCampaignsService } from '../../src/modules/ads/campaigns.service';
import { AdsModule } from '../../src/modules/ads/ads.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { adBody, createAd, uploadCreative } from '../support/ads-helpers';
import { adminSignIn, seedAdmin } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/** Placement management and campaigns (Phase 5), through HTTP with real roles. */
describe('Advertisements: placements and campaigns', () => {
  let t: TestApp;
  let superToken: string;
  let adminToken: string;
  let analystToken: string;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

  const placementBody = (over: Record<string, unknown> = {}) => ({
    name: 'Home banner',
    description: 'Under the hero',
    allowedFormats: ['IMAGE_BANNER'],
    supportedDevices: ['MOBILE', 'TABLET', 'DESKTOP'],
    maxAds: 1,
    rotationStrategy: 'PRIORITY',
    ...over,
  });

  async function newCampaign(over: Record<string, unknown> = {}) {
    const res = await t
      .http()
      .post('/api/v1/admin/ad-campaigns')
      .set(bearer(adminToken))
      .send({ campaignName: 'Diwali 2026', startDate: day(0), endDate: day(20), ...over })
      .expect(201);
    return res.body.data as { id: string; version: number; campaignNo: string; status: string };
  }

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

  describe('placements', () => {
    it('reports how many ads use each placement', async () => {
      await createAd(t, adminToken, { placementIds: ['AD_FOOTER'] });
      const res = await t.http().get('/api/v1/admin/ad-placements').set(bearer(analystToken)).expect(200);
      const footer = (res.body.data as Array<{ placementId: string; adCounts: unknown }>).find(
        (p) => p.placementId === 'AD_FOOTER',
      );
      expect(footer?.adCounts).toEqual({ total: 1, active: 0 });
    });

    it('is configured by the Super Admin only (the Advertising Admin needs the extra grant)', async () => {
      await t
        .http()
        .put('/api/v1/admin/ad-placements/AD_HOME_TOP')
        .set(bearer(adminToken))
        .send(placementBody())
        .expect(403);
      await t
        .http()
        .put('/api/v1/admin/ad-placements/AD_HOME_TOP')
        .set(bearer(analystToken))
        .send(placementBody())
        .expect(403);

      const current = await t.http().get('/api/v1/admin/ad-placements/AD_HOME_TOP').set(bearer(superToken));
      const res = await t
        .http()
        .put('/api/v1/admin/ad-placements/AD_HOME_TOP')
        .set(bearer(superToken))
        .set('If-Match', String(current.body.data.version))
        .send(placementBody({ name: 'Hero banner', maxAds: 2, rotationStrategy: 'ROUND_ROBIN' }))
        .expect(200);
      expect(res.body.data).toMatchObject({
        name: 'Hero banner',
        maxAds: 2,
        rotationStrategy: 'ROUND_ROBIN',
        location: 'Home page, after the hero', // code-owned, unchanged
        version: current.body.data.version + 1,
      });

      const stale = await t
        .http()
        .put('/api/v1/admin/ad-placements/AD_HOME_TOP')
        .set(bearer(superToken))
        .set('If-Match', String(current.body.data.version))
        .send(placementBody())
        .expect(409);
      expect(stale.body.error.code).toBe('VERSION_MISMATCH');

      const audit = await t.connection
        .collection('audit_logs')
        .findOne({ action: 'ad.placement.update', entityId: 'AD_HOME_TOP' });
      expect(audit?.after).toMatchObject({ name: 'Hero banner', maxAds: 2 });
    });

    it('validates settings and refuses placements outside the registry', async () => {
      const bad = await t
        .http()
        .put('/api/v1/admin/ad-placements/AD_FOOTER')
        .set(bearer(superToken))
        .send(placementBody({ allowedFormats: ['VIDEO'], maxAds: 9 }))
        .expect(400);
      expect(bad.body.error.code).toBe('VALIDATION_FAILED');
      await t
        .http()
        .put('/api/v1/admin/ad-placements/AD_HEADER')
        .set(bearer(superToken))
        .send(placementBody())
        .expect(404);
    });

    it('is switched off and on, and the ad preview reflects it', async () => {
      const ad = await createAd(t, adminToken, { placementIds: ['AD_CATEGORY_TOP'] });
      await t
        .http()
        .patch('/api/v1/admin/ad-placements/AD_CATEGORY_TOP/status')
        .set(bearer(adminToken))
        .send({ status: 'INACTIVE' })
        .expect(403);
      const off = await t
        .http()
        .patch('/api/v1/admin/ad-placements/AD_CATEGORY_TOP/status')
        .set(bearer(superToken))
        .send({ status: 'INACTIVE' })
        .expect(200);
      expect(off.body.data.status).toBe('INACTIVE');

      const preview = await t
        .http()
        .post(`/api/v1/admin/ads/${ad.id}/preview`)
        .set(bearer(adminToken))
        .expect(200);
      expect(preview.body.data.placements[0]).toMatchObject({
        placementId: 'AD_CATEGORY_TOP',
        canServe: false,
      });

      await t
        .http()
        .patch('/api/v1/admin/ad-placements/AD_CATEGORY_TOP/status')
        .set(bearer(superToken))
        .send({ status: 'ACTIVE' })
        .expect(200);
      const actions = await t.connection
        .collection('audit_logs')
        .find({ entityId: 'AD_CATEGORY_TOP' })
        .map((a) => a.action as string)
        .toArray();
      expect(actions).toEqual(expect.arrayContaining(['ad.placement.deactivate', 'ad.placement.activate']));
    });

    it('stops new ads of a format the placement no longer accepts', async () => {
      await t
        .http()
        .put('/api/v1/admin/ad-placements/AD_HOME_MIDDLE')
        .set(bearer(superToken))
        .send(placementBody({ allowedFormats: ['IMAGE_BANNER'] }))
        .expect(200);
      const assetId = await uploadCreative(t, adminToken);
      const res = await t
        .http()
        .post('/api/v1/admin/ads')
        .set(bearer(adminToken))
        .send(
          adBody(assetId, {
            adType: 'NATIVE',
            native: { headline: 'Hi', body: 'Text', ctaLabel: 'Go' },
            placementIds: ['AD_HOME_MIDDLE'],
          }),
        )
        .expect(422);
      expect(res.body.error.code).toBe('AD_PLACEMENT_FORMAT_MISMATCH');
    });
  });

  describe('campaigns', () => {
    it('creates numbered draft campaigns; the analyst can read but not create', async () => {
      const c = await newCampaign();
      expect(c).toMatchObject({ status: 'DRAFT', campaignNo: expect.stringMatching(/^CMP-\d{5}$/) });
      await t
        .http()
        .post('/api/v1/admin/ad-campaigns')
        .set(bearer(analystToken))
        .send({ campaignName: 'X', startDate: day(0), endDate: day(1) })
        .expect(403);
      const list = await t
        .http()
        .get('/api/v1/admin/ad-campaigns?search=diwali')
        .set(bearer(analystToken))
        .expect(200);
      expect(list.body.data.length).toBeGreaterThan(0);
      expect(list.body.data[0]).toMatchObject({ adCounts: { total: 0, active: 0 } });

      const bad = await t
        .http()
        .post('/api/v1/admin/ad-campaigns')
        .set(bearer(adminToken))
        .send({ campaignName: 'Backwards', startDate: day(5), endDate: day(1) })
        .expect(400);
      expect(bad.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('assigns ads (from the campaign or the ad form), counts them and removes them', async () => {
      const c = await newCampaign();
      const a1 = await createAd(t, adminToken);
      const a2 = await createAd(t, adminToken);

      const assigned = await t
        .http()
        .post(`/api/v1/admin/ad-campaigns/${c.id}/ads`)
        .set(bearer(adminToken))
        .send({ adIds: [a1.id, a2.id] })
        .expect(200);
      expect(assigned.body.data.adCounts).toEqual({ total: 2, active: 0 });

      const filtered = await t
        .http()
        .get(`/api/v1/admin/ads?campaignId=${c.id}`)
        .set(bearer(analystToken))
        .expect(200);
      expect(filtered.body.meta.total).toBe(2);

      const removed = await t
        .http()
        .post(`/api/v1/admin/ad-campaigns/${c.id}/ads/remove`)
        .set(bearer(adminToken))
        .send({ adIds: [a1.id] })
        .expect(200);
      expect(removed.body.data.adCounts.total).toBe(1);

      // Ad form path: campaignId on the ad itself.
      const asset = (await t.http().get(`/api/v1/admin/ads/${a1.id}`).set(bearer(adminToken))).body.data
        .creative.assetId;
      const viaForm = await t
        .http()
        .put(`/api/v1/admin/ads/${a1.id}`)
        .set(bearer(adminToken))
        .send(adBody(asset, { campaignId: c.id }))
        .expect(200);
      expect(viaForm.body.data.campaignId).toBe(c.id);

      await t
        .http()
        .post(`/api/v1/admin/ad-campaigns/${c.id}/ads`)
        .set(bearer(analystToken))
        .send({ adIds: [a1.id] })
        .expect(403);
      const missing = await t
        .http()
        .post(`/api/v1/admin/ad-campaigns/${c.id}/ads`)
        .set(bearer(adminToken))
        .send({ adIds: ['f'.repeat(24)] })
        .expect(400);
      expect(missing.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('activates, pauses and ends; ended campaigns are closed', async () => {
      const c = await newCampaign();
      const status = (action: string, token = adminToken) =>
        t.http().patch(`/api/v1/admin/ad-campaigns/${c.id}/status`).set(bearer(token)).send({ action });

      await status('activate', analystToken).expect(403);
      expect((await status('activate').expect(200)).body.data.status).toBe('ACTIVE');
      expect((await status('pause').expect(200)).body.data.status).toBe('PAUSED');
      expect((await status('activate').expect(200)).body.data.status).toBe('ACTIVE');
      expect((await status('end').expect(200)).body.data.status).toBe('ENDED');
      expect((await status('activate').expect(422)).body.error.code).toBe('INVALID_STATE_TRANSITION');

      const ad = await createAd(t, adminToken);
      await t
        .http()
        .post(`/api/v1/admin/ad-campaigns/${c.id}/ads`)
        .set(bearer(adminToken))
        .send({ adIds: [ad.id] })
        .expect(422);
      const edit = await t
        .http()
        .put(`/api/v1/admin/ad-campaigns/${c.id}`)
        .set(bearer(adminToken))
        .send({ campaignName: 'Renamed', startDate: day(0), endDate: day(30) })
        .expect(422);
      expect(edit.body.error.code).toBe('AD_NOT_EDITABLE');
    });

    it('refuses to activate after the end date and ends overdue campaigns automatically', async () => {
      const past = await newCampaign({ startDate: day(-10), endDate: day(-1) });
      await t
        .http()
        .patch(`/api/v1/admin/ad-campaigns/${past.id}/status`)
        .set(bearer(adminToken))
        .send({ action: 'activate' })
        .expect(422);

      const live = await newCampaign({ endDate: day(1) });
      await t
        .http()
        .patch(`/api/v1/admin/ad-campaigns/${live.id}/status`)
        .set(bearer(adminToken))
        .send({ action: 'activate' })
        .expect(200);
      expect(await t.app.get(AdCampaignsService).endDue(day(5))).toBeGreaterThanOrEqual(1);
      const after = await t
        .http()
        .get(`/api/v1/admin/ad-campaigns/${live.id}`)
        .set(bearer(adminToken))
        .expect(200);
      expect(after.body.data.status).toBe('ENDED');
    });

    it('updates with If-Match and deletes only drafts, detaching their ads', async () => {
      const c = await newCampaign();
      const ad = await createAd(t, adminToken);
      await t
        .http()
        .post(`/api/v1/admin/ad-campaigns/${c.id}/ads`)
        .set(bearer(adminToken))
        .send({ adIds: [ad.id] })
        .expect(200);

      const updated = await t
        .http()
        .put(`/api/v1/admin/ad-campaigns/${c.id}`)
        .set(bearer(adminToken))
        .set('If-Match', String(c.version))
        .send({ campaignName: 'Diwali (extended)', startDate: day(0), endDate: day(40) })
        .expect(200);
      expect(updated.body.data).toMatchObject({ campaignName: 'Diwali (extended)', endDate: day(40) });
      await t
        .http()
        .put(`/api/v1/admin/ad-campaigns/${c.id}`)
        .set(bearer(adminToken))
        .set('If-Match', String(c.version))
        .send({ campaignName: 'Stale', startDate: day(0), endDate: day(40) })
        .expect(409);

      await t.http().delete(`/api/v1/admin/ad-campaigns/${c.id}`).set(bearer(analystToken)).expect(403);
      await t.http().delete(`/api/v1/admin/ad-campaigns/${c.id}`).set(bearer(adminToken)).expect(204);
      await t.http().get(`/api/v1/admin/ad-campaigns/${c.id}`).set(bearer(adminToken)).expect(404);
      const detached = await t.http().get(`/api/v1/admin/ads/${ad.id}`).set(bearer(adminToken)).expect(200);
      expect(detached.body.data.campaignId).toBeNull();

      const active = await newCampaign();
      await t
        .http()
        .patch(`/api/v1/admin/ad-campaigns/${active.id}/status`)
        .set(bearer(adminToken))
        .send({ action: 'activate' })
        .expect(200);
      const blocked = await t
        .http()
        .delete(`/api/v1/admin/ad-campaigns/${active.id}`)
        .set(bearer(adminToken))
        .expect(422);
      expect(blocked.body.error.code).toBe('AD_CAMPAIGN_NOT_DELETABLE');
    });

    it('warns in the ad preview when the campaign is not running', async () => {
      const c = await newCampaign({ campaignName: 'Paused promo' });
      const ad = await createAd(t, adminToken, { campaignId: c.id });
      const res = await t
        .http()
        .post(`/api/v1/admin/ads/${ad.id}/preview`)
        .set(bearer(adminToken))
        .expect(200);
      expect(res.body.data.warnings.join(' ')).toMatch(/"Paused promo" is not active/);
    });
  });
});
