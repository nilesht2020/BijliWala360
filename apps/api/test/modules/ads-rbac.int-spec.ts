import { AD_PLACEMENT_IDS, SYSTEM_ROLES } from '@bijliwala/contracts';
import { AdsModule } from '../../src/modules/ads/ads.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { adminSignIn, seedAdmin, signUpViaOtp, type SeededAdmin } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/**
 * Advertisement Management RBAC (Phase 3): real roles, real sign-in, real permission resolver.
 * SUPER_ADMIN = everything, AD_ADMIN = manage, AD_ANALYST = read-only, other staff = nothing.
 */
describe('Advertisement RBAC', () => {
  let t: TestApp;
  const tokens: Record<'super' | 'adAdmin' | 'analyst' | 'ops', string> = {
    super: '',
    adAdmin: '',
    analyst: '',
    ops: '',
  };
  let adAdmin: SeededAdmin;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    t = await createTestApp({ realAuth: true, imports: [UsersModule, AuthModule, AdsModule] });
    adAdmin = await seedAdmin(t, ['AD_ADMIN']);
    const admins: Record<keyof typeof tokens, SeededAdmin> = {
      super: await seedAdmin(t, ['SUPER_ADMIN']),
      adAdmin,
      analyst: await seedAdmin(t, ['AD_ANALYST']),
      ops: await seedAdmin(t, ['OPS_ADMIN']),
    };
    for (const key of Object.keys(admins) as Array<keyof typeof tokens>) {
      tokens[key] = await adminSignIn(t, t.agent(), admins[key]);
    }
  });

  beforeEach(async () => {
    await t.redis.flushall(); // rate-limit buckets
  });

  afterAll(async () => {
    await t?.close();
  });

  it('seeds the advertising roles with the contract permissions', async () => {
    const res = await t.http().get('/api/v1/admin/roles').set(bearer(tokens.super)).expect(200);
    const roles = res.body.data as Array<{ code: string; permissions: string[]; isSystem: boolean }>;
    for (const code of ['AD_ADMIN', 'AD_ANALYST']) {
      const seeded = roles.find((r) => r.code === code);
      const expected = SYSTEM_ROLES.find((r) => r.code === code)?.permissions ?? [];
      expect(seeded?.isSystem).toBe(true);
      expect([...(seeded?.permissions ?? [])].sort()).toEqual([...expected].sort());
    }
  });

  describe('reading placements', () => {
    it.each(['super', 'adAdmin', 'analyst'] as const)('is allowed for %s', async (who) => {
      const res = await t.http().get('/api/v1/admin/ad-placements').set(bearer(tokens[who])).expect(200);
      expect((res.body.data as Array<{ placementId: string }>).map((p) => p.placementId)).toEqual([
        ...AD_PLACEMENT_IDS,
      ]);
      await t.http().get('/api/v1/admin/ad-placements/AD_HOME_TOP').set(bearer(tokens[who])).expect(200);
    });

    it('is forbidden for staff without an ad role', async () => {
      const res = await t.http().get('/api/v1/admin/ad-placements').set(bearer(tokens.ops)).expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('is forbidden for portal users and requires sign-in', async () => {
      const provider = await signUpViaOtp(t, t.agent());
      await t.http().get('/api/v1/admin/ad-placements').set(bearer(provider.accessToken)).expect(403);
      await t.http().get('/api/v1/admin/ad-placements').expect(401);
    });

    it('returns 404 for a placement that is not in the registry', async () => {
      const res = await t
        .http()
        .get('/api/v1/admin/ad-placements/AD_ARTICLE_TOP')
        .set(bearer(tokens.super))
        .expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('advertisement settings', () => {
    it('lists only ads.* keys to every ad role', async () => {
      for (const who of ['super', 'adAdmin', 'analyst'] as const) {
        const res = await t.http().get('/api/v1/admin/ad-settings').set(bearer(tokens[who])).expect(200);
        const keys = (res.body.data as Array<{ key: string }>).map((e) => e.key);
        expect(keys).toContain('ads.approvalRequired');
        expect(keys.every((k) => k.startsWith('ads.'))).toBe(true);
      }
      await t.http().get('/api/v1/admin/ad-settings').set(bearer(tokens.ops)).expect(403);
    });

    it.each(['adAdmin', 'analyst', 'ops'] as const)('cannot be changed by %s', async (who) => {
      await t
        .http()
        .put('/api/v1/admin/ad-settings/ads.approvalRequired')
        .set(bearer(tokens[who]))
        .send({ value: false })
        .expect(403);
    });

    it('can be changed by the Super Admin, validated, versioned and audited', async () => {
      const ok = await t
        .http()
        .put('/api/v1/admin/ad-settings/ads.clickDedupeSeconds')
        .set(bearer(tokens.super))
        .set('If-Match', '0')
        .send({ value: 60 })
        .expect(200);
      expect(ok.body.data).toMatchObject({ key: 'ads.clickDedupeSeconds', value: 60, version: 1 });

      await t
        .http()
        .put('/api/v1/admin/ad-settings/ads.clickDedupeSeconds')
        .set(bearer(tokens.super))
        .set('If-Match', '0')
        .send({ value: 90 })
        .expect(409);

      const bad = await t
        .http()
        .put('/api/v1/admin/ad-settings/ads.clickDedupeSeconds')
        .set(bearer(tokens.super))
        .send({ value: -1 })
        .expect(400);
      expect(bad.body.error.code).toBe('VALIDATION_FAILED');

      const audit = await t.connection
        .collection('audit_logs')
        .findOne({ action: 'config.update', entityId: 'ads.clickDedupeSeconds' });
      expect(audit).toMatchObject({ entityType: 'BusinessSetting', after: { value: 60, version: 1 } });
    });

    it('cannot reach other business settings', async () => {
      const res = await t
        .http()
        .put('/api/v1/admin/ad-settings/otp.ttlSeconds')
        .set(bearer(tokens.super))
        .send({ value: 120 })
        .expect(404);
      expect(res.body.error.code).toBe('CONFIG_KEY_UNKNOWN');
    });
  });

  describe('privilege escalation', () => {
    it('the Advertising Admin cannot grant itself roles or edit roles', async () => {
      await t
        .http()
        .post(`/api/v1/admin/users/${adAdmin.userId}/role-assignments`)
        .set(bearer(tokens.adAdmin))
        .send({ roleCode: 'SUPER_ADMIN', scope: { type: 'PLATFORM' } })
        .expect(403);

      const roles = await t.http().get('/api/v1/admin/roles').set(bearer(tokens.super)).expect(200);
      const adRole = (roles.body.data as Array<{ id: string; code: string }>).find(
        (r) => r.code === 'AD_ADMIN',
      );
      await t
        .http()
        .patch(`/api/v1/admin/roles/${adRole?.id}`)
        .set(bearer(tokens.adAdmin))
        .send({ permissions: ['ad.read', 'ad.approve'] })
        .expect(403);
      await t.http().get('/api/v1/admin/users').set(bearer(tokens.adAdmin)).expect(403);
    });
  });
});
