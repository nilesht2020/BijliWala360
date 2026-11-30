import { Types } from 'mongoose';
import { AdsModule } from '../../src/modules/ads/ads.module';
import { AdsService } from '../../src/modules/ads/ads.service';
import { AdAssetsService } from '../../src/modules/ads/assets.service';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { gifHeader, jpegHeader, pngHeader } from '../support/ad-images';
import { adminSignIn, seedAdmin } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/** Advertisement CRUD, lifecycle and creative upload (Phase 4), through HTTP with real roles. */
describe('Advertisements: CRUD, lifecycle and creatives', () => {
  let t: TestApp;
  let superToken: string;
  let adminToken: string;
  let analystToken: string;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

  /** Full browser flow: intent -> PUT bytes -> complete. Returns the complete() response. */
  async function upload(bytes: Buffer, mimeType = 'image/png', token = adminToken) {
    const intent = await t
      .http()
      .post('/api/v1/admin/ad-assets/upload-intent')
      .set(bearer(token))
      .send({ fileName: 'banner.png', mimeType, sizeBytes: bytes.length })
      .expect(201);
    const { uploadUrl, headers, asset } = intent.body.data as {
      uploadUrl: string;
      headers: Record<string, string>;
      asset: { id: string; status: string };
    };
    expect(asset.status).toBe('PENDING_UPLOAD');
    await t.http().put(uploadUrl).set(headers).send(bytes).expect(200);
    return t.http().post(`/api/v1/admin/ad-assets/${asset.id}/complete`).set(bearer(token));
  }

  async function readyAsset(bytes = pngHeader(970, 250)): Promise<string> {
    const res = await upload(bytes);
    expect(res.status).toBe(200);
    return res.body.data.id as string;
  }

  const adBody = (assetId: string, over: Record<string, unknown> = {}) => ({
    title: 'Monsoon cable offer',
    advertiserName: 'Acme Cables',
    adType: 'IMAGE_BANNER',
    creative: { assetId, altText: 'Cable drums' },
    destinationUrl: 'https://example.com/offer',
    placementIds: ['AD_HOME_TOP', 'AD_FOOTER'],
    schedule: { startAt: new Date().toISOString(), endAt: future(30) },
    ...over,
  });

  async function createAd(assetId: string, over: Record<string, unknown> = {}) {
    const res = await t.http().post('/api/v1/admin/ads').set(bearer(adminToken)).send(adBody(assetId, over));
    expect(res.status).toBe(201);
    return res.body.data as { id: string; version: number; status: string; adNo: string };
  }

  const status = (id: string, action: string, token: string, extra: Record<string, unknown> = {}) =>
    t
      .http()
      .patch(`/api/v1/admin/ads/${id}/status`)
      .set(bearer(token))
      .send({ action, ...extra });

  /** DRAFT -> PENDING_APPROVAL -> APPROVED (by the Super Admin). */
  async function approvedAd(over: Record<string, unknown> = {}) {
    const ad = await createAd(await readyAsset(), over);
    await status(ad.id, 'submit', adminToken).expect(200);
    await status(ad.id, 'approve', superToken).expect(200);
    return ad;
  }

  beforeAll(async () => {
    t = await createTestApp({ realAuth: true, imports: [UsersModule, AuthModule, AdsModule] });
    superToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['SUPER_ADMIN']));
    adminToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['AD_ADMIN']));
    analystToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['AD_ANALYST']));
  });

  beforeEach(async () => {
    await t.redis.flushall(); // rate-limit buckets
  });

  afterAll(async () => {
    await t?.close();
  });

  describe('creative upload', () => {
    it('publishes a valid image with its real dimensions and serves it publicly', async () => {
      const res = await upload(pngHeader(970, 250));
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        status: 'READY',
        width: 970,
        height: 250,
        mimeType: 'image/png',
      });
      const img = await t.http().get(res.body.data.url).expect(200);
      expect(img.headers['content-type']).toBe('image/png');
      expect(img.headers['cache-control']).toContain('immutable');
      expect(img.headers['x-content-type-options']).toBe('nosniff');
      expect(Buffer.from(img.body as Buffer).equals(pngHeader(970, 250))).toBe(true);
    });

    it('accepts JPEG and GIF', async () => {
      expect((await upload(jpegHeader(728, 90), 'image/jpeg')).body.data.width).toBe(728);
      expect((await upload(gifHeader(300, 250), 'image/gif')).body.data.height).toBe(250);
    });

    it('rejects a file whose bytes do not match its declared type, and never serves it', async () => {
      const res = await upload(gifHeader(300, 250), 'image/png');
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('AD_INVALID_CREATIVE');
      const assets = await t.connection.collection('ad_assets').find({ status: 'REJECTED' }).toArray();
      expect(assets.length).toBeGreaterThan(0);
      await t.http().get(`/api/v1/public/ads/creatives/${assets[0]!._id.toHexString()}`).expect(404);
    });

    it('rejects non-images, tiny images and oversized uploads', async () => {
      const pdf = Buffer.from('%PDF-1.7 not an image at all.......');
      expect((await upload(pdf)).body.error.code).toBe('AD_INVALID_CREATIVE');
      expect((await upload(pngHeader(10, 10))).body.error.code).toBe('AD_INVALID_CREATIVE');
      const big = await t
        .http()
        .post('/api/v1/admin/ad-assets/upload-intent')
        .set(bearer(adminToken))
        .send({ fileName: 'huge.png', mimeType: 'image/png', sizeBytes: 50 * 1024 * 1024 })
        .expect(422);
      expect(big.body.error.code).toBe('UPLOAD_TOO_LARGE');
      await t
        .http()
        .post('/api/v1/admin/ad-assets/upload-intent')
        .set(bearer(adminToken))
        .send({ fileName: 'x.svg', mimeType: 'image/svg+xml', sizeBytes: 100 })
        .expect(400);
    });

    it('is not available to the analyst', async () => {
      await t
        .http()
        .post('/api/v1/admin/ad-assets/upload-intent')
        .set(bearer(analystToken))
        .send({ fileName: 'a.png', mimeType: 'image/png', sizeBytes: 100 })
        .expect(403);
    });
  });

  describe('create, read and list', () => {
    it('creates a draft with a sequential number and the image details', async () => {
      const assetId = await readyAsset();
      const res = await t
        .http()
        .post('/api/v1/admin/ads')
        .set(bearer(adminToken))
        .send(adBody(assetId))
        .expect(201);
      expect(res.body.data).toMatchObject({
        status: 'DRAFT',
        approvalStatus: 'PENDING',
        adType: 'IMAGE_BANNER',
        creative: { assetId, width: 970, height: 250, imageUrl: `/api/v1/public/ads/creatives/${assetId}` },
        priority: 50,
        rotationWeight: 1,
        campaignId: null,
        targeting: null,
        version: 0,
      });
      expect(res.body.data.adNo).toMatch(/^AD-\d{6}$/);
      const audit = await t.connection
        .collection('audit_logs')
        .findOne({ action: 'ad.create', entityId: res.body.data.id });
      expect(audit).not.toBeNull();
    });

    it('refuses placements that do not take the ad type, unknown images and unsafe links', async () => {
      const assetId = await readyAsset();
      const mismatch = await t
        .http()
        .post('/api/v1/admin/ads')
        .set(bearer(adminToken))
        .send(
          adBody(assetId, {
            adType: 'NATIVE',
            native: { headline: 'Save 20%', body: 'Copper wire.', ctaLabel: 'Shop' },
            placementIds: ['AD_HOME_TOP'],
          }),
        )
        .expect(422);
      expect(mismatch.body.error.code).toBe('AD_PLACEMENT_FORMAT_MISMATCH');

      const missing = await t
        .http()
        .post('/api/v1/admin/ads')
        .set(bearer(adminToken))
        .send(adBody('a'.repeat(24)))
        .expect(422);
      expect(missing.body.error.code).toBe('AD_INVALID_CREATIVE');

      const unsafe = await t
        .http()
        .post('/api/v1/admin/ads')
        .set(bearer(adminToken))
        .send(adBody(assetId, { destinationUrl: 'http://localhost/admin' }))
        .expect(400);
      expect(unsafe.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('creates a native ad in a placement that accepts it', async () => {
      const ad = await createAd(await readyAsset(), {
        adType: 'NATIVE',
        native: { headline: 'Save 20%', body: 'Copper wire for pros.', ctaLabel: 'Shop now' },
        placementIds: ['AD_HOME_MIDDLE', 'AD_HOME_BOTTOM'],
      });
      const res = await t.http().get(`/api/v1/admin/ads/${ad.id}`).set(bearer(analystToken)).expect(200);
      expect(res.body.data.native).toEqual({
        headline: 'Save 20%',
        body: 'Copper wire for pros.',
        ctaLabel: 'Shop now',
      });
    });

    it('lets the analyst read but not create', async () => {
      const assetId = await readyAsset();
      await t.http().post('/api/v1/admin/ads').set(bearer(analystToken)).send(adBody(assetId)).expect(403);
      await t.http().get('/api/v1/admin/ads').set(bearer(analystToken)).expect(200);
    });

    it('searches, filters, sorts and paginates', async () => {
      const assetId = await readyAsset();
      await createAd(assetId, {
        title: 'Zebra switches',
        advertiserName: 'Stripe Electricals',
        priority: 90,
      });
      await createAd(assetId, { title: 'Alpha pumps', placementIds: ['AD_CATEGORY_TOP'], priority: 10 });

      const search = await t
        .http()
        .get('/api/v1/admin/ads?search=stripe')
        .set(bearer(analystToken))
        .expect(200);
      expect(search.body.data.map((a: { title: string }) => a.title)).toEqual(['Zebra switches']);

      const byPlacement = await t
        .http()
        .get('/api/v1/admin/ads?placementId=AD_CATEGORY_TOP')
        .set(bearer(analystToken))
        .expect(200);
      expect(byPlacement.body.data.map((a: { title: string }) => a.title)).toEqual(['Alpha pumps']);

      const sorted = await t
        .http()
        .get('/api/v1/admin/ads?sort=-priority&pageSize=1')
        .set(bearer(analystToken))
        .expect(200);
      expect(sorted.body.data[0].title).toBe('Zebra switches');
      expect(sorted.body.meta).toMatchObject({ page: 1, pageSize: 1 });
      expect(sorted.body.meta.total).toBeGreaterThan(1);

      const bad = await t
        .http()
        .get('/api/v1/admin/ads?sort=destinationUrl')
        .set(bearer(analystToken))
        .expect(400);
      expect(bad.body.error.code).toBe('VALIDATION_FAILED');
      await t.http().get('/api/v1/admin/ads?search=(a+)+$').set(bearer(analystToken)).expect(200);
    });
  });

  describe('lifecycle and permissions per action', () => {
    it('Advertising Admin submits; only the Super Admin approves; admin activates; analyst cannot act', async () => {
      const ad = await createAd(await readyAsset());
      await status(ad.id, 'submit', analystToken).expect(403);
      const submitted = await status(ad.id, 'submit', adminToken).expect(200);
      expect(submitted.body.data).toMatchObject({ status: 'PENDING_APPROVAL', approvalStatus: 'PENDING' });

      await status(ad.id, 'approve', adminToken).expect(403);
      const approved = await status(ad.id, 'approve', superToken).expect(200);
      expect(approved.body.data).toMatchObject({ status: 'APPROVED', approvalStatus: 'APPROVED' });
      expect(approved.body.data.approvedAt).toBeDefined();

      await status(ad.id, 'activate', analystToken).expect(403);
      expect((await status(ad.id, 'activate', adminToken).expect(200)).body.data.status).toBe('ACTIVE');
      expect((await status(ad.id, 'pause', adminToken).expect(200)).body.data.status).toBe('PAUSED');
      expect((await status(ad.id, 'resume', adminToken).expect(200)).body.data.status).toBe('ACTIVE');

      const invalid = await status(ad.id, 'approve', superToken).expect(422);
      expect(invalid.body.error.code).toBe('INVALID_STATE_TRANSITION');

      const audit = await t.connection
        .collection('audit_logs')
        .find({ entityId: ad.id, action: /^ad\.status\./ })
        .toArray();
      expect(audit.map((a) => a.action)).toEqual(
        expect.arrayContaining([
          'ad.status.submit',
          'ad.status.approve',
          'ad.status.activate',
          'ad.status.pause',
        ]),
      );
    });

    it('requires a reason to reject, and a rejected ad can be fixed and resubmitted', async () => {
      const ad = await createAd(await readyAsset());
      await status(ad.id, 'submit', adminToken).expect(200);
      await status(ad.id, 'reject', superToken).expect(400);
      const rejected = await status(ad.id, 'reject', superToken, { reason: 'Logo is blurry' }).expect(200);
      expect(rejected.body.data).toMatchObject({ status: 'REJECTED', rejectionReason: 'Logo is blurry' });
      const again = await status(ad.id, 'submit', adminToken).expect(200);
      expect(again.body.data.status).toBe('PENDING_APPROVAL');
      expect(again.body.data.rejectionReason).toBeUndefined();
    });

    it('skips review when approval is switched off', async () => {
      await t
        .http()
        .put('/api/v1/admin/ad-settings/ads.approvalRequired')
        .set(bearer(superToken))
        .send({ value: false })
        .expect(200);
      try {
        const ad = await createAd(await readyAsset());
        const res = await status(ad.id, 'submit', adminToken).expect(200);
        expect(res.body.data).toMatchObject({ status: 'APPROVED', approvalStatus: 'NOT_REQUIRED' });
      } finally {
        await t
          .http()
          .put('/api/v1/admin/ad-settings/ads.approvalRequired')
          .set(bearer(superToken))
          .send({ value: true })
          .expect(200);
      }
    });

    it('bulk activates what it safely can and reports the rest', async () => {
      const a = await approvedAd();
      const b = await approvedAd();
      await status(b.id, 'activate', adminToken).expect(200);
      await status(b.id, 'pause', adminToken).expect(200);
      const draft = await createAd(await readyAsset());

      const res = await t
        .http()
        .post('/api/v1/admin/ads/bulk-status')
        .set(bearer(adminToken))
        .send({ ids: [a.id, b.id, draft.id], action: 'activate' })
        .expect(200);
      expect(res.body.data.updated.sort()).toEqual([a.id, b.id].sort());
      expect(res.body.data.failed).toEqual([
        expect.objectContaining({ id: draft.id, code: 'INVALID_STATE_TRANSITION' }),
      ]);
      await t
        .http()
        .post('/api/v1/admin/ads/bulk-status')
        .set(bearer(analystToken))
        .send({ ids: [a.id], action: 'pause' })
        .expect(403);
    });
  });

  describe('editing and deleting', () => {
    it('sends a live ad back for approval when its link changes, but not for a priority change', async () => {
      const ad = await approvedAd();
      await status(ad.id, 'activate', adminToken).expect(200);
      const assetId = (await t.http().get(`/api/v1/admin/ads/${ad.id}`).set(bearer(adminToken))).body.data
        .creative.assetId as string;

      const small = await t
        .http()
        .put(`/api/v1/admin/ads/${ad.id}`)
        .set(bearer(adminToken))
        .send(adBody(assetId, { priority: 80 }))
        .expect(200);
      expect(small.body.data).toMatchObject({ status: 'ACTIVE', priority: 80 });

      const material = await t
        .http()
        .put(`/api/v1/admin/ads/${ad.id}`)
        .set(bearer(adminToken))
        .set('If-Match', String(small.body.data.version))
        .send(adBody(assetId, { priority: 80, destinationUrl: 'https://example.com/new' }))
        .expect(200);
      expect(material.body.data).toMatchObject({ status: 'PENDING_APPROVAL', approvalStatus: 'PENDING' });
      expect(material.body.data.approvedAt).toBeUndefined();

      const stale = await t
        .http()
        .put(`/api/v1/admin/ads/${ad.id}`)
        .set(bearer(adminToken))
        .set('If-Match', String(small.body.data.version))
        .send(adBody(assetId))
        .expect(409);
      expect(stale.body.error.code).toBe('VERSION_MISMATCH');
    });

    it('will not delete a live ad; a paused one is soft-deleted and disappears', async () => {
      const ad = await approvedAd();
      await status(ad.id, 'activate', adminToken).expect(200);
      const blocked = await t.http().delete(`/api/v1/admin/ads/${ad.id}`).set(bearer(adminToken)).expect(422);
      expect(blocked.body.error.code).toBe('AD_NOT_EDITABLE');
      await t.http().delete(`/api/v1/admin/ads/${ad.id}`).set(bearer(analystToken)).expect(403);

      await status(ad.id, 'pause', adminToken).expect(200);
      await t.http().delete(`/api/v1/admin/ads/${ad.id}`).set(bearer(adminToken)).expect(204);
      await t.http().get(`/api/v1/admin/ads/${ad.id}`).set(bearer(adminToken)).expect(404);
      const raw = await t.connection.collection('ad_advertisements').findOne({ adNo: ad.adNo });
      expect(raw?.deletedAt).toBeInstanceOf(Date);
    });
  });

  describe('preview and expiry', () => {
    it('explains why an ad would not show and how it fits each placement', async () => {
      const ad = await createAd(await readyAsset(pngHeader(300, 250)), { placementIds: ['AD_HOME_TOP'] });
      await t.connection
        .collection('ad_placements')
        .updateOne({ placementId: 'AD_HOME_TOP' }, { $set: { status: 'INACTIVE' } });
      try {
        const res = await t
          .http()
          .post(`/api/v1/admin/ads/${ad.id}/preview`)
          .set(bearer(analystToken))
          .expect(200);
        expect(res.body.data.warnings.join(' ')).toMatch(/draft/);
        const [fit] = res.body.data.placements;
        expect(fit).toMatchObject({ placementId: 'AD_HOME_TOP', canServe: false });
        expect(fit.warnings.join(' ')).toMatch(/switched off/);
        expect(fit.warnings.join(' ')).toMatch(/letterboxed/);
      } finally {
        await t.connection
          .collection('ad_placements')
          .updateOne({ placementId: 'AD_HOME_TOP' }, { $set: { status: 'ACTIVE' } });
      }
    });

    it('expires live ads whose schedule has ended and will not reactivate them', async () => {
      const ad = await approvedAd({ schedule: { startAt: new Date().toISOString(), endAt: future(1) } });
      await status(ad.id, 'activate', adminToken).expect(200);

      expect(
        await t.app.get(AdsService).expireDue(new Date(Date.now() + 2 * 86_400_000)),
      ).toBeGreaterThanOrEqual(1);
      const res = await t.http().get(`/api/v1/admin/ads/${ad.id}`).set(bearer(adminToken)).expect(200);
      expect(res.body.data.status).toBe('EXPIRED');
      const audit = await t.connection
        .collection('audit_logs')
        .findOne({ action: 'ad.status.expire', entityId: ad.id });
      expect(audit?.actor).toMatchObject({ system: 'worker:ads-expiry' });
    });
  });

  describe('image cleanup', () => {
    it('deletes images no ad uses after a grace period, and keeps used ones', async () => {
      const unused = await readyAsset();
      const used = await readyAsset();
      await createAd(used);
      const assets = t.app.get(AdAssetsService);
      const day = 86_400_000;

      await assets.cleanup(new Date(Date.now() + 2 * day)); // marks the orphan
      await assets.cleanup(new Date(Date.now() + 4 * day)); // deletes it
      const coll = t.connection.collection('ad_assets');
      const find = (id: string) => coll.findOne({ _id: new Types.ObjectId(id) });
      expect((await find(unused))?.status).toBe('ORPHANED');
      expect((await find(used))?.status).toBe('READY');
      await t.http().get(`/api/v1/public/ads/creatives/${unused}`).expect(404);
      await t.http().get(`/api/v1/public/ads/creatives/${used}`).expect(200);
    });
  });
});
