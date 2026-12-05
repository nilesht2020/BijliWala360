import { AdsModule } from '../../src/modules/ads/ads.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { adBody, createAd, uploadCreative } from '../support/ads-helpers';
import { adminSignIn, seedAdmin } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/** Ad packages (subscription plans) and attaching them to campaigns, through HTTP with real roles. */
describe('Advertisements: packages', () => {
  let t: TestApp;
  let superToken: string;
  let adminToken: string;
  let analystToken: string;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

  const packageBody = (over: Record<string, unknown> = {}) => ({
    name: 'Home banner — daily',
    pricingModel: 'FIXED_DAILY',
    placementIds: ['AD_HOME_TOP', 'AD_HOME_MIDDLE'],
    pricePaise: 50_000,
    effectiveFrom: day(-1),
    ...over,
  });

  async function newPackage(over: Record<string, unknown> = {}) {
    const res = await t
      .http()
      .post('/api/v1/admin/ad-packages')
      .set(bearer(superToken))
      .send(packageBody(over))
      .expect(201);
    return res.body.data as { id: string; code: string; version: number; status: string };
  }

  async function newCampaign(over: Record<string, unknown> = {}) {
    return t
      .http()
      .post('/api/v1/admin/ad-campaigns')
      .set(bearer(adminToken))
      .send({ campaignName: 'Winter push', startDate: day(0), endDate: day(9), ...over });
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

  describe('package catalog', () => {
    it('is created by the Super Admin with a numbered code and the default GST rate', async () => {
      const created = await newPackage();
      expect(created.code).toMatch(/^PKG-\d{4}$/);
      const res = await t.http().get(`/api/v1/admin/ad-packages/${created.id}`).set(bearer(analystToken));
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        pricingModel: 'FIXED_DAILY',
        pricePaise: 50_000,
        gstRateBp: 1800,
        status: 'ACTIVE',
        campaignCount: 0,
      });
      const audit = await t.connection
        .collection('audit_logs')
        .findOne({ action: 'ad.package.create', entityId: created.id });
      expect(audit).not.toBeNull();
    });

    it('cannot be priced by the Advertising Admin or the analyst', async () => {
      for (const token of [adminToken, analystToken])
        await t.http().post('/api/v1/admin/ad-packages').set(bearer(token)).send(packageBody()).expect(403);
      const pkg = await newPackage();
      await t
        .http()
        .patch(`/api/v1/admin/ad-packages/${pkg.id}/status`)
        .set(bearer(adminToken))
        .send({ status: 'INACTIVE' })
        .expect(403);
    });

    it('validates input', async () => {
      const res = await t
        .http()
        .post('/api/v1/admin/ad-packages')
        .set(bearer(superToken))
        .send(packageBody({ pricePaise: 0, placementIds: [] }))
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('is edited with optimistic concurrency and lists by filter', async () => {
      const pkg = await newPackage({ name: 'Footer CPM', pricingModel: 'CPM', placementIds: ['AD_FOOTER'] });
      const res = await t
        .http()
        .put(`/api/v1/admin/ad-packages/${pkg.id}`)
        .set(bearer(superToken))
        .set('If-Match', String(pkg.version))
        .send(
          packageBody({
            name: 'Footer CPM',
            pricingModel: 'CPM',
            placementIds: ['AD_FOOTER'],
            pricePaise: 25_000,
            minBudgetPaise: 500_000,
          }),
        )
        .expect(200);
      expect(res.body.data).toMatchObject({ pricePaise: 25_000, minBudgetPaise: 500_000, version: 1 });

      const stale = await t
        .http()
        .put(`/api/v1/admin/ad-packages/${pkg.id}`)
        .set(bearer(superToken))
        .set('If-Match', String(pkg.version))
        .send(packageBody())
        .expect(409);
      expect(stale.body.error.code).toBe('VERSION_MISMATCH');

      const list = await t
        .http()
        .get('/api/v1/admin/ad-packages')
        .query({ pricingModel: 'CPM', placementId: 'AD_FOOTER' })
        .set(bearer(adminToken))
        .expect(200);
      expect((list.body.data as Array<{ id: string }>).map((p) => p.id)).toContain(pkg.id);
      expect((list.body.data as Array<{ pricingModel: string }>).every((p) => p.pricingModel === 'CPM')).toBe(
        true,
      );
    });

    it('returns 404 for an unknown package', async () => {
      await t
        .http()
        .get('/api/v1/admin/ad-packages/0123456789abcdef01234567')
        .set(bearer(superToken))
        .expect(404);
    });
  });

  describe('campaigns on a package', () => {
    it('freezes the package terms and estimates the cost', async () => {
      const pkg = await newPackage();
      const res = await newCampaign({ packageId: pkg.id });
      expect(res.status).toBe(201);
      expect(res.body.data.package).toMatchObject({ packageId: pkg.id, code: pkg.code, pricePaise: 50_000 });
      // 10 days × ₹500 = ₹5,000 + 18% GST.
      expect(res.body.data.estimate).toEqual({
        days: 10,
        units: 10,
        subtotalPaise: 500_000,
        gstPaise: 90_000,
        totalPaise: 590_000,
      });

      // A later price change does not re-price the campaign.
      await t
        .http()
        .put(`/api/v1/admin/ad-packages/${pkg.id}`)
        .set(bearer(superToken))
        .send(packageBody({ pricePaise: 99_000 }))
        .expect(200);
      const campaign = await t
        .http()
        .get(`/api/v1/admin/ad-campaigns/${res.body.data.id}`)
        .set(bearer(analystToken))
        .expect(200);
      expect(campaign.body.data.package.pricePaise).toBe(50_000);

      const listed = await t.http().get(`/api/v1/admin/ad-packages/${pkg.id}`).set(bearer(superToken));
      expect(listed.body.data.campaignCount).toBe(1);
    });

    it('refuses a package that is switched off or not yet on sale', async () => {
      const off = await newPackage();
      await t
        .http()
        .patch(`/api/v1/admin/ad-packages/${off.id}/status`)
        .set(bearer(superToken))
        .send({ status: 'INACTIVE' })
        .expect(200);
      const a = await newCampaign({ packageId: off.id });
      expect(a.status).toBe(422);
      expect(a.body.error.code).toBe('AD_PACKAGE_NOT_AVAILABLE');

      const later = await newPackage({ effectiveFrom: day(30) });
      const b = await newCampaign({ packageId: later.id });
      expect(b.body.error.code).toBe('AD_PACKAGE_NOT_AVAILABLE');
    });

    it('keeps ads inside the placements the package covers', async () => {
      const pkg = await newPackage({ placementIds: ['AD_FOOTER'] });
      const campaign = (await newCampaign({ packageId: pkg.id })).body.data as { id: string };

      const outside = await createAd(t, adminToken, { placementIds: ['AD_HOME_TOP'] });
      const refused = await t
        .http()
        .post(`/api/v1/admin/ad-campaigns/${campaign.id}/ads`)
        .set(bearer(adminToken))
        .send({ adIds: [outside.id] })
        .expect(422);
      expect(refused.body.error.code).toBe('AD_PLACEMENT_NOT_IN_PACKAGE');

      const inside = await createAd(t, adminToken, { placementIds: ['AD_FOOTER'] });
      await t
        .http()
        .post(`/api/v1/admin/ad-campaigns/${campaign.id}/ads`)
        .set(bearer(adminToken))
        .send({ adIds: [inside.id] })
        .expect(200);

      // Creating an ad straight into the campaign is checked the same way.
      const direct = await t
        .http()
        .post('/api/v1/admin/ads')
        .set(bearer(adminToken))
        .send({ ...(await adFor(['AD_HOME_TOP'])), campaignId: campaign.id });
      expect(direct.status).toBe(422);
      expect(direct.body.error.code).toBe('AD_PLACEMENT_NOT_IN_PACKAGE');

      // Switching to a package that does not cover the campaign's ads is refused; removing it works.
      const home = await newPackage({ placementIds: ['AD_HOME_TOP'] });
      const body = { campaignName: 'Winter push', startDate: day(0), endDate: day(9) };
      const swap = await t
        .http()
        .put(`/api/v1/admin/ad-campaigns/${campaign.id}`)
        .set(bearer(adminToken))
        .send({ ...body, packageId: home.id });
      expect(swap.status).toBe(422);
      expect(swap.body.error.code).toBe('AD_PLACEMENT_NOT_IN_PACKAGE');
      const cleared = await t
        .http()
        .put(`/api/v1/admin/ad-campaigns/${campaign.id}`)
        .set(bearer(adminToken))
        .send({ ...body, packageId: null })
        .expect(200);
      expect(cleared.body.data).toMatchObject({ package: null, estimate: null });
    });

    it('keeps the package when an edit leaves packageId out', async () => {
      const pkg = await newPackage();
      const campaign = (await newCampaign({ packageId: pkg.id })).body.data as { id: string };
      const res = await t
        .http()
        .put(`/api/v1/admin/ad-campaigns/${campaign.id}`)
        .set(bearer(adminToken))
        .send({ campaignName: 'Renamed', startDate: day(0), endDate: day(9) })
        .expect(200);
      expect(res.body.data.package?.packageId).toBe(pkg.id);
    });
  });

  /** An ad body with a fresh creative, for posting directly. */
  async function adFor(placementIds: string[]): Promise<Record<string, unknown>> {
    return adBody(await uploadCreative(t, adminToken), { placementIds });
  }
});
