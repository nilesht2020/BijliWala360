import { Types } from 'mongoose';
import { AllocationModule } from '../../src/modules/allocation/allocation.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { CatalogModule } from '../../src/modules/catalog/catalog.module';
import { CompaniesModule } from '../../src/modules/companies/companies.module';
import { DocumentsModule } from '../../src/modules/documents/documents.module';
import { EnquiriesModule } from '../../src/modules/enquiries/enquiries.module';
import { ExecutionModule } from '../../src/modules/execution/execution.module';
import { FinanceOpsModule } from '../../src/modules/finance/finance-ops.module';
import { JobsModule } from '../../src/modules/jobs/jobs.module';
import { NotificationsModule } from '../../src/modules/notifications/notifications.module';
import { PersonsModule } from '../../src/modules/persons/persons.module';
import { PlatformModule } from '../../src/modules/platform/platform.module';
import { PrivacyModule } from '../../src/modules/privacy/privacy.module';
import { ProfessionalsModule } from '../../src/modules/professionals/professionals.module';
import { QuotationsModule } from '../../src/modules/quotations/quotations.module';
import { ReportsModule } from '../../src/modules/reports/reports.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { VendorsModule } from '../../src/modules/vendors/vendors.module';
import { WorkOrdersModule } from '../../src/modules/work-orders/work-orders.module';
import { createTestApp, type TestApp } from '../setup/harness';
import { api, bearer, createAllocationFixtures, key, runningSchedule } from '../support/allocation-fixtures';

/**
 * Phase 11 hardening: an IDOR sweep (OWASP ASVS V4.2). Another company, a technician and a
 * signed-out caller try to read or change company A's records by ID. Each attempt must be refused
 * (401, 403 or 404) and must never succeed. Module suites check the details; this checks breadth.
 */
describe('Tenant isolation (IDOR sweep)', () => {
  let t: TestApp;
  let fx: Awaited<ReturnType<typeof createAllocationFixtures>>;

  beforeAll(async () => {
    t = await createTestApp({
      realAuth: true,
      imports: [
        UsersModule,
        AuthModule,
        NotificationsModule,
        PlatformModule,
        CatalogModule,
        DocumentsModule,
        CompaniesModule,
        EnquiriesModule,
        JobsModule,
        QuotationsModule,
        WorkOrdersModule,
        PersonsModule,
        ProfessionalsModule,
        VendorsModule,
        AllocationModule,
        ExecutionModule,
        FinanceOpsModule,
        ReportsModule,
        PrivacyModule,
      ],
    });
    fx = await createAllocationFixtures(t);
  });

  beforeEach(async () => {
    await t.redis.flushall();
  });

  afterAll(() => t.close());

  it("refuses every cross-tenant read and write on another company's records", async () => {
    const a = await fx.activeCompany();
    const b = await fx.activeCompany();
    const tech = await fx.professional('Outsider Tech');
    const { jobId, workOrderId } = await fx.signedJob(a, 1, runningSchedule(0, 5));

    const db = t.connection;
    const companyA = new Types.ObjectId(a.companyId);
    const enquiry = await db.collection('enquiries').findOne({ companyId: companyA });
    const quotation = await db.collection('quotations').findOne({ companyId: companyA });
    expect(enquiry && quotation).toBeTruthy();
    const enquiryId = enquiry!._id.toHexString();
    const quotationId = quotation!._id.toHexString();

    // A fabricated invoice for company A (finance flows are covered in finance.int-spec).
    const invoiceId = new Types.ObjectId();
    await db.collection('invoices').insertOne({
      _id: invoiceId,
      companyId: companyA,
      invoiceNo: `INV-IDOR-${key('n')}`,
      status: 'ISSUED',
      totalPaise: 100_00,
      balancePaise: 100_00,
      lines: [],
      createdAt: new Date(),
    });

    type Probe = [method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, body?: object];
    const probes: Probe[] = [
      ['get', `/enquiries/${enquiryId}`],
      ['post', `/enquiries/${enquiryId}/cancel`, { reason: 'not mine' }],
      ['get', `/quotations/${quotationId}`],
      ['get', `/quotations/${quotationId}/pdf-url`],
      ['post', `/quotations/${quotationId}/accept`, {}],
      ['post', `/quotations/${quotationId}/revision-request`, { reason: 'Please change the rate' }],
      ['post', `/quotations/${quotationId}/comments`, { text: 'hello' }],
      ['get', `/jobs/${jobId}`],
      ['post', `/jobs/${jobId}/cancel`, { reason: 'not mine' }],
      ['post', `/jobs/${jobId}/hold`, { reason: 'not mine' }],
      ['get', `/work-orders/${workOrderId}`],
      ['get', `/work-orders/${workOrderId}/pdf-url`],
      [
        'post',
        `/work-orders/${workOrderId}/sign`,
        { signerName: 'Mallory', designation: 'Manager', accept: true },
      ],
      ['patch', `/companies/me/sites/${a.siteId}`, { name: 'Hijacked' }],
      ['get', `/invoices/${invoiceId.toHexString()}`],
      ['get', `/invoices/${invoiceId.toHexString()}/pdf-url`],
    ];
    // A company or technician must not reach staff endpoints for A's records either.
    const staffProbes: Probe[] = [
      ['get', `/admin/companies/${a.companyId}`],
      ['get', `/admin/companies/${a.companyId}/users`],
      ['post', `/admin/companies/${a.companyId}/suspend`, { reason: 'x' }],
      ['get', `/admin/jobs/${jobId}`],
      ['get', `/admin/enquiries/${enquiryId}`],
      ['get', `/admin/work-orders/${workOrderId}`],
      ['get', `/admin/invoices/${invoiceId.toHexString()}`],
      ['get', '/admin/users'],
      ['get', '/admin/privacy-requests'],
      ['get', '/admin/reports/by-location'],
    ];

    const failures: string[] = [];
    const attempt = async (who: string, token: string | null, [method, path, body]: Probe) => {
      let req = t.http()[method](api(path)).set('Idempotency-Key', key('idor'));
      if (token) req = req.set(bearer(token));
      const res = await (body ? req.send(body) : req);
      if (![401, 403, 404].includes(res.status))
        failures.push(`${who} ${method.toUpperCase()} ${path} -> ${res.status}`);
    };

    for (const probe of probes) {
      await attempt('company B', b.token, probe);
      await attempt('technician', tech.token, probe);
      await attempt('anonymous', null, probe);
    }
    for (const probe of staffProbes) {
      await attempt('company A', a.token, probe);
      await attempt('technician', tech.token, probe);
    }
    expect(failures).toEqual([]);

    // Nothing changed hands: A still sees its own records and its site name is intact.
    await t
      .http()
      .get(api(`/jobs/${jobId}`))
      .set(bearer(a.token))
      .expect(200);
    await t
      .http()
      .get(api(`/work-orders/${workOrderId}`))
      .set(bearer(a.token))
      .expect(200);
    const site = await db.collection('company_sites').findOne({ _id: new Types.ObjectId(a.siteId) });
    expect(site?.name).toBe('Plant 1');
  }, 300_000);

  it("never lists another company's records in the caller's own lists", async () => {
    const a = await fx.activeCompany();
    const b = await fx.activeCompany();
    const { jobId } = await fx.signedJob(a, 1, runningSchedule(0, 5));
    for (const path of ['/jobs', '/enquiries', '/work-orders', '/companies/me/sites', '/invoices']) {
      const res = await t
        .http()
        .get(api(`${path}?pageSize=100`))
        .set(bearer(b.token))
        .expect(200);
      const text = JSON.stringify(res.body.data);
      expect(text).not.toContain(jobId);
      expect(text).not.toContain(a.siteId);
      expect(text).not.toContain(a.companyId);
    }
  }, 120_000);
});
