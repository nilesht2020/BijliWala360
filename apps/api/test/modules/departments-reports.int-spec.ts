import { REPORT_KEYS } from '@bijliwala/contracts';
import { Types } from 'mongoose';
import { QUEUES } from '../../src/core/queue/queue.registry';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { CompaniesModule } from '../../src/modules/companies/companies.module';
import { GeographyModule, GeographyService } from '../../src/modules/geography/geography.module';
import { NotificationsModule } from '../../src/modules/notifications/notifications.module';
import { ReportExportsService, ReportsModule } from '../../src/modules/reports/reports.module';
import { RolesService } from '../../src/modules/users/roles.service';
import { UsersModule } from '../../src/modules/users/users.module';
import { adminSignIn, seedAdmin, type SeededAdmin } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/** Phase 10: departments (FR-DEP-01), state/city scopes (FR-DEP-02..05) and reports (FR-RPT-01..14). */
describe('Departments, location scopes and reports', () => {
  let t: TestApp;
  let superAdmin: SeededAdmin;
  let superToken: string;
  let mhOps: SeededAdmin;
  let mhToken: string;
  let mhId: string;
  let kaId: string;
  let puneId: string;
  let mhCompanyId: string;
  let kaCompanyId: string;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const api = (path: string) => `/api/v1${path}`;
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    t = await createTestApp({
      realAuth: true,
      imports: [
        UsersModule,
        AuthModule,
        NotificationsModule,
        GeographyModule,
        CompaniesModule,
        ReportsModule,
      ],
    });
    await t.app.get(GeographyService).seed();
    const db = t.connection;
    const mh = await db.collection('states').findOne({ gstStateCode: '27' });
    const ka = await db.collection('states').findOne({ gstStateCode: '29' });
    const pune = await db.collection('cities').findOne({ name: 'Pune' });
    mhId = String(mh!._id);
    kaId = String(ka!._id);
    puneId = String(pune!._id);

    // One client and site in each state; one approved technician in each state.
    const addr = (stateId: string, cityId?: string) => ({
      line1: '1 Road',
      city: 'X',
      state: 'Y',
      pincode: '411001',
      country: 'IN',
      stateId,
      ...(cityId ? { cityId } : {}),
    });
    const company = (name: string, stateId: string, cityId?: string) => ({
      _id: new Types.ObjectId(),
      legalName: name,
      panEnc: { ct: 'x', iv: 'x', tag: 'x', kv: 1 },
      panHash: new Types.ObjectId().toHexString(),
      panLast4: '1234',
      billingAddress: addr(stateId, cityId),
      primaryContactUserId: new Types.ObjectId(),
      status: 'ACTIVE',
      commercialTerms: {},
      blockedProviders: [],
      source: 'SELF',
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const mhCo = company('Pune Plant Pvt Ltd', mhId, puneId);
    const kaCo = company('Bengaluru Works Ltd', kaId);
    mhCompanyId = mhCo._id.toHexString();
    kaCompanyId = kaCo._id.toHexString();
    await db.collection('companies').insertMany([mhCo, kaCo]);
    const mhSite = new Types.ObjectId();
    const kaSite = new Types.ObjectId();
    await db.collection('company_sites').insertMany([
      { _id: mhSite, companyId: mhCo._id, name: 'Pune site', address: addr(mhId, puneId), isActive: true },
      { _id: kaSite, companyId: kaCo._id, name: 'Blr site', address: addr(kaId), isActive: true },
    ]);
    await db.collection('enquiries').insertMany([
      { enquiryNo: 'ENQ-1', companyId: mhCo._id, siteId: mhSite, status: 'NEW', createdAt: new Date() },
      { enquiryNo: 'ENQ-2', companyId: kaCo._id, siteId: kaSite, status: 'NEW', createdAt: new Date() },
    ]);
    await db.collection('professionals').insertMany([
      {
        fullName: 'Asha',
        status: 'APPROVED',
        address: addr(mhId, puneId),
        categoryIds: [],
        createdAt: new Date(),
      },
      { fullName: 'Ravi', status: 'APPROVED', address: addr(kaId), categoryIds: [], createdAt: new Date() },
    ]);

    superAdmin = await seedAdmin(t, ['SUPER_ADMIN']);
    superToken = await adminSignIn(t, t.agent(), superAdmin);
    // An Operations Admin limited to Maharashtra.
    mhOps = await seedAdmin(t, []);
    await t.app
      .get(RolesService)
      .grant(
        mhOps.userId,
        { roleCode: 'OPS_ADMIN', scope: { type: 'STATE', stateId: mhId } },
        { system: 'test' },
      );
    mhToken = await adminSignIn(t, t.agent(), mhOps);
  });

  beforeEach(async () => {
    await t.redis.flushall();
  });

  afterAll(async () => {
    await t?.close();
  });

  describe('departments (FR-DEP-01)', () => {
    it('seeds the ten departments with role templates', async () => {
      const res = await t.http().get(api('/admin/departments')).set(bearer(superToken)).expect(200);
      const codes = (res.body.data as Array<{ code: string }>).map((d) => d.code);
      expect(codes).toHaveLength(10);
      expect(codes).toEqual(expect.arrayContaining(['RECRUITMENT', 'HR', 'FINANCE', 'IT_ADMIN']));
    });

    it('creates a department, applies its template in a city and filters users by it', async () => {
      const dept = await t
        .http()
        .post(api('/admin/departments'))
        .set(bearer(superToken))
        .send({ code: 'FIELD_OPS', name: 'Field Ops', roleCodes: ['SALES_EXECUTIVE'] })
        .expect(201);
      const member = await seedAdmin(t, []);
      const detail = await t
        .http()
        .post(api(`/admin/users/${member.userId}/department-template`))
        .set(bearer(superToken))
        .send({ departmentId: dept.body.data.id, scope: { type: 'CITY', cityId: puneId } })
        .expect(200);
      expect(detail.body.data.departmentIds).toEqual([dept.body.data.id]);
      expect(detail.body.data.assignments).toEqual([
        expect.objectContaining({
          roleCode: 'SALES_EXECUTIVE',
          scope: { type: 'CITY', cityId: puneId },
          scopeLabel: 'Pune, Maharashtra',
        }),
      ]);

      const byDept = await t
        .http()
        .get(api(`/admin/users?departmentId=${dept.body.data.id}`))
        .set(bearer(superToken))
        .expect(200);
      expect(byDept.body.data.map((u: { id: string }) => u.id)).toEqual([member.userId]);
      // Filtering by state also finds grants limited to a city of that state.
      const byState = await t
        .http()
        .get(api(`/admin/users?stateId=${mhId}`))
        .set(bearer(superToken))
        .expect(200);
      expect(byState.body.data.map((u: { id: string }) => u.id).sort()).toEqual(
        [member.userId, mhOps.userId].sort(),
      );

      await t
        .http()
        .delete(api(`/admin/departments/${dept.body.data.id}`))
        .set(bearer(superToken))
        .expect(409);
      const listed = await t.http().get(api('/admin/departments')).set(bearer(superToken)).expect(200);
      expect(listed.body.data.find((d: { code: string }) => d.code === 'FIELD_OPS').memberCount).toBe(1);
    });

    it('refuses department changes without department.manage', async () => {
      await t
        .http()
        .post(api('/admin/departments'))
        .set(bearer(mhToken))
        .send({ code: 'NOPE', name: 'Nope' })
        .expect(403);
    });
  });

  describe('state and city scopes (FR-DEP-02..05)', () => {
    it('only allows administration roles, other than Super Admin, to be limited to a location', async () => {
      const someone = await seedAdmin(t, []);
      const grant = (roleCode: string, scope: object) =>
        t
          .http()
          .post(api(`/admin/users/${someone.userId}/role-assignments`))
          .set(bearer(superToken))
          .send({ roleCode, scope });
      await grant('SUPER_ADMIN', { type: 'STATE', stateId: mhId }).expect(422);
      await grant('COMPANY_ADMIN', { type: 'STATE', stateId: mhId }).expect(422);
      await grant('OPS_ADMIN', { type: 'STATE', stateId: new Types.ObjectId().toHexString() }).expect(404);
      const ok = await grant('OPS_ADMIN', { type: 'STATE', stateId: mhId }).expect(201);
      expect(ok.body.data.scope).toEqual({ type: 'STATE', stateId: mhId });
    });

    it('limits a state admin to the clients in that state and hides others with 404', async () => {
      const list = await t.http().get(api('/admin/companies')).set(bearer(mhToken)).expect(200);
      expect(list.body.data.map((c: { id: string }) => c.id)).toEqual([mhCompanyId]);
      await t
        .http()
        .get(api(`/admin/companies/${mhCompanyId}`))
        .set(bearer(mhToken))
        .expect(200);
      await t
        .http()
        .get(api(`/admin/companies/${kaCompanyId}`))
        .set(bearer(mhToken))
        .expect(404);
      await t
        .http()
        .get(api(`/admin/companies/${kaCompanyId}/sites`))
        .set(bearer(mhToken))
        .expect(404);

      const all = await t.http().get(api('/admin/companies')).set(bearer(superToken)).expect(200);
      expect(all.body.data).toHaveLength(2);
    });

    it('drops permissions that cannot be limited by location and reports the scope in the session', async () => {
      const me = await t.http().get(api('/auth/me')).set(bearer(mhToken)).expect(200);
      expect(me.body.data.scopes).toEqual([{ type: 'STATE', stateId: mhId }]);
      expect(me.body.data.permissions).toEqual(
        expect.arrayContaining(['company.read', 'job.read', 'report.read']),
      );
      // OPS_ADMIN also has attendance.correct and complaint.manage platform-wide, but not here.
      expect(me.body.data.permissions).not.toContain('attendance.correct');
      expect(me.body.data.permissions).not.toContain('complaint.manage');
    });

    it('takes effect on the next request when the grant is revoked (FR-DEP-04)', async () => {
      const temp = await seedAdmin(t, []);
      const a = await t.app
        .get(RolesService)
        .grant(
          temp.userId,
          { roleCode: 'SALES_EXECUTIVE', scope: { type: 'STATE', stateId: kaId } },
          { system: 'test' },
        );
      const token = await adminSignIn(t, t.agent(), temp);
      const list = await t.http().get(api('/admin/companies')).set(bearer(token)).expect(200);
      expect(list.body.data.map((c: { id: string }) => c.id)).toEqual([kaCompanyId]);
      await t.app.get(RolesService).revoke(temp.userId, a._id.toHexString(), { system: 'test' });
      await t.http().get(api('/admin/companies')).set(bearer(token)).expect(401);
    });
  });

  describe('reports (FR-RPT-01..14)', () => {
    it('runs every report for the Super Admin', async () => {
      for (const key of REPORT_KEYS) {
        const res = await t
          .http()
          .get(api(`/admin/reports/${key}`))
          .set(bearer(superToken))
          .expect(200);
        expect(res.body.data).toMatchObject({ key, truncated: false });
        expect(Array.isArray(res.body.data.rows)).toBe(true);
      }
      await t.http().get(api('/admin/reports/nope')).set(bearer(superToken)).expect(404);
    });

    it('hides financial reports from roles without financial access (FR-DEP-03)', async () => {
      const cat = await t.http().get(api('/admin/reports')).set(bearer(mhToken)).expect(200);
      const keys = (cat.body.data as Array<{ key: string }>).map((d) => d.key);
      expect(keys).toContain('by-location');
      expect(keys).not.toContain('receivables');
      expect(keys).not.toContain('revenue-payouts');
      await t.http().get(api('/admin/reports/receivables')).set(bearer(mhToken)).expect(403);
    });

    it('limits report figures to the viewer’s state (FR-RPT-14)', async () => {
      const all = await t.http().get(api('/admin/reports/by-location')).set(bearer(superToken)).expect(200);
      expect(all.body.data.rows.map((r: { location: string }) => r.location).sort()).toEqual([
        'Karnataka',
        'Maharashtra',
      ]);
      const mine = await t.http().get(api('/admin/reports/by-location')).set(bearer(mhToken)).expect(200);
      expect(mine.body.data.locationLimited).toBe(true);
      expect(mine.body.data.rows).toEqual([
        expect.objectContaining({ location: 'Maharashtra', technicians: 1, clients: 1, requirements: 1 }),
      ]);
      // A state filter outside the viewer's area returns nothing rather than other states' data.
      const other = await t
        .http()
        .get(api(`/admin/reports/by-location?stateId=${kaId}`))
        .set(bearer(mhToken))
        .expect(200);
      expect(other.body.data.rows).toEqual([]);
      // Within a state, the report is per city.
      const cities = await t
        .http()
        .get(api(`/admin/reports/by-location?stateId=${mhId}`))
        .set(bearer(superToken))
        .expect(200);
      expect(cities.body.data.rows.map((r: { location: string }) => r.location)).toEqual(['Pune']);

      const clients = await t
        .http()
        .get(api(`/admin/reports/clients?from=${today}&to=${today}`))
        .set(bearer(mhToken))
        .expect(200);
      expect(clients.body.data.totals).toMatchObject({ newClients: 1, requirements: 1 });

      const kpis = await t.http().get(api('/admin/dashboard/kpis')).set(bearer(mhToken)).expect(200);
      expect(kpis.body.data).toMatchObject({
        locationLimited: true,
        approvedTechnicians: 1,
        activeClients: 1,
        openEnquiries: 1,
      });
      expect(kpis.body.data.outstandingPaise).toBeUndefined();
    });

    it('builds exports asynchronously and lets only the requester download them', async () => {
      await t
        .http()
        .post(api('/admin/reports/exports'))
        .set(bearer(mhToken))
        .send({ reportKey: 'by-location', format: 'CSV' })
        .expect(403); // OPS_ADMIN has no report.export
      t.queues.take(QUEUES.SCHEDULED);
      const created = await t
        .http()
        .post(api('/admin/reports/exports'))
        .set(bearer(superToken))
        .send({ reportKey: 'by-location', format: 'XLSX', filters: { stateId: mhId } })
        .expect(201);
      expect(created.body.data.status).toBe('QUEUED');
      const jobs = t.queues.take(QUEUES.SCHEDULED);
      expect(jobs).toEqual([expect.objectContaining({ name: 'reports.export' })]);
      await t
        .http()
        .get(api(`/admin/reports/exports/${created.body.data.id}/download`))
        .set(bearer(superToken))
        .expect(409);

      await t.app.get(ReportExportsService).run(created.body.data.id);
      const mine = await t.http().get(api('/admin/reports/exports')).set(bearer(superToken)).expect(200);
      expect(mine.body.data[0]).toMatchObject({ status: 'READY', rowCount: 1, format: 'XLSX' });
      expect(mine.body.data[0].fileName).toMatch(/^by-location-\d{4}-\d{2}-\d{2}\.xlsx$/);
      const dl = await t
        .http()
        .get(api(`/admin/reports/exports/${created.body.data.id}/download`))
        .set(bearer(superToken))
        .expect(200);
      expect(dl.body.data.url).toEqual(expect.any(String));

      const other = await seedAdmin(t, ['FINANCE_ADMIN']);
      const otherToken = await adminSignIn(t, t.agent(), other);
      await t
        .http()
        .get(api(`/admin/reports/exports/${created.body.data.id}/download`))
        .set(bearer(otherToken))
        .expect(404);

      // Files are removed after the retention period.
      const expired = await t.app.get(ReportExportsService).tick(new Date(Date.now() + 30 * 86_400_000));
      expect(expired.expired).toBe(1);
    });
  });
});
