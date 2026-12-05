import { randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import { AllocationLifecycle, AllocationModule } from '../../src/modules/allocation/allocation.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { CatalogModule } from '../../src/modules/catalog/catalog.module';
import { CompaniesModule } from '../../src/modules/companies/companies.module';
import { DocumentsModule } from '../../src/modules/documents/documents.module';
import { EnquiriesModule } from '../../src/modules/enquiries/enquiries.module';
import { JobsModule } from '../../src/modules/jobs/jobs.module';
import { NotificationsModule } from '../../src/modules/notifications/notifications.module';
import { PersonsModule } from '../../src/modules/persons/persons.module';
import { PlatformModule } from '../../src/modules/platform/platform.module';
import { ProfessionalsModule } from '../../src/modules/professionals/professionals.module';
import { QuotationsModule } from '../../src/modules/quotations/quotations.module';
import { RolesService } from '../../src/modules/users/roles.service';
import { UsersModule } from '../../src/modules/users/users.module';
import { VendorsModule } from '../../src/modules/vendors/vendors.module';
import { WorkOrdersModule } from '../../src/modules/work-orders/work-orders.module';
import { adminSignIn, nextMobile, seedAdmin, signUpViaOtp } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/** Site in Pune; providers are placed relative to it. */
const SITE = { lat: 18.52, lng: 73.85 };

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq += 1)}${randomBytes(3).toString('hex')}`;
const key = (label: string) => `${label}-${uniq()}`;

describe('Phase 5: work orders, matching, invitations, proposals and assignments', () => {
  let t: TestApp;
  let superToken: string;
  let opsToken: string;
  let approverToken: string;
  let approver2Token: string;
  let categoryId: string;
  let skillId: string;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const api = (path: string) => `/api/v1${path}`;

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
      ],
    });
    superToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['SUPER_ADMIN']));
    opsToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['OPS_ADMIN']));
    approverToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['ALLOCATION_APPROVER']));
    approver2Token = await adminSignIn(t, t.agent(), await seedAdmin(t, ['ALLOCATION_APPROVER']));
    categoryId = (
      await t
        .http()
        .post(api('/admin/categories'))
        .set(bearer(superToken))
        .send({ name: 'Electrical' })
        .expect(201)
    ).body.data.id;
    skillId = (
      await t
        .http()
        .post(api('/admin/skills'))
        .set(bearer(superToken))
        .send({ code: 'ELECTRICIAN', name: 'Electrician', categoryIds: [categoryId] })
        .expect(201)
    ).body.data.id;
  });

  beforeEach(async () => {
    await t.redis.flushall();
  });

  afterAll(async () => {
    await t?.close();
  });

  /* ---------------------------------------------------------------- fixtures */

  let panSeq = 3000;
  async function activeCompany() {
    const agent = t.agent();
    const signup = await signUpViaOtp(t, agent, { userType: 'COMPANY', name: 'Priya Shah' });
    panSeq += 1;
    const pan = `PQRST${panSeq}K`;
    const created = await agent
      .post(api('/companies'))
      .set(bearer(signup.accessToken))
      .send({
        legalName: `Plant ${pan}`,
        pan,
        gstin: `27${pan}1Z5`,
        billingAddress: {
          line1: '1 Estate',
          city: 'Pune',
          state: 'Maharashtra',
          stateCode: '27',
          pincode: '411001',
        },
      })
      .expect(201);
    const token = (await agent.post(api('/auth/refresh')).expect(200)).body.data.accessToken as string;
    const site = await t
      .http()
      .post(api('/companies/me/sites'))
      .set(bearer(token))
      .send({
        name: 'Plant 1',
        address: {
          line1: '1 Estate',
          city: 'Pune',
          state: 'Maharashtra',
          stateCode: '27',
          pincode: '411001',
        },
        location: SITE,
        contact: { name: 'Site Manager', mobile: nextMobile() },
      })
      .expect(201);
    await t
      .http()
      .post(api(`/admin/companies/${created.body.data.id}/activate`))
      .set(bearer(superToken))
      .send({})
      .expect(200);
    return { agent, token, companyId: created.body.data.id as string, siteId: site.body.data.id as string };
  }

  type Company = Awaited<ReturnType<typeof activeCompany>>;

  const schedule = (startDate = '2030-01-07', endDate = '2030-02-28') => ({
    startDate,
    endDate,
    weekdays: [1, 2, 3, 4, 5],
    shift: { startMin: 540, endMin: 1080 },
  });

  /** Enquiry → quotation → accept: returns the job, its position and the draft work order. */
  async function acceptedJob(c: Company, headcount: number, dates = schedule()) {
    const enq = await t
      .http()
      .post(api('/enquiries'))
      .set(bearer(c.token))
      .send({
        categoryId,
        siteId: c.siteId,
        lines: [{ skillId, headcount }],
        schedule: dates,
        description: 'Panel wiring',
      })
      .expect(201);
    const q = await t
      .http()
      .post(api(`/admin/enquiries/${enq.body.data.id}/quotations`))
      .set(bearer(opsToken))
      .send({
        siteId: c.siteId,
        lines: [
          {
            skillId,
            description: 'Electrician',
            headcount,
            unit: 'DAY',
            ratePaise: 120_000,
            quantity: 30,
            payRatePaise: 90_000,
          },
        ],
        schedule: dates,
        paymentTerms: { advancePct: 0, milestones: [] },
        terms: 'Net 15',
        validUntil: '2099-12-31',
      })
      .expect(201);
    await t
      .http()
      .post(api(`/admin/quotations/${q.body.data.id}/send`))
      .set(bearer(opsToken))
      .expect(200);
    const accepted = await t
      .http()
      .post(api(`/quotations/${q.body.data.id}/accept`))
      .set(bearer(c.token))
      .set('Idempotency-Key', key('accept'))
      .expect(200);
    const job = await t
      .http()
      .get(api(`/admin/jobs/${accepted.body.data.jobId}`))
      .set(bearer(opsToken))
      .expect(200);
    return {
      jobId: accepted.body.data.jobId as string,
      positionId: job.body.data.positions[0].id as string,
      workOrderId: accepted.body.data.workOrderId as string,
    };
  }

  async function signWorkOrder(c: Company, workOrderId: string) {
    await t
      .http()
      .post(api(`/admin/work-orders/${workOrderId}/issue`))
      .set(bearer(opsToken))
      .set('Idempotency-Key', key('issue'))
      .expect(200);
    return t
      .http()
      .post(api(`/work-orders/${workOrderId}/sign`))
      .set(bearer(c.token))
      .set('Idempotency-Key', key('sign'))
      .send({ signerName: 'Priya Shah', designation: 'Plant Head', accept: true })
      .expect(200);
  }

  async function signedJob(c: Company, headcount: number, dates = schedule()) {
    const job = await acceptedJob(c, headcount, dates);
    await signWorkOrder(c, job.workOrderId);
    return job;
  }

  const performance = { score: 0, ratingAvg: 0, ratingCount: 0, attendanceRate: 0, noShowCount: 0 };

  /** An approved, verified professional (seeded directly: onboarding is covered by onboarding.int-spec). */
  async function professional(
    name: string,
    opts: { dLat?: number; radiusKm?: number; experienceYears?: number } = {},
  ) {
    const user = await signUpViaOtp(t, t.agent(), { userType: 'PROFESSIONAL', name });
    const now = new Date();
    const personId = new Types.ObjectId();
    const proId = new Types.ObjectId();
    await t.connection.collection('persons').insertOne({
      _id: personId,
      fullName: name,
      idType: 'PAN',
      idHash: uniq(),
      idLast4: '1234',
      isActive: true,
      activeRole: { type: 'PROFESSIONAL', refId: proId },
      scheduleVersion: 0,
      createdAt: now,
      updatedAt: now,
    });
    await t.connection.collection('professionals').insertOne({
      _id: proId,
      userId: new Types.ObjectId(user.userId),
      personId,
      fullName: name,
      serviceLocation: { type: 'Point', coordinates: [SITE.lng, SITE.lat + (opts.dLat ?? 0.02)] },
      radiusKm: opts.radiusKm ?? 25,
      experienceYears: opts.experienceYears ?? 5,
      languages: ['Hindi'],
      categoryIds: [new Types.ObjectId(categoryId)],
      skills: [
        { skillId: new Types.ObjectId(skillId), proficiency: 'EXPERT', years: 5, verification: 'VERIFIED' },
      ],
      availability: { weekly: [], blockedDates: [] },
      workPreferences: { availableForWork: true },
      status: 'APPROVED',
      eligibility: { isMatchable: true, verifiedSkillIds: [new Types.ObjectId(skillId)] },
      performance,
      declarations: [],
      qualifications: [],
      version: 0,
      createdAt: now,
      updatedAt: now,
    });
    return {
      token: user.accessToken,
      userId: user.userId,
      proId: proId.toHexString(),
      personId: personId.toHexString(),
    };
  }

  /** An approved vendor with a Vendor Admin login and `workers` active, verified workers. */
  async function vendor(name: string, workers: number) {
    const agent = t.agent();
    const user = await signUpViaOtp(t, agent, { userType: 'VENDOR', name: `${name} admin` });
    const now = new Date();
    const vendorId = new Types.ObjectId();
    await t.connection.collection('vendors').insertOne({
      _id: vendorId,
      legalName: name,
      entityType: 'PROPRIETORSHIP',
      panEnc: { ct: 'x', iv: 'x', tag: 'x', kv: 1 },
      panHash: uniq(),
      panLast4: '1234',
      registeredAddress: { line1: '2 Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      operatingLocations: [
        { label: 'Pune', point: { type: 'Point', coordinates: [SITE.lng, SITE.lat + 0.05] }, radiusKm: 30 },
      ],
      categoryIds: [new Types.ObjectId(categoryId)],
      contacts: [],
      status: 'APPROVED',
      workerCap: null,
      activeWorkerCount: workers,
      eligibility: { isMatchable: true },
      performance: { score: 0, ratingAvg: 0, ratingCount: 0 },
      createdBy: new Types.ObjectId(user.userId),
      version: 0,
      createdAt: now,
      updatedAt: now,
    });
    await t.app
      .get(RolesService)
      .grant(
        user.userId,
        { roleCode: 'VENDOR_ADMIN', scope: { type: 'VENDOR', vendorId: vendorId.toHexString() } },
        { system: 'test' },
      );
    const token = (await agent.post(api('/auth/refresh')).expect(200)).body.data.accessToken as string;
    const workerIds: string[] = [];
    for (let i = 0; i < workers; i += 1) {
      const personId = new Types.ObjectId();
      const workerId = new Types.ObjectId();
      await t.connection.collection('persons').insertOne({
        _id: personId,
        fullName: `${name} worker ${i + 1}`,
        idType: 'PAN',
        idHash: uniq(),
        idLast4: '9999',
        isActive: true,
        activeRole: { type: 'VENDOR_WORKER', refId: workerId, vendorId },
        scheduleVersion: 0,
      });
      await t.connection.collection('vendor_workers').insertOne({
        _id: workerId,
        vendorId,
        personId,
        fullName: `${name} worker ${i + 1}`,
        mobile: nextMobile(),
        identity: { idType: 'PAN', idHash: uniq(), idLast4: '9999' },
        experienceYears: 4 + i,
        skills: [
          {
            skillId: new Types.ObjectId(skillId),
            proficiency: 'INTERMEDIATE',
            years: 4,
            verification: 'VERIFIED',
          },
        ],
        baseLocation: { type: 'Point', coordinates: [SITE.lng, SITE.lat + 0.03] },
        availability: { weekly: [], blockedDates: [] },
        status: 'ACTIVE',
        eligibility: { isMatchable: true, verifiedSkillIds: [new Types.ObjectId(skillId)] },
        version: 0,
        createdAt: now,
        updatedAt: now,
      });
      workerIds.push(workerId.toHexString());
    }
    return { token, vendorId: vendorId.toHexString(), workerIds };
  }

  async function matchRun(jobId: string, positionId: string) {
    const res = await t
      .http()
      .post(api(`/admin/jobs/${jobId}/positions/${positionId}/match-runs`))
      .set(bearer(opsToken))
      .expect(201);
    return res.body.data as {
      id: string;
      candidates: Array<{ kind: string; providerId: string; eligibleWorkerCount?: number; score: number }>;
      excluded: Array<{ providerId: string; reasons: string[]; overridable: boolean }>;
    };
  }

  async function invite(runId: string, candidates: Array<{ kind: string; providerId: string }>) {
    const res = await t
      .http()
      .post(api(`/admin/match-runs/${runId}/invitations`))
      .set(bearer(opsToken))
      .set('Idempotency-Key', key('invite'))
      .send({ candidates })
      .expect(200);
    return res.body.data as {
      created: Array<{ id: string; providerId: string }>;
      skipped: Array<{ providerId: string; reason: string }>;
    };
  }

  const invitationOf = (sent: { created: Array<{ id: string; providerId: string }> }, providerId: string) =>
    sent.created.find((c) => c.providerId === providerId)?.id as string;

  async function interested(token: string, invitationId: string, body: object = { decision: 'INTERESTED' }) {
    return t
      .http()
      .put(api(`/invitations/${invitationId}/response`))
      .set(bearer(token))
      .set('Idempotency-Key', key('respond'))
      .send(body)
      .expect(200);
  }

  function propose(jobId: string, lines: object[], token = opsToken) {
    return t
      .http()
      .post(api(`/admin/jobs/${jobId}/allocation-proposals`))
      .set(bearer(token))
      .send({ lines });
  }

  const submit = (id: string) =>
    t
      .http()
      .post(api(`/admin/allocation-proposals/${id}/submit`))
      .set(bearer(opsToken))
      .set('Idempotency-Key', key('submit'));

  const approve = (id: string, token = approverToken) =>
    t
      .http()
      .post(api(`/admin/allocation-proposals/${id}/approve`))
      .set(bearer(token))
      .set('Idempotency-Key', key('approve'));

  /** One professional, invited and interested, on a fresh signed job. */
  async function readyLine(c: Company, headcount = 1, dates = schedule()) {
    const job = await signedJob(c, headcount, dates);
    const pro = await professional(`Pro ${uniq()}`);
    const run = await matchRun(job.jobId, job.positionId);
    const sent = await invite(run.id, [{ kind: 'PROFESSIONAL', providerId: pro.proId }]);
    const invitationId = invitationOf(sent, pro.proId);
    await interested(pro.token, invitationId);
    return { job, pro, invitationId };
  }

  /* ---------------------------------------------------------------- the 11-stage flow */

  it('runs the full allocation lifecycle (SRS §6.1) end to end', async () => {
    const c = await activeCompany();
    // Stage 1: accepting the quotation creates the job and a draft work order (FR-WO-01).
    const job = await acceptedJob(c, 2);
    let wo = await t
      .http()
      .get(api(`/admin/work-orders/${job.workOrderId}`))
      .set(bearer(opsToken))
      .expect(200);
    expect(wo.body.data).toMatchObject({ status: 'DRAFT', version: 1, totalHeadcount: 2, jobId: job.jobId });
    expect(wo.body.data.terms.lines[0]).toMatchObject({ billRatePaise: 120_000, dutyHours: 9 });
    // Drafts are internal.
    await t
      .http()
      .get(api(`/work-orders/${job.workOrderId}`))
      .set(bearer(c.token))
      .expect(404);
    await t
      .http()
      .patch(api(`/admin/work-orders/${job.workOrderId}`))
      .set(bearer(opsToken))
      .set('If-Match', String(wo.body.data.rev))
      .send({ responsibilities: 'Client provides PPE.', overtimeTerms: '1.5x after 9 hours.' })
      .expect(200);
    const signed = await signWorkOrder(c, job.workOrderId);
    expect(signed.body.data).toMatchObject({
      status: 'CLIENT_SIGNED',
      clientSignature: { name: 'Priya Shah' },
    });
    expect(signed.body.data.clientSignature.ip).toBeTruthy();
    const pdf = await t
      .http()
      .get(api(`/work-orders/${job.workOrderId}/pdf-url`))
      .set(bearer(c.token))
      .expect(200);
    expect(pdf.body.data.url).toBeTruthy();
    // A signed work order is locked.
    await t
      .http()
      .patch(api(`/admin/work-orders/${job.workOrderId}`))
      .set(bearer(opsToken))
      .send({ taxes: 'GST 18%' })
      .expect(422);

    const proA = await professional('Asha', { dLat: 0.02 });
    const proB = await professional('Bilal', { dLat: 0.03 });
    const proFar = await professional('Chetan', { dLat: 0.2, radiusKm: 5 }); // ~22 km away, travels 5 km
    const v = await vendor('Volt Services', 2);

    // Stage 2: matching.
    const run = await matchRun(job.jobId, job.positionId);
    const ids = run.candidates.map((x) => x.providerId);
    expect(ids).toEqual(expect.arrayContaining([proA.proId, proB.proId, v.vendorId]));
    expect(run.candidates.find((x) => x.providerId === v.vendorId)?.eligibleWorkerCount).toBe(2);
    const far = run.excluded.find((e) => e.providerId === proFar.proId);
    expect(far).toMatchObject({ reasons: ['DISTANCE'], overridable: true });
    expect(
      (
        await t
          .http()
          .get(api(`/admin/jobs/${job.jobId}`))
          .set(bearer(opsToken))
      ).body.data.status,
    ).toBe('MATCHING');

    // FR-MAT-05: override with a justification.
    const overridden = await t
      .http()
      .post(api(`/admin/match-runs/${run.id}/overrides`))
      .set(bearer(opsToken))
      .send({
        kind: 'PROFESSIONAL',
        providerId: proFar.proId,
        justification: 'Has own transport for the site.',
      })
      .expect(200);
    expect(overridden.body.data.candidates.map((x: { providerId: string }) => x.providerId)).toContain(
      proFar.proId,
    );

    // Stage 3: invitations.
    const sent = await invite(run.id, [
      { kind: 'PROFESSIONAL', providerId: proA.proId },
      { kind: 'PROFESSIONAL', providerId: proB.proId },
      { kind: 'VENDOR', providerId: v.vendorId },
    ]);
    expect(sent.created).toHaveLength(3);
    expect(
      (
        await t
          .http()
          .get(api(`/admin/jobs/${job.jobId}`))
          .set(bearer(opsToken))
      ).body.data.status,
    ).toBe('ALLOCATING');
    const again = await invite(run.id, [{ kind: 'PROFESSIONAL', providerId: proA.proId }]);
    expect(again.skipped[0]?.reason).toMatch(/already active/);
    const invA = invitationOf(sent, proA.proId);
    const invB = invitationOf(sent, proB.proId);
    const invV = invitationOf(sent, v.vendorId);

    // Stage 4/5: responses. The inbox hides the exact address and the company's rates.
    const inbox = await t.http().get(api('/invitations')).set(bearer(proA.token)).expect(200);
    expect(inbox.body.data).toHaveLength(1);
    expect(inbox.body.data[0].offer).toMatchObject({ areaLabel: 'Pune, Maharashtra' });
    expect(JSON.stringify(inbox.body.data[0])).not.toMatch(/120000|1 Estate/);
    await t
      .http()
      .post(api(`/invitations/${invA}/viewed`))
      .set(bearer(proA.token))
      .expect(200);
    const k1 = key('resp');
    const r1 = await t
      .http()
      .put(api(`/invitations/${invA}/response`))
      .set(bearer(proA.token))
      .set('Idempotency-Key', k1)
      .send({ decision: 'INTERESTED' })
      .expect(200);
    expect(r1.body.data).toMatchObject({
      status: 'RESPONDED_INTERESTED',
      latestResponse: { responseVersion: 1 },
    });
    expect(r1.body.data.latestResponse.availabilitySnapshot).toMatchObject({
      calendarOk: true,
      conflicts: [],
    });
    const replay = await t
      .http()
      .put(api(`/invitations/${invA}/response`))
      .set(bearer(proA.token))
      .set('Idempotency-Key', k1)
      .send({ decision: 'INTERESTED' })
      .expect(200);
    expect(replay.body).toEqual(r1.body);
    // Same answer with a new key is a no-op (no new version).
    const same = await interested(proA.token, invA);
    expect(same.body.data.latestResponse.responseVersion).toBe(1);
    await interested(proB.token, invB, { decision: 'DECLINED', declineReason: 'Away' });
    // Another provider cannot see or answer this invitation.
    await t
      .http()
      .get(api(`/invitations/${invA}`))
      .set(bearer(proB.token))
      .expect(404);
    await t
      .http()
      .get(api(`/invitations/${invA}`))
      .set(bearer(v.token))
      .expect(404);

    const workers = await t
      .http()
      .get(api(`/invitations/${invV}/eligible-workers`))
      .set(bearer(v.token))
      .expect(200);
    expect(workers.body.data.filter((w: { available: boolean }) => w.available)).toHaveLength(2);
    const tooMany = await t
      .http()
      .put(api(`/invitations/${invV}/response`))
      .set(bearer(v.token))
      .set('Idempotency-Key', key('v'))
      .send({ decision: 'INTERESTED', offeredHeadcount: 3 })
      .expect(422);
    expect(tooMany.body.error.code).toBe('OFFERED_HEADCOUNT_EXCEEDS_ELIGIBLE');
    await interested(v.token, invV, {
      decision: 'INTERESTED',
      offeredHeadcount: 1,
      proposedWorkerIds: [v.workerIds[0]],
    });

    // FR-INV-08: responses never create assignments.
    expect(
      await t.connection.collection('assignments').countDocuments({ jobId: new Types.ObjectId(job.jobId) }),
    ).toBe(0);

    // Stage 6: candidates for the proposal.
    const cands = await t
      .http()
      .get(api(`/admin/jobs/${job.jobId}/allocation-candidates?positionId=${job.positionId}`))
      .set(bearer(opsToken))
      .expect(200);
    expect(cands.body.data.map((x: { invitationId: string }) => x.invitationId).sort()).toEqual(
      [invA, invV].sort(),
    );
    const vendorCand = cands.body.data.find((x: { invitationId: string }) => x.invitationId === invV);
    expect(vendorCand).toMatchObject({ remainingHeadcount: 1 });

    // Stage 7/8: proposal with validation. A declined response is blocking.
    const bad = await propose(job.jobId, [
      { positionId: job.positionId, invitationId: invA },
      { positionId: job.positionId, invitationId: invB },
    ]).expect(201);
    expect(bad.body.data.lines[1].validation.blocking[0].code).toBe('RESPONSE_NOT_INTERESTED');
    const badSubmit = await submit(bad.body.data.id).expect(422);
    expect(badSubmit.body.error.code).toBe('RESPONSE_NOT_INTERESTED');
    await t
      .http()
      .post(api(`/admin/allocation-proposals/${bad.body.data.id}/cancel`))
      .set(bearer(opsToken))
      .expect(200);

    const prop = await propose(job.jobId, [
      { positionId: job.positionId, invitationId: invA },
      { positionId: job.positionId, invitationId: invV, workerId: v.workerIds[0] },
    ]).expect(201);
    expect(prop.body.data.summary).toMatchObject({ lines: 2, blocking: 0 });
    const pending = await submit(prop.body.data.id).expect(200);
    expect(pending.body.data.status).toBe('PENDING_APPROVAL');
    const held = (
      await t
        .http()
        .get(api(`/admin/jobs/${job.jobId}`))
        .set(bearer(opsToken))
    ).body.data.positions[0];
    expect(held).toMatchObject({ required: 2, held: 2, confirmed: 0, available: 0 });

    // Stage 9: approval. The creator may not approve (BR-ALC-07); approvers only.
    const self = await approve(prop.body.data.id, opsToken).expect(403);
    expect(self.body.error.code).toBe('FORBIDDEN');
    const done = await approve(prop.body.data.id).expect(200);
    expect(done.body.data).toMatchObject({ job: { status: 'STAFFED' } });
    expect(done.body.data.assignmentIds).toHaveLength(2);

    // Stage 10: assignments, commitments and counters.
    const after = (
      await t
        .http()
        .get(api(`/admin/jobs/${job.jobId}`))
        .set(bearer(opsToken))
    ).body.data.positions[0];
    expect(after).toMatchObject({ held: 0, confirmed: 2, available: 0 });
    const commitments = await t.connection
      .collection('commitments')
      .find({ jobId: new Types.ObjectId(job.jobId) })
      .toArray();
    expect(commitments.map((x) => x.status)).toEqual(['CONFIRMED', 'CONFIRMED']);
    wo = await t
      .http()
      .get(api(`/admin/work-orders/${job.workOrderId}`))
      .set(bearer(opsToken))
      .expect(200);
    expect(wo.body.data.status).toBe('ACTIVE');

    // Stage 11: notifications are queued in the outbox, after commit.
    const events = await t.connection
      .collection('outbox_events')
      .find({ type: { $in: ['allocation.approved', 'assignment.confirmed'] }, 'payload.jobId': job.jobId })
      .toArray();
    expect(events.map((e) => e.type).sort()).toEqual([
      'allocation.approved',
      'assignment.confirmed',
      'assignment.confirmed',
    ]);

    // FR-ASG-03: the provider sees the site address and their pay, the company sees people but no rates.
    const mine = await t.http().get(api('/assignments')).set(bearer(proA.token)).expect(200);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0]).toMatchObject({
      status: 'CONFIRMED',
      payRatePaise: 90_000,
      site: { address: expect.stringContaining('1 Estate') },
    });
    expect(mine.body.data[0].billRatePaise).toBeUndefined();
    const vendorView = await t.http().get(api('/assignments')).set(bearer(v.token)).expect(200);
    expect(vendorView.body.data).toHaveLength(1);
    const companyView = await t
      .http()
      .get(api(`/assignments?jobId=${job.jobId}`))
      .set(bearer(c.token))
      .expect(200);
    expect(companyView.body.data).toHaveLength(2);
    expect(companyView.body.data[0].payRatePaise).toBeUndefined();
    expect(companyView.body.data[0].assignee).toMatchObject({ verified: true });

    // Responses used by an approved proposal are locked (FR-INV-07).
    const locked = await t
      .http()
      .put(api(`/invitations/${invA}/response`))
      .set(bearer(proA.token))
      .set('Idempotency-Key', key('late'))
      .send({ decision: 'DECLINED' })
      .expect(422);
    expect(locked.body.error.code).toBe('INVITATION_LOCKED');

    // FR-VWK-06: an assigned worker cannot be deactivated.
    const deactivate = await t
      .http()
      .delete(api(`/vendors/me/workers/${v.workerIds[0]}`))
      .set(bearer(v.token))
      .expect(422);
    expect(deactivate.body.error.code).toBe('WORKER_HAS_FUTURE_ASSIGNMENTS');
  });

  /* ---------------------------------------------------------------- rules */

  it('blocks approval until the client signs the work order (BR-WO-01)', async () => {
    const c = await activeCompany();
    const job = await acceptedJob(c, 1);
    const pro = await professional('Deepa');
    const run = await matchRun(job.jobId, job.positionId);
    const sent = await invite(run.id, [{ kind: 'PROFESSIONAL', providerId: pro.proId }]);
    await interested(pro.token, invitationOf(sent, pro.proId));
    const prop = await propose(job.jobId, [
      { positionId: job.positionId, invitationId: invitationOf(sent, pro.proId) },
    ]).expect(201);
    await submit(prop.body.data.id).expect(200);
    const res = await approve(prop.body.data.id).expect(422);
    expect(res.body.error.code).toBe('WORK_ORDER_NOT_SIGNED');
    // The proposal stays pending; after signing it can be approved.
    await signWorkOrder(c, job.workOrderId);
    await approve(prop.body.data.id).expect(200);
  });

  it('refuses self-approval with the approve permission when separation is required (BR-ALC-07)', async () => {
    const c = await activeCompany();
    const both = await adminSignIn(t, t.agent(), await seedAdmin(t, ['OPS_ADMIN', 'ALLOCATION_APPROVER']));
    const { job, invitationId } = await readyLine(c);
    const prop = await propose(job.jobId, [{ positionId: job.positionId, invitationId }], both).expect(201);
    await t
      .http()
      .post(api(`/admin/allocation-proposals/${prop.body.data.id}/submit`))
      .set(bearer(both))
      .set('Idempotency-Key', key('s'))
      .expect(200);
    const res = await approve(prop.body.data.id, both).expect(403);
    expect(res.body.error.code).toBe('SELF_APPROVAL_FORBIDDEN');
  });

  it('lets only one of two concurrent approvals win (FR-ALC-07)', async () => {
    const c = await activeCompany();
    const { job, invitationId } = await readyLine(c);
    const prop = await propose(job.jobId, [{ positionId: job.positionId, invitationId }]).expect(201);
    await submit(prop.body.data.id).expect(200);
    const [a, b] = await Promise.all([
      approve(prop.body.data.id),
      approve(prop.body.data.id, approver2Token),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(
      await t.connection.collection('assignments').countDocuments({ jobId: new Types.ObjectId(job.jobId) }),
    ).toBe(1);
  });

  it('never double-books a person across jobs, even under concurrent submits (BR-ALC-04)', async () => {
    const c = await activeCompany();
    const pro = await professional('Esha');
    const jobs = [await signedJob(c, 1), await signedJob(c, 1, schedule('2030-02-01', '2030-03-31'))];
    const proposals: string[] = [];
    for (const job of jobs) {
      const run = await matchRun(job.jobId, job.positionId);
      const sent = await invite(run.id, [{ kind: 'PROFESSIONAL', providerId: pro.proId }]);
      await interested(pro.token, invitationOf(sent, pro.proId));
      const prop = await propose(job.jobId, [
        { positionId: job.positionId, invitationId: invitationOf(sent, pro.proId) },
      ]).expect(201);
      proposals.push(prop.body.data.id);
    }
    const results = await Promise.all(proposals.map((id) => submit(id)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    expect(results.find((r) => r.status === 422)?.body.error.code).toBe('COMMITMENT_CONFLICT');
    const holds = await t.connection
      .collection('commitments')
      .countDocuments({ personId: new Types.ObjectId(pro.personId), status: 'HELD' });
    expect(holds).toBe(1);
    // The matcher now excludes the person from overlapping work.
    const job3 = await signedJob(c, 1, schedule('2030-02-10', '2030-02-20'));
    const run3 = await matchRun(job3.jobId, job3.positionId);
    expect(run3.excluded.find((e) => e.providerId === pro.proId)?.reasons).toContain('COMMITMENT');
  });

  it('never over-allocates a position across proposals (BR-ALC-05)', async () => {
    const c = await activeCompany();
    const job = await signedJob(c, 1);
    const pros = [await professional('Farah'), await professional('Gopal')];
    const run = await matchRun(job.jobId, job.positionId);
    const sent = await invite(
      run.id,
      pros.map((p) => ({ kind: 'PROFESSIONAL', providerId: p.proId })),
    );
    const ids: string[] = [];
    for (const p of pros) {
      await interested(p.token, invitationOf(sent, p.proId));
      const prop = await propose(job.jobId, [
        { positionId: job.positionId, invitationId: invitationOf(sent, p.proId) },
      ]).expect(201);
      ids.push(prop.body.data.id);
    }
    const results = await Promise.all(ids.map((id) => submit(id)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    expect(results.find((r) => r.status === 422)?.body.error.code).toBe('ALLOCATION_CAPACITY_EXCEEDED');
    const pos = (
      await t
        .http()
        .get(api(`/admin/jobs/${job.jobId}`))
        .set(bearer(opsToken))
    ).body.data.positions[0];
    expect(pos).toMatchObject({ required: 1, held: 1, available: 0 });
  });

  it('releases holds on rejection and clones the proposal (FR-ALC-03/09)', async () => {
    const c = await activeCompany();
    const { job, pro, invitationId } = await readyLine(c);
    const prop = await propose(job.jobId, [{ positionId: job.positionId, invitationId }]).expect(201);
    await submit(prop.body.data.id).expect(200);
    const rejected = await t
      .http()
      .post(api(`/admin/allocation-proposals/${prop.body.data.id}/reject`))
      .set(bearer(approverToken))
      .send({ reason: 'Prefer someone closer' })
      .expect(200);
    expect(rejected.body.data).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'Prefer someone closer',
    });
    const pos = (
      await t
        .http()
        .get(api(`/admin/jobs/${job.jobId}`))
        .set(bearer(opsToken))
    ).body.data.positions[0];
    expect(pos).toMatchObject({ held: 0, available: 1 });
    expect(
      await t.connection
        .collection('commitments')
        .countDocuments({ personId: new Types.ObjectId(pro.personId), status: { $ne: 'RELEASED' } }),
    ).toBe(0);
    await approve(prop.body.data.id).expect(409);
    const clone = await t
      .http()
      .post(api(`/admin/allocation-proposals/${prop.body.data.id}/clone`))
      .set(bearer(opsToken))
      .expect(201);
    expect(clone.body.data).toMatchObject({
      status: 'DRAFT',
      clonedFromId: prop.body.data.id,
      summary: { blocking: 0 },
    });
    await submit(clone.body.data.id).expect(200);
    await approve(clone.body.data.id).expect(200);
  });

  it('requires acknowledging warnings before submit (FR-ALC-05)', async () => {
    const c = await activeCompany();
    const { job, pro, invitationId } = await readyLine(c);
    await t.connection
      .collection('professionals')
      .updateOne(
        { _id: new Types.ObjectId(pro.proId) },
        { $set: { 'performance.ratingAvg': 2.1, 'performance.ratingCount': 4 } },
      );
    const prop = await propose(job.jobId, [{ positionId: job.positionId, invitationId }]).expect(201);
    expect(prop.body.data.lines[0].validation.warnings[0]).toMatchObject({
      code: 'LOW_RATING',
      acknowledged: false,
    });
    const res = await submit(prop.body.data.id).expect(422);
    expect(res.body.error.code).toBe('UNACKNOWLEDGED_WARNINGS');
    await t
      .http()
      .post(api(`/admin/allocation-proposals/${prop.body.data.id}/warnings/ack`))
      .set(bearer(opsToken))
      .send({ lineId: 'L1', codes: ['LOW_RATING'] })
      .expect(200);
    await submit(prop.body.data.id).expect(200);
  });

  it('revalidates at approval: a provider suspended after submission blocks it (FR-ALC-04 (a))', async () => {
    const c = await activeCompany();
    const { job, pro, invitationId } = await readyLine(c);
    const prop = await propose(job.jobId, [{ positionId: job.positionId, invitationId }]).expect(201);
    await submit(prop.body.data.id).expect(200);
    await t.connection
      .collection('professionals')
      .updateOne(
        { _id: new Types.ObjectId(pro.proId) },
        { $set: { status: 'SUSPENDED', 'eligibility.isMatchable': false } },
      );
    const res = await approve(prop.body.data.id).expect(422);
    expect(res.body.error.code).toBe('PROVIDER_NOT_ELIGIBLE');
    expect(res.body.error.details[0]).toMatchObject({ lineId: 'L1' });
    const still = await t
      .http()
      .get(api(`/admin/allocation-proposals/${prop.body.data.id}`))
      .set(bearer(approverToken))
      .expect(200);
    expect(still.body.data.status).toBe('PENDING_APPROVAL');
  });

  it('replaces an assigned person in one transaction (FR-ASG-04)', async () => {
    const c = await activeCompany();
    const job = await signedJob(c, 1);
    const [p1, p2] = [await professional('Hari'), await professional('Indu')];
    const run = await matchRun(job.jobId, job.positionId);
    const sent = await invite(
      run.id,
      [p1, p2].map((p) => ({ kind: 'PROFESSIONAL', providerId: p.proId })),
    );
    await interested(p1.token, invitationOf(sent, p1.proId));
    await interested(p2.token, invitationOf(sent, p2.proId));
    const prop = await propose(job.jobId, [
      { positionId: job.positionId, invitationId: invitationOf(sent, p1.proId) },
    ]).expect(201);
    await submit(prop.body.data.id).expect(200);
    const [oldId] = (await approve(prop.body.data.id).expect(200)).body.data.assignmentIds as string[];

    const repl = await t
      .http()
      .post(api(`/admin/assignments/${oldId}/replacement-proposal`))
      .set(bearer(opsToken))
      .send({ invitationId: invitationOf(sent, p2.proId) })
      .expect(201);
    expect(repl.body.data).toMatchObject({
      type: 'REPLACEMENT',
      replacesAssignmentId: oldId,
      summary: { blocking: 0 },
    });
    await submit(repl.body.data.id).expect(200);
    const done = await approve(repl.body.data.id).expect(200);
    const old = await t
      .http()
      .get(api(`/admin/assignments/${oldId}`))
      .set(bearer(opsToken))
      .expect(200);
    expect(old.body.data).toMatchObject({
      status: 'REPLACED',
      replacedById: done.body.data.assignmentIds[0],
    });
    const pos = (
      await t
        .http()
        .get(api(`/admin/jobs/${job.jobId}`))
        .set(bearer(opsToken))
    ).body.data.positions[0];
    expect(pos).toMatchObject({ required: 1, confirmed: 1, held: 0 });
    expect(
      await t.connection
        .collection('commitments')
        .countDocuments({ personId: new Types.ObjectId(p1.personId), status: 'CONFIRMED' }),
    ).toBe(0);
  });

  it('handles provider cancellation requests through an admin (FR-ASG-05/06)', async () => {
    const c = await activeCompany();
    const { job, pro, invitationId } = await readyLine(c);
    const prop = await propose(job.jobId, [{ positionId: job.positionId, invitationId }]).expect(201);
    await submit(prop.body.data.id).expect(200);
    const [assignmentId] = (await approve(prop.body.data.id).expect(200)).body.data.assignmentIds as string[];

    const req = await t
      .http()
      .post(api(`/assignments/${assignmentId}/change-requests`))
      .set(bearer(pro.token))
      .send({ type: 'CANCELLATION', reason: 'Family emergency at home town' })
      .expect(201);
    const dup = await t
      .http()
      .post(api(`/assignments/${assignmentId}/change-requests`))
      .set(bearer(pro.token))
      .send({ type: 'CANCELLATION', reason: 'Family emergency at home town' })
      .expect(409);
    expect(dup.body.error.code).toBe('CHANGE_REQUEST_EXISTS');
    // The provider cannot cancel directly.
    await t
      .http()
      .post(api(`/admin/assignments/${assignmentId}/cancel`))
      .set(bearer(pro.token))
      .send({ reason: 'self' })
      .expect(403);
    const queue = await t
      .http()
      .get(api('/admin/assignment-change-requests?status=OPEN'))
      .set(bearer(opsToken))
      .expect(200);
    expect(queue.body.data.map((r: { id: string }) => r.id)).toContain(req.body.data.id);
    await t
      .http()
      .post(api(`/admin/assignment-change-requests/${req.body.data.id}/approve`))
      .set(bearer(opsToken))
      .send({ note: 'Approved' })
      .expect(200);
    const a = await t
      .http()
      .get(api(`/admin/assignments/${assignmentId}`))
      .set(bearer(opsToken))
      .expect(200);
    expect(a.body.data.status).toBe('CANCELLED');
    const j = (
      await t
        .http()
        .get(api(`/admin/jobs/${job.jobId}`))
        .set(bearer(opsToken))
    ).body.data;
    expect(j.status).toBe('PARTIALLY_STAFFED');
    expect(j.positions[0]).toMatchObject({ confirmed: 0, available: 1 });
  });

  it('withdraws, cancels and releases everything when a job is cancelled (FR-JOB-06)', async () => {
    const c = await activeCompany();
    const job = await signedJob(c, 2);
    const [p1, p2] = [await professional('Jaya'), await professional('Kiran')];
    const run = await matchRun(job.jobId, job.positionId);
    const sent = await invite(
      run.id,
      [p1, p2].map((p) => ({ kind: 'PROFESSIONAL', providerId: p.proId })),
    );
    await interested(p1.token, invitationOf(sent, p1.proId));
    const prop = await propose(job.jobId, [
      { positionId: job.positionId, invitationId: invitationOf(sent, p1.proId) },
    ]).expect(201);
    await submit(prop.body.data.id).expect(200);
    await approve(prop.body.data.id).expect(200);

    await t
      .http()
      .post(api(`/admin/jobs/${job.jobId}/cancel`))
      .set(bearer(opsToken))
      .send({ reason: 'Client project dropped' })
      .expect(200);
    await t.app.get(AllocationLifecycle).onJobCancelled(job.jobId, 'Client project dropped');
    const invs = await t.connection
      .collection('invitations')
      .find({ jobId: new Types.ObjectId(job.jobId) })
      .toArray();
    const byPro = new Map(invs.map((i) => [String(i.recipient.professionalId), i.status]));
    expect(byPro.get(p2.proId)).toBe('WITHDRAWN');
    const assignments = await t.connection
      .collection('assignments')
      .find({ jobId: new Types.ObjectId(job.jobId) })
      .toArray();
    expect(assignments.map((a) => a.status)).toEqual(['CANCELLED']);
    expect(
      await t.connection
        .collection('commitments')
        .countDocuments({ jobId: new Types.ObjectId(job.jobId), status: { $ne: 'RELEASED' } }),
    ).toBe(0);
  });

  it('expires unanswered invitations after the deadline (FR-INV-09)', async () => {
    const c = await activeCompany();
    const job = await signedJob(c, 1);
    const pro = await professional('Lata');
    const run = await matchRun(job.jobId, job.positionId);
    const sent = await invite(run.id, [{ kind: 'PROFESSIONAL', providerId: pro.proId }]);
    const id = invitationOf(sent, pro.proId);
    await t.connection
      .collection('invitations')
      .updateOne({ _id: new Types.ObjectId(id) }, { $set: { deadlineAt: new Date(Date.now() - 1000) } });
    const late = await t
      .http()
      .put(api(`/invitations/${id}/response`))
      .set(bearer(pro.token))
      .set('Idempotency-Key', key('late'))
      .send({ decision: 'INTERESTED' })
      .expect(422);
    expect(late.body.error.code).toBe('INVITATION_DEADLINE_PASSED');
    expect(await t.app.get(AllocationLifecycle).expireInvitations()).toBeGreaterThanOrEqual(1);
    const inv = await t
      .http()
      .get(api(`/invitations/${id}`))
      .set(bearer(pro.token))
      .expect(200);
    expect(inv.body.data.status).toBe('EXPIRED');
  });

  it('enforces roles and tenant scope (AC-20)', async () => {
    const c1 = await activeCompany();
    const c2 = await activeCompany();
    const job = await acceptedJob(c1, 1);
    const pro = await professional('Mohan');
    // Providers and companies cannot run admin allocation endpoints.
    await t
      .http()
      .post(api(`/admin/jobs/${job.jobId}/positions/${job.positionId}/match-runs`))
      .set(bearer(pro.token))
      .expect(403);
    await t
      .http()
      .post(api(`/admin/jobs/${job.jobId}/positions/${job.positionId}/match-runs`))
      .set(bearer(c1.token))
      .expect(403);
    // The approver cannot propose; ops cannot approve.
    await propose(
      job.jobId,
      [{ positionId: job.positionId, invitationId: new Types.ObjectId().toHexString() }],
      approverToken,
    ).expect(403);
    // Another company's work order is not visible, and cannot be signed.
    await t
      .http()
      .post(api(`/admin/work-orders/${job.workOrderId}/issue`))
      .set(bearer(opsToken))
      .set('Idempotency-Key', key('i'))
      .expect(200);
    await t
      .http()
      .get(api(`/work-orders/${job.workOrderId}`))
      .set(bearer(c2.token))
      .expect(404);
    await t
      .http()
      .post(api(`/work-orders/${job.workOrderId}/sign`))
      .set(bearer(c2.token))
      .set('Idempotency-Key', key('s'))
      .send({ signerName: 'Intruder', designation: 'None', accept: true })
      .expect(404);
    // A company user without the sign permission cannot sign; a provider cannot read work orders.
    await t.http().get(api('/work-orders')).set(bearer(pro.token)).expect(403);
    // Amending supersedes the issued version with a new draft (FR-WO-02).
    const amended = await t
      .http()
      .post(api(`/admin/work-orders/${job.workOrderId}/amend`))
      .set(bearer(opsToken))
      .expect(200);
    expect(amended.body.data).toMatchObject({ version: 2, status: 'DRAFT', supersedesId: job.workOrderId });
    const old = await t
      .http()
      .get(api(`/admin/work-orders/${job.workOrderId}`))
      .set(bearer(opsToken))
      .expect(200);
    expect(old.body.data).toMatchObject({ status: 'AMENDED', isLatest: false });
  });

  it('resolves invitation deep links to the app without leaking anything', async () => {
    const res = await t.http().get(api('/i/not-a-token')).expect(302);
    expect(res.headers.location).toBe('http://web.test/provider/invitations');
  });
});
