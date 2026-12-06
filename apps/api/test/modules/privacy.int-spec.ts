import { Types } from 'mongoose';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { NotificationsModule } from '../../src/modules/notifications/notifications.module';
import { PrivacyModule } from '../../src/modules/privacy/privacy.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { adminSignIn, seedAdmin, signUpViaOtp } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/** Phase 11: DPDP consent history, data export and erasure requests (SRS §10.4). */
describe('Privacy (DPDP)', () => {
  let t: TestApp;
  let superToken: string;
  let opsToken: string;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const api = (path: string) => `/api/v1${path}`;

  beforeAll(async () => {
    t = await createTestApp({
      realAuth: true,
      imports: [UsersModule, AuthModule, NotificationsModule, PrivacyModule],
    });
    superToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['SUPER_ADMIN']));
    opsToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['OPS_ADMIN']), 2);
  });

  afterAll(() => t.close());

  /** A signed-up technician with a profile, an identity document, an assignment and attendance. */
  async function technician() {
    const s = await signUpViaOtp(t, t.agent(), { name: 'Ravi Kumar' });
    const db = t.connection;
    const userId = new Types.ObjectId(s.userId);
    const personId = new Types.ObjectId();
    const proId = new Types.ObjectId();
    await db.collection('persons').insertOne({
      _id: personId,
      fullName: 'Ravi Kumar',
      idType: 'PAN',
      idHash: `hash-${proId.toHexString()}`,
      idLast4: '234F',
      mobileHash: `mhash-${proId.toHexString()}`,
      isActive: true,
      scheduleVersion: 0,
    });
    await db.collection('professionals').insertOne({
      _id: proId,
      userId,
      personId,
      fullName: 'Ravi Kumar',
      dob: '1990-01-01',
      address: { line1: '1 Road', city: 'Pune', state: 'MH', pincode: '411001' },
      identity: {
        idType: 'PAN',
        idHash: 'x',
        idLast4: '234F',
        idNumberEnc: { ct: 'c', iv: 'i', tag: 't', kv: 1 },
      },
      bank: {
        accountEnc: { ct: 'c', iv: 'i', tag: 't', kv: 1 },
        accountLast4: '9876',
        ifsc: 'HDFC0001234',
        holderName: 'Ravi',
      },
      declarations: [
        { code: 'PRIVACY', version: '2026-11', acceptedAt: new Date(), ip: '10.0.0.1', userAgent: 'jest' },
      ],
      status: 'APPROVED',
      eligibility: { isMatchable: true, verifiedSkillIds: [] },
      skills: [],
      version: 0,
    });
    const docKey = `clean/${new Types.ObjectId().toHexString()}`;
    await db.collection('documents').insertOne({
      typeCode: 'PAN_CARD',
      owner: { type: 'PROFESSIONAL', id: proId },
      storageKey: docKey,
      fileName: 'pan.pdf',
      status: 'VERIFIED',
      numberEnc: { ct: 'c', iv: 'i', tag: 't', kv: 1 },
      numberLast4: '234F',
    });
    const assignmentId = new Types.ObjectId();
    await db
      .collection('assignments')
      .insertOne({ _id: assignmentId, professionalId: proId, personId, status: 'ACTIVE' });
    await db.collection('attendance_records').insertOne({
      professionalId: proId,
      personId,
      date: '2026-12-01',
      checkIn: { at: new Date(), location: { type: 'Point', coordinates: [73.8, 18.5] }, method: 'GPS' },
    });
    return { ...s, userObjectId: userId, personId, proId, assignmentId };
  }

  it('shows consent history and exports the data without secrets', async () => {
    const tech = await technician();
    const me = await t.http().get(api('/me/privacy')).set(bearer(tech.accessToken)).expect(200);
    const sources = me.body.data.consents.map((c: { source: string }) => c.source).sort();
    expect(sources).toEqual(['DECLARATION', 'SIGN_UP']);
    expect(me.body.data.hasOpenRequest).toBe(false);
    expect(me.body.data.grievanceEmail).toContain('@');

    const exp = await t.http().get(api('/me/privacy/export')).set(bearer(tech.accessToken)).expect(200);
    const data = exp.body.data;
    expect(data.account.name).toBe('Ravi Kumar');
    expect(data.professionalProfile.bank.accountLast4).toBe('9876');
    expect(data.documents).toHaveLength(1);
    expect(data.attendance).toHaveLength(1);
    const text = JSON.stringify(data);
    for (const secret of [
      'accountEnc',
      'idNumberEnc',
      'numberEnc',
      'idHash',
      'mobileHash',
      'storageKey',
      'passwordHash',
    ])
      expect(text).not.toContain(secret);

    const audit = await t.connection
      .collection('audit_logs')
      .findOne({ action: 'privacy.export', entityId: tech.userId });
    expect(audit).toBeTruthy();
  });

  it('runs an erasure request from request to anonymised account', async () => {
    const tech = await technician();
    const other = await signUpViaOtp(t, t.agent(), { name: 'Someone Else' });

    // One open request at a time; the person may cancel and ask again.
    const first = await t
      .http()
      .post(api('/me/privacy/erasure-requests'))
      .set(bearer(tech.accessToken))
      .send({ reason: 'Leaving', confirm: true })
      .expect(201);
    expect(first.body.data.status).toBe('PENDING');
    const dup = await t
      .http()
      .post(api('/me/privacy/erasure-requests'))
      .set(bearer(tech.accessToken))
      .send({ confirm: true })
      .expect(409);
    expect(dup.body.error.code).toBe('PRIVACY_REQUEST_OPEN');
    await t
      .http()
      .delete(api(`/me/privacy/erasure-requests/${first.body.data.id}`))
      .set(bearer(other.accessToken))
      .expect(404);
    await t
      .http()
      .delete(api(`/me/privacy/erasure-requests/${first.body.data.id}`))
      .set(bearer(tech.accessToken))
      .expect(200);
    await t
      .http()
      .post(api('/me/privacy/erasure-requests'))
      .set(bearer(tech.accessToken))
      .send({ confirm: false })
      .expect(400);
    const req = await t
      .http()
      .post(api('/me/privacy/erasure-requests'))
      .set(bearer(tech.accessToken))
      .send({ confirm: true })
      .expect(201);
    const id = req.body.data.id as string;

    // Staff without privacy.manage cannot see the queue.
    await t.http().get(api('/admin/privacy-requests')).set(bearer(opsToken)).expect(403);

    // The active assignment blocks erasure until it is settled.
    const listed = await t
      .http()
      .get(api('/admin/privacy-requests?status=PENDING'))
      .set(bearer(superToken))
      .expect(200);
    const row = listed.body.data.find((r: { id: string }) => r.id === id);
    expect(row.blockers.map((b: { code: string }) => b.code)).toEqual(['ACTIVE_ASSIGNMENTS']);
    const blocked = await t
      .http()
      .post(api(`/admin/privacy-requests/${id}/complete`))
      .set(bearer(superToken))
      .send({ note: 'Verified by phone' })
      .expect(422);
    expect(blocked.body.error.code).toBe('ERASURE_BLOCKED');

    await t.connection
      .collection('assignments')
      .updateOne({ _id: tech.assignmentId }, { $set: { status: 'COMPLETED' } });
    const done = await t
      .http()
      .post(api(`/admin/privacy-requests/${id}/complete`))
      .set(bearer(superToken))
      .send({ note: 'Verified by phone' })
      .expect(200);
    expect(done.body.data.status).toBe('COMPLETED');
    expect(done.body.data.summary.documents).toBe(1);

    // The account is anonymised and its tokens stop working.
    const db = t.connection;
    const user = await db.collection('users').findOne({ _id: tech.userObjectId });
    expect(user).toMatchObject({ name: 'Deleted user', status: 'DEACTIVATED' });
    expect(user!.mobile).toBeUndefined();
    expect(user!.erasedAt).toBeInstanceOf(Date);
    expect(user!.consent).toHaveLength(1); // proof of consent is kept
    await t.http().get(api('/me/privacy')).set(bearer(tech.accessToken)).expect(401);

    const pro = await db.collection('professionals').findOne({ _id: tech.proId });
    expect(pro).toMatchObject({ fullName: 'Deleted user', status: 'DEACTIVATED' });
    expect(pro!.bank).toBeUndefined();
    expect(pro!.identity).toBeUndefined();
    expect(pro!.dob).toBeUndefined();
    expect(pro!.eligibility.isMatchable).toBe(false);
    const person = await db.collection('persons').findOne({ _id: tech.personId });
    expect(person).toMatchObject({ isActive: false, fullName: 'Deleted user' });
    expect(person!.mobileHash).toBeUndefined();
    expect(await db.collection('documents').countDocuments({ 'owner.id': tech.proId })).toBe(0);
    const att = await db.collection('attendance_records').findOne({ professionalId: tech.proId });
    expect(att!.checkIn.at).toBeInstanceOf(Date); // kept for billing
    expect(att!.checkIn.location).toBeUndefined();
    expect(await db.collection('refresh_tokens').countDocuments({ userId: tech.userObjectId })).toBe(0);
    expect(
      await db
        .collection('audit_logs')
        .findOne({ action: 'privacy.erasure.complete', entityId: tech.userId }),
    ).toBeTruthy();

    // Decided requests cannot be decided again, and an erased account cannot be requested again.
    await t
      .http()
      .post(api(`/admin/privacy-requests/${id}/reject`))
      .set(bearer(superToken))
      .send({ note: 'Too late' })
      .expect(409);
    await t
      .http()
      .post(api('/admin/privacy-requests'))
      .set(bearer(superToken))
      .send({ userId: tech.userId, reason: 'Emailed request' })
      .expect(409);
  });

  it('lets staff record an emailed request and reject it with a reason', async () => {
    const person = await signUpViaOtp(t, t.agent(), { name: 'Email Requester', userType: 'COMPANY' });
    const created = await t
      .http()
      .post(api('/admin/privacy-requests'))
      .set(bearer(superToken))
      .send({ userId: person.userId, reason: 'Letter to the grievance officer' })
      .expect(201);
    expect(created.body.data).toMatchObject({ channel: 'STAFF', userName: 'Email Requester', blockers: [] });
    await t
      .http()
      .post(api(`/admin/privacy-requests/${created.body.data.id}/reject`))
      .set(bearer(superToken))
      .send({ note: 'Legal hold: open dispute' })
      .expect(200);
    const mine = await t.http().get(api('/me/privacy')).set(bearer(person.accessToken)).expect(200);
    expect(mine.body.data.requests[0]).toMatchObject({
      status: 'REJECTED',
      decisionNote: 'Legal hold: open dispute',
    });
    await t
      .http()
      .post(api('/admin/privacy-requests'))
      .set(bearer(superToken))
      .send({ userId: new Types.ObjectId().toHexString(), reason: 'Unknown person' })
      .expect(404);
  });

  it('refuses to erase the last Super Admin', async () => {
    const supers = await t.connection
      .collection('role_assignments')
      .distinct('userId', { roleCode: 'SUPER_ADMIN', active: true });
    expect(supers).toHaveLength(1);
    const created = await t
      .http()
      .post(api('/admin/privacy-requests'))
      .set(bearer(superToken))
      .send({ userId: String(supers[0]), reason: 'Testing the guard' })
      .expect(201);
    expect(created.body.data.blockers.map((b: { code: string }) => b.code)).toEqual(['LAST_SUPER_ADMIN']);
    await t
      .http()
      .post(api(`/admin/privacy-requests/${created.body.data.id}/complete`))
      .set(bearer(superToken))
      .send({ note: 'Should fail' })
      .expect(422);
  });
});
