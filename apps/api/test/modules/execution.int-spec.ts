import { Types } from 'mongoose';
import { AllocationModule } from '../../src/modules/allocation/allocation.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { CatalogModule } from '../../src/modules/catalog/catalog.module';
import { CompaniesModule } from '../../src/modules/companies/companies.module';
import { DocumentsModule } from '../../src/modules/documents/documents.module';
import { EnquiriesModule } from '../../src/modules/enquiries/enquiries.module';
import { AttendanceService } from '../../src/modules/execution/attendance.service';
import { ExecutionJobs, ExecutionModule } from '../../src/modules/execution/execution.module';
import { JobsModule } from '../../src/modules/jobs/jobs.module';
import { NotificationsModule } from '../../src/modules/notifications/notifications.module';
import { PersonsModule } from '../../src/modules/persons/persons.module';
import { PlatformModule } from '../../src/modules/platform/platform.module';
import { ProfessionalsModule } from '../../src/modules/professionals/professionals.module';
import { QuotationsModule } from '../../src/modules/quotations/quotations.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { VendorsModule } from '../../src/modules/vendors/vendors.module';
import { WorkOrdersModule } from '../../src/modules/work-orders/work-orders.module';
import { createTestApp, type TestApp } from '../setup/harness';
import {
  addDays,
  api,
  bearer,
  createAllocationFixtures,
  istNow,
  key,
  runningSchedule,
  SITE,
} from '../support/allocation-fixtures';

describe('Phase 6: attendance, complaints, ratings, leave and daily operations', () => {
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
      ],
    });
    fx = await createAllocationFixtures(t);
  });

  beforeEach(async () => {
    await t.redis.flushall();
  });

  afterAll(async () => {
    await t?.close();
  });

  const checkIn = (token: string, assignmentId: string, body: object, k = key('in')) =>
    t
      .http()
      .post(api(`/assignments/${assignmentId}/attendance/check-in`))
      .set(bearer(token))
      .set('Idempotency-Key', k)
      .send(body);

  const atSite = { lat: SITE.lat + 0.0005, lng: SITE.lng, accuracyM: 12 };

  it('checks in and out, activates the assignment, starts the job and lets the company confirm (FR-ATT-01/02/04)', async () => {
    const c = await fx.activeCompany();
    const job = await fx.signedJob(c, 2, runningSchedule(30));
    const [p1, p2] = [await fx.professional('Asha'), await fx.professional('Bilal')];
    const [a1, a2] = await fx.staff(job, [p1, p2]);

    const k = key('in');
    const first = await checkIn(p1.token, a1 as string, atSite, k).expect(201);
    expect(first.body.data).toMatchObject({
      late: true,
      noShow: false,
      checkIn: { method: 'GPS', outsideGeofence: false },
    });
    expect(first.body.data.checkIn.distanceM).toBeLessThan(100);
    expect(first.body.data.checkIn.lat).toBeUndefined(); // raw coordinates are admin-only
    // Replaying with the same key returns the same result; a new key is refused.
    const replay = await checkIn(p1.token, a1 as string, atSite, k).expect(201);
    expect(replay.body.data.id).toBe(first.body.data.id);
    const again = await checkIn(p1.token, a1 as string, atSite).expect(422);
    expect(again.body.error.code).toBe('ATTENDANCE_ALREADY_MARKED');

    const a = await t
      .http()
      .get(api(`/admin/assignments/${a1}`))
      .set(bearer(fx.opsToken))
      .expect(200);
    expect(a.body.data.status).toBe('ACTIVE');
    const j = await t
      .http()
      .get(api(`/admin/jobs/${job.jobId}`))
      .set(bearer(fx.opsToken))
      .expect(200);
    expect(j.body.data.status).toBe('IN_PROGRESS');

    // Outside the geofence: flagged, not blocked (FR-ATT-02).
    const far = await checkIn(p2.token, a2 as string, { lat: SITE.lat + 0.05, lng: SITE.lng }).expect(201);
    expect(far.body.data.checkIn).toMatchObject({ outsideGeofence: true });

    const out = await t
      .http()
      .post(api(`/assignments/${a1}/attendance/check-out`))
      .set(bearer(p1.token))
      .set('Idempotency-Key', key('out'))
      .send(atSite)
      .expect(200);
    expect(out.body.data.workedMinutes).toBeGreaterThanOrEqual(0);
    expect(out.body.data.checkOut).toBeTruthy();

    // Company daily operations and confirmation.
    const ops = await t
      .http()
      .get(api(`/operations/daily?jobId=${job.jobId}`))
      .set(bearer(c.token))
      .expect(200);
    expect(ops.body.data.totals).toMatchObject({ assigned: 2, present: 2, pendingApproval: 2 });
    expect(ops.body.data.rows.map((r: { state: string }) => r.state).sort()).toEqual(['CHECKED_OUT', 'LATE']);
    await t
      .http()
      .post(api(`/attendance/${first.body.data.id}/review`))
      .set(bearer(c.token))
      .send({ status: 'CONFIRMED' })
      .expect(200);
    const twice = await t
      .http()
      .post(api(`/attendance/${first.body.data.id}/review`))
      .set(bearer(c.token))
      .send({ status: 'CONFIRMED' })
      .expect(422);
    expect(twice.body.error.code).toBe('ATTENDANCE_ALREADY_REVIEWED');

    // FR-ATT-04: a dispute raises a complaint automatically.
    const disputed = await t
      .http()
      .post(api(`/attendance/${far.body.data.id}/review`))
      .set(bearer(c.token))
      .send({ status: 'DISPUTED', note: 'Was not on site at all' })
      .expect(200);
    const complaintId = disputed.body.data.companyReview.complaintId as string;
    expect(complaintId).toBeTruthy();
    const complaint = await t
      .http()
      .get(api(`/admin/complaints/${complaintId}`))
      .set(bearer(fx.opsToken))
      .expect(200);
    expect(complaint.body.data).toMatchObject({
      category: 'ATTENDANCE_DISPUTE',
      ref: { type: 'ATTENDANCE' },
      againstParty: { type: 'PROFESSIONAL', id: p2.proId },
    });
    const mine = await t.http().get(api('/complaints')).set(bearer(c.token)).expect(200);
    expect(mine.body.data.map((x: { id: string }) => x.id)).toContain(complaintId);

    // Providers cannot review; companies cannot check in.
    await t
      .http()
      .post(api(`/attendance/${first.body.data.id}/review`))
      .set(bearer(p1.token))
      .send({ status: 'CONFIRMED' })
      .expect(403);
    await checkIn(c.token, a1 as string, atSite).expect(403);

    // Summary for billing (FR-ATT-07).
    const today = istNow().date;
    const summary = await t
      .http()
      .get(
        api(
          `/admin/attendance/summary?jobId=${job.jobId}&from=${addDays(today, -1)}&to=${addDays(today, 1)}`,
        ),
      )
      .set(bearer(fx.opsToken))
      .expect(200);
    expect(summary.body.data.totals).toMatchObject({
      presentDays: 2,
      confirmedDays: 1,
      disputedDays: 1,
      lateDays: 2,
    });
  });

  it('accepts the rotating site code instead of GPS, only for that site (QR attendance)', async () => {
    const c = await fx.activeCompany();
    const other = await fx.activeCompany();
    const job = await fx.signedJob(c, 1, runningSchedule(5));
    const p = await fx.professional('Chetan');
    const [a] = await fx.staff(job, [p]);
    await t
      .http()
      .get(api(`/attendance/site-code?siteId=${c.siteId}`))
      .set(bearer(other.token))
      .expect(404);
    const otherCode = await t
      .http()
      .get(api(`/attendance/site-code?siteId=${other.siteId}`))
      .set(bearer(other.token))
      .expect(200);
    const wrong = await checkIn(p.token, a as string, { siteCode: otherCode.body.data.code }).expect(422);
    // Two different sites can share a code by chance; tolerate that one-in-a-million case.
    if (wrong.status === 422) expect(wrong.body.error.code).toBe('SITE_CODE_INVALID');
    const code = await t
      .http()
      .get(api(`/attendance/site-code?siteId=${c.siteId}`))
      .set(bearer(c.token))
      .expect(200);
    expect(code.body.data.url).toContain(`/provider/check-in?site=${c.siteId}&code=${code.body.data.code}`);
    const res = await checkIn(p.token, a as string, { siteCode: code.body.data.code }).expect(201);
    expect(res.body.data).toMatchObject({
      late: false,
      checkIn: { method: 'SITE_CODE', outsideGeofence: false },
    });
  });

  it('flags no-shows after the grace period, and a late check-in fills the placeholder (FR-ATT-06)', async () => {
    const c = await fx.activeCompany();
    const job = await fx.signedJob(c, 1, runningSchedule(60));
    const p = await fx.professional('Deepa');
    const [a] = await fx.staff(job, [p]);
    expect(await t.app.get(ExecutionJobs).sweepNoShows()).toBeGreaterThanOrEqual(1);
    const rec = await t.connection
      .collection('attendance_records')
      .findOne({ assignmentId: new Types.ObjectId(a) });
    expect(rec).toMatchObject({ noShow: true });
    const ops = await t
      .http()
      .get(api(`/admin/operations/daily?jobId=${job.jobId}`))
      .set(bearer(fx.opsToken))
      .expect(200);
    expect(ops.body.data.totals).toMatchObject({ absent: 1 });
    // A second sweep does not alert twice.
    const before = await t.connection
      .collection('attendance_records')
      .countDocuments({ assignmentId: new Types.ObjectId(a) });
    await t.app.get(ExecutionJobs).sweepNoShows();
    expect(
      await t.connection
        .collection('attendance_records')
        .countDocuments({ assignmentId: new Types.ObjectId(a) }),
    ).toBe(before);
    const late = await checkIn(p.token, a as string, atSite).expect(201);
    expect(late.body.data).toMatchObject({ noShow: false, late: true });
    expect(late.body.data.id).toBe(rec?._id.toHexString());
  });

  it('reminds assignees of the next day duty once, in the evening (requirement doc §9)', async () => {
    const c = await fx.activeCompany();
    const job = await fx.signedJob(c, 1, runningSchedule(30));
    const p = await fx.professional('Ira');
    const [a] = await fx.staff(job, [p]);
    const attendance = t.app.get(AttendanceService);
    const today = istNow().date;
    const reminders = () =>
      t.connection.collection('outbox_events').countDocuments({
        type: 'notification.requested',
        'payload.eventType': 'assignment.duty_reminder',
        'payload.data.id': a,
      });
    expect(await attendance.sendDutyReminders(new Date(`${today}T10:00:00+05:30`))).toBe(0); // too early
    expect(await reminders()).toBe(0);
    expect(await attendance.sendDutyReminders(new Date(`${today}T19:00:00+05:30`))).toBeGreaterThanOrEqual(1);
    expect(await reminders()).toBe(1);
    await attendance.sendDutyReminders(new Date(`${today}T20:00:00+05:30`)); // the hourly job runs again
    expect(await reminders()).toBe(1);
  });

  it('lets a vendor admin mark proxy attendance for a worker (FR-ATT-03)', async () => {
    const c = await fx.activeCompany();
    const job = await fx.signedJob(c, 1, runningSchedule(20));
    const v = await fx.vendor('Volt', 1);
    const [a] = await fx.staff(job, [], v);
    const today = istNow().date;
    const res = await t
      .http()
      .post(api('/vendors/me/attendance/proxy'))
      .set(bearer(v.token))
      .set('Idempotency-Key', key('proxy'))
      .send({
        assignmentId: a,
        date: today,
        checkInAt: new Date(Date.now() - 10 * 60_000).toISOString(),
        note: 'Worker has no phone',
      })
      .expect(201);
    expect(res.body.data.checkIn).toMatchObject({ method: 'PROXY', proxy: true });
    const dup = await t
      .http()
      .post(api('/vendors/me/attendance/proxy'))
      .set(bearer(v.token))
      .set('Idempotency-Key', key('proxy'))
      .send({ assignmentId: a, date: today, checkInAt: new Date().toISOString() })
      .expect(422);
    expect(dup.body.error.code).toBe('ATTENDANCE_ALREADY_MARKED');
    const future = await t
      .http()
      .post(api('/vendors/me/attendance/proxy'))
      .set(bearer(v.token))
      .set('Idempotency-Key', key('proxy'))
      .send({ assignmentId: a, date: addDays(today, 2), checkInAt: new Date().toISOString() })
      .expect(400);
    expect(future.body.error.code).toBe('VALIDATION_FAILED');
    // Another vendor cannot touch it.
    const other = await fx.vendor('Other', 1);
    await t
      .http()
      .post(api('/vendors/me/attendance/proxy'))
      .set(bearer(other.token))
      .set('Idempotency-Key', key('proxy'))
      .send({ assignmentId: a, date: today, checkInAt: new Date().toISOString() })
      .expect(404);
  });

  it('handles corrections: a provider request and an audited admin correction (FR-ATT-05, FR-EMP-04)', async () => {
    const c = await fx.activeCompany();
    const job = await fx.signedJob(c, 1, runningSchedule(40));
    const p = await fx.professional('Esha');
    const [a] = await fx.staff(job, [p]);
    const rec = await checkIn(p.token, a as string, atSite).expect(201);
    expect(rec.body.data.late).toBe(true);
    await t
      .http()
      .post(api(`/attendance/${rec.body.data.id}/correction-request`))
      .set(bearer(p.token))
      .send({
        reason: 'I arrived on time; the app was slow',
        checkInAt: new Date(Date.now() - 40 * 60_000).toISOString(),
      })
      .expect(200);
    const queue = await t
      .http()
      .get(api('/admin/attendance?correctionRequested=true'))
      .set(bearer(fx.opsToken))
      .expect(200);
    expect(queue.body.data.map((r: { id: string }) => r.id)).toContain(rec.body.data.id);
    const fixed = await t
      .http()
      .post(api(`/admin/attendance/${rec.body.data.id}/correct`))
      .set(bearer(fx.opsToken))
      .send({
        checkInAt: new Date(Date.now() - 41 * 60_000).toISOString(),
        reason: 'Verified with the site manager',
      })
      .expect(200);
    expect(fixed.body.data).toMatchObject({ late: false, correctionRequest: { status: 'RESOLVED' } });
    expect(fixed.body.data.corrections).toHaveLength(1);
    // Companies cannot correct.
    await t
      .http()
      .post(api(`/admin/attendance/${rec.body.data.id}/correct`))
      .set(bearer(c.token))
      .send({ checkInAt: new Date().toISOString(), reason: 'nope nope' })
      .expect(403);
  });

  it('runs leave from request to approval, and blocks matching and check-in on leave days', async () => {
    const c = await fx.activeCompany();
    const p = await fx.professional('Farah');
    const job = await fx.signedJob(c, 1, runningSchedule(10, 5));
    const [a] = await fx.staff(job, [p]);
    const today = istNow().date;
    const past = await t
      .http()
      .post(api('/leave-requests'))
      .set(bearer(p.token))
      .send({ from: addDays(today, -2), to: today, type: 'SICK', reason: 'Fever' })
      .expect(400);
    expect(past.body.error.code).toBe('VALIDATION_FAILED');
    const leave = await t
      .http()
      .post(api('/leave-requests'))
      .set(bearer(p.token))
      .send({ from: today, to: addDays(today, 2), type: 'SICK', reason: 'Fever' })
      .expect(201);
    expect(leave.body.data.status).toBe('PENDING');
    await t
      .http()
      .post(api('/leave-requests'))
      .set(bearer(p.token))
      .send({ from: addDays(today, 1), to: addDays(today, 3), type: 'CASUAL', reason: 'Overlap' })
      .expect(409);
    const queue = await t
      .http()
      .get(api('/admin/leave-requests?status=PENDING'))
      .set(bearer(fx.opsToken))
      .expect(200);
    const row = queue.body.data.find((l: { id: string }) => l.id === leave.body.data.id);
    expect(row.conflicts.map((x: { assignmentId: string }) => x.assignmentId)).toContain(a);
    await t
      .http()
      .post(api(`/admin/leave-requests/${leave.body.data.id}/approve`))
      .set(bearer(fx.opsToken))
      .send({ note: 'Get well soon' })
      .expect(200);
    const refused = await checkIn(p.token, a as string, atSite).expect(422);
    expect(refused.body.error.code).toBe('ON_LEAVE');
    const ops = await t
      .http()
      .get(api(`/operations/daily?jobId=${job.jobId}`))
      .set(bearer(c.token))
      .expect(200);
    expect(ops.body.data.totals.onLeave).toBe(1);
    // A new job during the leave excludes the person.
    const job2 = await fx.signedJob(c, 1, { ...runningSchedule(0, 3), startDate: addDays(today, 1) });
    const run = await fx.matchRun(job2.jobId, job2.positionId);
    expect(run.excluded.find((e) => e.providerId === p.proId)?.reasons).toContain('ON_LEAVE');
    const mine = await t.http().get(api('/leave-requests/mine')).set(bearer(p.token)).expect(200);
    expect(mine.body.data[0]).toMatchObject({ status: 'APPROVED', note: 'Get well soon' });
  });

  it('runs a complaint through its lifecycle with internal notes, SLA escalation and tenant isolation (FR-CMPL)', async () => {
    const c = await fx.activeCompany();
    const other = await fx.activeCompany();
    const job = await fx.signedJob(c, 1, runningSchedule(10));
    const p = await fx.professional('Gopal');
    const [a] = await fx.staff(job, [p]);
    const raised = await t
      .http()
      .post(api('/complaints'))
      .set(bearer(c.token))
      .send({
        ref: { type: 'ASSIGNMENT', id: a },
        category: 'CONDUCT',
        severity: 'HIGH',
        subject: 'Left the site early',
        description: 'Left two hours before the end of the shift without informing anyone.',
      })
      .expect(201);
    const id = raised.body.data.id as string;
    expect(raised.body.data.againstParty).toBeUndefined(); // not shown to the raiser
    // Another company cannot see it or raise on this assignment.
    await t
      .http()
      .get(api(`/complaints/${id}`))
      .set(bearer(other.token))
      .expect(404);
    await t
      .http()
      .post(api('/complaints'))
      .set(bearer(other.token))
      .send({
        ref: { type: 'ASSIGNMENT', id: a },
        category: 'OTHER',
        subject: 'Not mine',
        description: 'Should not be possible at all.',
      })
      .expect(404);
    // The provider can raise against the company on their own assignment.
    const fromPro = await t
      .http()
      .post(api('/complaints'))
      .set(bearer(p.token))
      .send({
        ref: { type: 'ASSIGNMENT', id: a },
        category: 'SITE_CONDITIONS',
        subject: 'No drinking water',
        description: 'No water at the site all day long.',
      })
      .expect(201);
    const fromProAdmin = await t
      .http()
      .get(api(`/admin/complaints/${fromPro.body.data.id}`))
      .set(bearer(fx.opsToken))
      .expect(200);
    expect(fromProAdmin.body.data.againstParty).toMatchObject({ type: 'COMPANY' });

    await t
      .http()
      .post(api(`/admin/complaints/${id}/start`))
      .set(bearer(fx.opsToken))
      .expect(200);
    await t
      .http()
      .post(api(`/admin/complaints/${id}/comments`))
      .set(bearer(fx.opsToken))
      .send({ text: 'Checked the gate log.', internal: true })
      .expect(201);
    await t
      .http()
      .post(api(`/admin/complaints/${id}/comments`))
      .set(bearer(fx.opsToken))
      .send({ text: 'We are looking into it.' })
      .expect(201);
    const seen = await t
      .http()
      .get(api(`/complaints/${id}`))
      .set(bearer(c.token))
      .expect(200);
    expect(seen.body.data.comments.map((x: { text: string }) => x.text)).toEqual(['We are looking into it.']);

    // SLA breach escalates and restarts the clock.
    await t.connection
      .collection('complaints')
      .updateOne({ _id: new Types.ObjectId(id) }, { $set: { slaDueAt: new Date(Date.now() - 1000) } });
    expect(await t.app.get(ExecutionJobs).escalateComplaints()).toBeGreaterThanOrEqual(1);
    const breached = await t
      .http()
      .get(api('/admin/complaints?slaBreached=true'))
      .set(bearer(fx.opsToken))
      .expect(200);
    const row = breached.body.data.find((x: { id: string }) => x.id === id);
    expect(row).toMatchObject({ escalationLevel: 1, slaBreached: true });

    const resolved = await t
      .http()
      .post(api(`/admin/complaints/${id}/resolve`))
      .set(bearer(fx.opsToken))
      .send({ outcome: 'VALID', note: 'Confirmed with the site register.' })
      .expect(200);
    expect(resolved.body.data.status).toBe('RESOLVED');
    await t
      .http()
      .post(api(`/complaints/${id}/reopen`))
      .set(bearer(c.token))
      .send({ reason: 'It happened again today' })
      .expect(200);
    await t
      .http()
      .post(api(`/admin/complaints/${id}/close`))
      .set(bearer(fx.opsToken))
      .expect(422); // REOPENED must be resolved again first
    await t
      .http()
      .post(api(`/admin/complaints/${id}/resolve`))
      .set(bearer(fx.opsToken))
      .send({ outcome: 'VALID', note: 'Warned the provider.' })
      .expect(200);
    await t
      .http()
      .post(api(`/admin/complaints/${id}/close`))
      .set(bearer(fx.opsToken))
      .expect(200);
    // Providers cannot manage complaints.
    await t.http().get(api('/admin/complaints')).set(bearer(p.token)).expect(403);
  });

  it('rates completed work once and feeds the performance score (FR-PERF-01/02, FR-CMPL-04)', async () => {
    const c = await fx.activeCompany();
    const job = await fx.signedJob(c, 1, runningSchedule(30));
    const p = await fx.professional('Hari');
    const [a] = await fx.staff(job, [p]);
    await checkIn(p.token, a as string, atSite).expect(201);
    const early = await t
      .http()
      .post(api(`/assignments/${a}/rating`))
      .set(bearer(c.token))
      .send({ stars: 4 })
      .expect(422);
    expect(early.body.error.code).toBe('ASSIGNMENT_NOT_COMPLETED');
    await t
      .http()
      .post(api(`/admin/assignments/${a}/complete`))
      .set(bearer(fx.opsToken))
      .expect(200);
    await t
      .http()
      .post(api(`/assignments/${a}/rating`))
      .set(bearer(c.token))
      .send({ stars: 4, comment: 'Neat work' })
      .expect(201);
    const twice = await t
      .http()
      .post(api(`/assignments/${a}/rating`))
      .set(bearer(c.token))
      .send({ stars: 5 })
      .expect(409);
    expect(twice.body.error.code).toBe('RATING_EXISTS');
    const rated = await t
      .http()
      .get(api(`/ratings/rated?assignmentIds=${a}`))
      .set(bearer(c.token))
      .expect(200);
    expect(rated.body.data).toEqual([a]);

    const mine = await t.http().get(api('/performance/me')).set(bearer(p.token)).expect(200);
    expect(mine.body.data.inputs).toMatchObject({
      ratingAvg: 4,
      ratingCount: 1,
      attendedDays: 1,
      dueDays: 1,
    });
    expect(mine.body.data.score).toBeGreaterThan(80);
    const pro = await t.connection.collection('professionals').findOne({ _id: new Types.ObjectId(p.proId) });
    expect(pro?.performance).toMatchObject({ ratingAvg: 4, ratingCount: 1 });

    // A valid complaint lowers the next score.
    const raised = await t
      .http()
      .post(api('/complaints'))
      .set(bearer(c.token))
      .send({
        ref: { type: 'ASSIGNMENT', id: a },
        category: 'QUALITY_OF_WORK',
        subject: 'Loose wiring found',
        description: 'Two panels had loose terminals after handover.',
      })
      .expect(201);
    await t
      .http()
      .post(api(`/admin/complaints/${raised.body.data.id}/resolve`))
      .set(bearer(fx.opsToken))
      .send({ outcome: 'VALID', note: 'Confirmed by inspection.' })
      .expect(200);
    await t.http().post(api('/admin/performance/recompute')).set(bearer(fx.superToken)).expect(200);
    const after = await t
      .http()
      .get(api(`/admin/performance/PROFESSIONAL/${p.proId}`))
      .set(bearer(fx.opsToken))
      .expect(200);
    expect(after.body.data.inputs.validComplaints).toBe(1);
    expect(after.body.data.score).toBeLessThan(mine.body.data.score);
    expect(after.body.data.history.length).toBeGreaterThanOrEqual(2);
  });
});
