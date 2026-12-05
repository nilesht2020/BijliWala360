import { randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import { RolesService } from '../../src/modules/users/roles.service';
import { adminSignIn, nextMobile, seedAdmin, signUpViaOtp } from '../setup/auth-helpers';
import type { TestApp } from '../setup/harness';

/**
 * Fixtures for flows that need staffed jobs (Phase 5 allocation and later): an active company
 * with a site, a quotation-accepted job with a signed work order, approved providers seeded
 * directly (onboarding is covered by onboarding.int-spec), and the allocation steps.
 */

export const SITE = { lat: 18.52, lng: 73.85 };

let seq = 0;
export const uniq = () => `${Date.now().toString(36)}${(seq += 1)}${randomBytes(3).toString('hex')}`;
export const key = (label: string) => `${label}-${uniq()}`;
export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
export const api = (path: string) => `/api/v1${path}`;

export interface Schedule {
  startDate: string;
  endDate: string;
  weekdays: number[];
  shift: { startMin: number; endMin: number };
}

/** Local IST date and minute now (tests run against the default site time zone). */
export function istNow(offsetMinutes = 0): { date: string; minute: number } {
  const at = new Date(Date.now() + offsetMinutes * 60_000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minute: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * A schedule running today, every day, whose shift started `startedMinutesAgo` ago (8 hours long,
 * possibly crossing midnight). Ends `days` later.
 */
export function runningSchedule(startedMinutesAgo: number, days = 10): Schedule {
  const now = istNow(-startedMinutesAgo);
  const startMin = now.minute;
  return {
    startDate: now.date,
    endDate: addDays(now.date, days),
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    shift: { startMin, endMin: (startMin + 480) % 1440 },
  };
}

export async function createAllocationFixtures(t: TestApp) {
  const superToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['SUPER_ADMIN']));
  const opsToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['OPS_ADMIN']));
  const approverToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['ALLOCATION_APPROVER']));
  const categoryId = (
    await t
      .http()
      .post(api('/admin/categories'))
      .set(bearer(superToken))
      .send({ name: `Electrical ${uniq()}` })
      .expect(201)
  ).body.data.id as string;
  const skillId = (
    await t
      .http()
      .post(api('/admin/skills'))
      .set(bearer(superToken))
      .send({
        code: `EL${uniq()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 8)}`,
        name: 'Electrician',
        categoryIds: [categoryId],
      })
      .expect(201)
  ).body.data.id as string;

  let panSeq = 5000 + Math.floor(Math.random() * 4000);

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

  /** Enquiry → quotation → accept → issue and sign the work order. */
  async function signedJob(
    c: Company,
    headcount: number,
    schedule: Schedule,
    opts: { advancePct?: number } = {},
  ) {
    const enq = await t
      .http()
      .post(api('/enquiries'))
      .set(bearer(c.token))
      .send({
        categoryId,
        siteId: c.siteId,
        lines: [{ skillId, headcount }],
        schedule,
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
            quantity: 10,
            payRatePaise: 90_000,
          },
        ],
        schedule,
        paymentTerms: { advancePct: opts.advancePct ?? 0, milestones: [] },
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
    const workOrderId = accepted.body.data.workOrderId as string;
    await t
      .http()
      .post(api(`/admin/work-orders/${workOrderId}/issue`))
      .set(bearer(opsToken))
      .set('Idempotency-Key', key('issue'))
      .expect(200);
    await t
      .http()
      .post(api(`/work-orders/${workOrderId}/sign`))
      .set(bearer(c.token))
      .set('Idempotency-Key', key('sign'))
      .send({ signerName: 'Priya Shah', designation: 'Plant Head', accept: true })
      .expect(200);
    const job = await t
      .http()
      .get(api(`/admin/jobs/${accepted.body.data.jobId}`))
      .set(bearer(opsToken))
      .expect(200);
    return {
      jobId: accepted.body.data.jobId as string,
      positionId: job.body.data.positions[0].id as string,
      workOrderId,
    };
  }

  const performance = { score: 0, ratingAvg: 0, ratingCount: 0, attendanceRate: 0, noShowCount: 0 };

  async function professional(name: string) {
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
    });
    await t.connection.collection('professionals').insertOne({
      _id: proId,
      userId: new Types.ObjectId(user.userId),
      personId,
      fullName: name,
      serviceLocation: { type: 'Point', coordinates: [SITE.lng, SITE.lat + 0.02] },
      radiusKm: 25,
      experienceYears: 5,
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
    const personIds: string[] = [];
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
      personIds.push(personId.toHexString());
    }
    return { token, vendorId: vendorId.toHexString(), workerIds, personIds };
  }

  async function matchRun(jobId: string, positionId: string) {
    const res = await t
      .http()
      .post(api(`/admin/jobs/${jobId}/positions/${positionId}/match-runs`))
      .set(bearer(opsToken))
      .expect(201);
    return res.body.data as {
      id: string;
      candidates: Array<{ kind: string; providerId: string }>;
      excluded: Array<{ providerId: string; reasons: string[] }>;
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
    return res.body.data as { created: Array<{ id: string; providerId: string }> };
  }

  /**
   * Professionals (and optionally one vendor worker) invited, interested, proposed, submitted and
   * approved on the job. Returns the assignment ids in line order.
   */
  async function staff(
    job: { jobId: string; positionId: string },
    pros: Array<{ token: string; proId: string }>,
    v?: { token: string; vendorId: string; workerIds: string[] },
  ): Promise<string[]> {
    const run = await matchRun(job.jobId, job.positionId);
    const sent = await invite(run.id, [
      ...pros.map((p) => ({ kind: 'PROFESSIONAL', providerId: p.proId })),
      ...(v ? [{ kind: 'VENDOR', providerId: v.vendorId }] : []),
    ]);
    const invOf = (id: string) => sent.created.find((c) => c.providerId === id)?.id as string;
    for (const p of pros)
      await t
        .http()
        .put(api(`/invitations/${invOf(p.proId)}/response`))
        .set(bearer(p.token))
        .set('Idempotency-Key', key('r'))
        .send({ decision: 'INTERESTED' })
        .expect(200);
    if (v)
      await t
        .http()
        .put(api(`/invitations/${invOf(v.vendorId)}/response`))
        .set(bearer(v.token))
        .set('Idempotency-Key', key('r'))
        .send({ decision: 'INTERESTED', offeredHeadcount: 1 })
        .expect(200);
    const lines = [
      ...pros.map((p) => ({ positionId: job.positionId, invitationId: invOf(p.proId) })),
      ...(v
        ? [{ positionId: job.positionId, invitationId: invOf(v.vendorId), workerId: v.workerIds[0] }]
        : []),
    ];
    const prop = await t
      .http()
      .post(api(`/admin/jobs/${job.jobId}/allocation-proposals`))
      .set(bearer(opsToken))
      .send({ lines })
      .expect(201);
    await t
      .http()
      .post(api(`/admin/allocation-proposals/${prop.body.data.id}/submit`))
      .set(bearer(opsToken))
      .set('Idempotency-Key', key('s'))
      .expect(200);
    const done = await t
      .http()
      .post(api(`/admin/allocation-proposals/${prop.body.data.id}/approve`))
      .set(bearer(approverToken))
      .set('Idempotency-Key', key('a'))
      .expect(200);
    return done.body.data.assignmentIds as string[];
  }

  return {
    superToken,
    opsToken,
    approverToken,
    categoryId,
    skillId,
    activeCompany,
    signedJob,
    professional,
    vendor,
    matchRun,
    invite,
    staff,
  };
}
