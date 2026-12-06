import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Connection, type FilterQuery, type Model } from 'mongoose';
import type {
  ConsentRecordView,
  ErasureBlocker,
  ErasureRequestInput,
  MyPrivacyView,
  Paginated,
  PrivacyDecisionInput,
  PrivacyRequestListQuery,
  PrivacyRequestView,
  StaffErasureRequestInput,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { containsText, findPage } from '../../core/database/query';
import { SequenceService } from '../../core/database/sequence.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { StorageService } from '../../core/storage/storage.service';
import { RolesService } from '../users/roles.service';
import { PRIVACY_REQUEST_MODEL, type PrivacyRequestDoc } from './schemas';

/** Name every anonymised record carries after erasure. */
export const ERASED_NAME = 'Deleted user';
const EXPORT_LIMIT = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;

type Raw = Record<string, unknown> & { _id: Types.ObjectId };

/**
 * Keys never included in a data export: secrets and the peppered hashes and ciphertexts that
 * protect identity numbers. The person still sees the last four digits of each number.
 */
const EXPORT_DROP_KEYS = new Set([
  'passwordHash',
  'passwordReset',
  'mfa',
  'permVersion',
  'failedLoginCount',
  'lockedUntil',
  'tokenHash',
  'familyId',
  'idHash',
  'mobileHash',
  'numberHash',
  'idNumberEnc',
  'accountEnc',
  'numberEnc',
  'storageKey',
  'keys',
  'endpoint',
  'scheduleVersion',
]);

/** Removes secret keys at any depth; ObjectIds and Dates serialise themselves in the JSON response. */
export function sanitiseForExport(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitiseForExport);
  if (value instanceof Date || value instanceof Types.ObjectId) return value;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (EXPORT_DROP_KEYS.has(k)) continue;
      out[k] = sanitiseForExport(v);
    }
    return out;
  }
  return value;
}

export function toPrivacyRequestView(d: PrivacyRequestDoc, blockers?: ErasureBlocker[]): PrivacyRequestView {
  return {
    id: d._id.toHexString(),
    requestNo: d.requestNo,
    type: d.type,
    status: d.status,
    channel: d.channel,
    userId: d.userId.toHexString(),
    userName: d.userName,
    userType: d.userType,
    ...(d.reason ? { reason: d.reason } : {}),
    requestedAt: d.createdAt.toISOString(),
    dueBy: d.dueBy.toISOString(),
    ...(d.decidedAt ? { decidedAt: d.decidedAt.toISOString() } : {}),
    ...(d.decidedByName ? { decidedByName: d.decidedByName } : {}),
    ...(d.decisionNote ? { decisionNote: d.decisionNote } : {}),
    ...(blockers ? { blockers } : {}),
    ...(d.summary ? { summary: d.summary } : {}),
  };
}

/**
 * DPDP Act 2023 rights (SRS §10.4): consent history, a full data export, and erasure on request.
 * Erasure anonymises personal data and deletes identity documents, but keeps financial records
 * (invoices, payroll, payments, attendance used for billing) and the audit trail, which the law
 * requires; those keep their amounts and dates, and lose the person's contact and identity details.
 *
 * The module reads other modules' collections directly (as reports do) so that it needs no
 * dependency on every feature module.
 */
@Injectable()
export class PrivacyService {
  private readonly logger = new Logger(PrivacyService.name);

  constructor(
    @InjectModel(PRIVACY_REQUEST_MODEL) private readonly requests: Model<PrivacyRequestDoc>,
    @InjectConnection() private readonly db: Connection,
    private readonly audit: AuditService,
    private readonly config: BusinessConfigService,
    private readonly sequences: SequenceService,
    private readonly txn: TransactionRunner,
    private readonly storage: StorageService,
    private readonly roles: RolesService,
  ) {}

  private col(name: string) {
    return this.db.collection(name);
  }

  private async userDoc(id: string | Types.ObjectId, session?: ClientSession): Promise<Raw | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return (await this.col('users').findOne({ _id: new Types.ObjectId(id) }, { session })) as Raw | null;
  }

  private async professionalOf(userId: Types.ObjectId, session?: ClientSession): Promise<Raw | null> {
    return (await this.col('professionals').findOne({ userId }, { session })) as Raw | null;
  }

  /* ------------------------------------------------------------------ consent and overview */

  async consentsOf(userId: Types.ObjectId): Promise<ConsentRecordView[]> {
    const [user, pro] = await Promise.all([this.userDoc(userId), this.professionalOf(userId)]);
    const out: ConsentRecordView[] = [];
    for (const c of (user?.consent as Array<Record<string, unknown>> | undefined) ?? []) {
      out.push({
        source: 'SIGN_UP',
        code: 'TERMS',
        version: String(c.termsVersion),
        acceptedAt: (c.acceptedAt as Date).toISOString(),
        ...(c.ip ? { ip: String(c.ip) } : {}),
        ...(c.userAgent ? { userAgent: String(c.userAgent) } : {}),
      });
    }
    for (const d of (pro?.declarations as Array<Record<string, unknown>> | undefined) ?? []) {
      out.push({
        source: 'DECLARATION',
        code: String(d.code),
        version: String(d.version),
        acceptedAt: (d.acceptedAt as Date).toISOString(),
        ...(d.ip ? { ip: String(d.ip) } : {}),
        ...(d.userAgent ? { userAgent: String(d.userAgent) } : {}),
      });
    }
    return out.sort((a, b) => b.acceptedAt.localeCompare(a.acceptedAt));
  }

  async myOverview(user: AuthUser): Promise<MyPrivacyView> {
    const userId = new Types.ObjectId(user.id);
    const [consents, requests, grievanceEmail] = await Promise.all([
      this.consentsOf(userId),
      this.requests.find({ userId }).sort({ createdAt: -1 }).limit(20).lean<PrivacyRequestDoc[]>().exec(),
      this.config.get('privacy.grievanceEmail'),
    ]);
    return {
      consents,
      requests: requests.map((r) => toPrivacyRequestView(r)),
      hasOpenRequest: requests.some((r) => r.status === 'PENDING'),
      grievanceEmail,
    };
  }

  /* ------------------------------------------------------------------ export (right of access) */

  async exportFor(user: AuthUser, ctx: AuditContext): Promise<Record<string, unknown>> {
    const userId = new Types.ObjectId(user.id);
    const account = await this.userDoc(userId);
    if (!account) throw new NotFoundError('User', user.id);
    const pro = await this.professionalOf(userId);
    const find = (
      name: string,
      filter: Record<string, unknown>,
      sort: Record<string, 1 | -1> = { createdAt: -1 },
    ) => this.col(name).find(filter).sort(sort).limit(EXPORT_LIMIT).toArray();

    const byPro = pro ? { professionalId: pro._id } : null;
    const personId = pro?.personId as Types.ObjectId | undefined;
    const [
      consents,
      roleGrants,
      sessions,
      notifications,
      notificationPreferences,
      complaints,
      documents,
      assignments,
      attendance,
      leave,
      payroll,
      privacyRequests,
    ] = await Promise.all([
      this.consentsOf(userId),
      find('role_assignments', { userId }),
      this.col('refresh_tokens')
        .find({ userId }, { projection: { createdAt: 1, expiresAt: 1, revokedAt: 1, userAgent: 1, ip: 1 } })
        .sort({ createdAt: -1 })
        .limit(200)
        .toArray(),
      find('notifications', { userId }),
      this.col('notification_preferences').findOne({ userId }),
      find('complaints', { 'raisedBy.userId': userId }),
      pro ? find('documents', { 'owner.id': pro._id }) : [],
      byPro ? find('assignments', byPro) : [],
      byPro ? find('attendance_records', byPro, { date: -1 }) : [],
      byPro ? find('leave_requests', byPro) : [],
      personId ? find('payroll_lines', { personId }) : [],
      this.requests.find({ userId }).lean<PrivacyRequestDoc[]>().exec(),
    ]);

    await this.audit.record({
      actor: actorFromUser(user),
      action: 'privacy.export',
      entityType: 'User',
      entityId: user.id,
      context: ctx,
    });

    return sanitiseForExport({
      generatedAt: new Date(),
      notice:
        'This file lists the personal data Bijli Wala holds about you. Identity and bank numbers are shown by their last four digits only. Each list holds at most 5,000 entries, newest first.',
      account,
      consents,
      roleGrants,
      sessions,
      notificationPreferences,
      notifications,
      professionalProfile: pro,
      documents,
      assignments,
      attendance,
      leave,
      payroll,
      complaintsRaised: complaints,
      privacyRequests: privacyRequests.map((r) => toPrivacyRequestView(r)),
    }) as Record<string, unknown>;
  }

  /* ------------------------------------------------------------------ requests */

  private async newRequest(
    target: Raw,
    channel: 'SELF' | 'STAFF',
    requestedBy: string,
    reason: string | undefined,
  ): Promise<PrivacyRequestDoc> {
    if (target.erasedAt) throw new DomainError('STATE_CONFLICT', 'This account has already been erased.');
    const [prefix, days] = await Promise.all([
      this.config.get('privacy.requestPrefix'),
      this.config.get('privacy.responseDays'),
    ]);
    const requestNo = await this.sequences.formatted('privacy_request', prefix, 6);
    try {
      const doc = await this.requests.create({
        requestNo,
        type: 'ERASURE',
        status: 'PENDING',
        channel,
        userId: target._id,
        userName: String(target.name),
        userType: target.userType,
        ...(reason ? { reason } : {}),
        requestedBy: new Types.ObjectId(requestedBy),
        dueBy: new Date(Date.now() + days * DAY_MS),
      });
      return doc.toObject();
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError('PRIVACY_REQUEST_OPEN', 'An erasure request is already waiting for review.');
      throw err;
    }
  }

  async requestErasure(
    user: AuthUser,
    input: ErasureRequestInput,
    ctx: AuditContext,
  ): Promise<PrivacyRequestView> {
    const target = await this.userDoc(user.id);
    if (!target) throw new NotFoundError('User', user.id);
    const doc = await this.newRequest(target, 'SELF', user.id, input.reason);
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'privacy.erasure.request',
      entityType: 'PrivacyRequest',
      entityId: doc._id.toHexString(),
      after: { requestNo: doc.requestNo, channel: 'SELF' },
      context: ctx,
    });
    return toPrivacyRequestView(doc);
  }

  async recordForUser(
    staff: AuthUser,
    input: StaffErasureRequestInput,
    ctx: AuditContext,
  ): Promise<PrivacyRequestView> {
    const target = await this.userDoc(input.userId);
    if (!target) throw new NotFoundError('User', input.userId);
    const doc = await this.newRequest(target, 'STAFF', staff.id, input.reason);
    await this.audit.record({
      actor: actorFromUser(staff),
      action: 'privacy.erasure.request',
      entityType: 'PrivacyRequest',
      entityId: doc._id.toHexString(),
      after: { requestNo: doc.requestNo, channel: 'STAFF', userId: input.userId },
      context: ctx,
    });
    return toPrivacyRequestView(doc, await this.blockersFor(doc.userId));
  }

  async cancel(user: AuthUser, id: string, ctx: AuditContext): Promise<PrivacyRequestView> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('PrivacyRequest', id);
    const doc = await this.requests
      .findOneAndUpdate(
        { _id: id, userId: new Types.ObjectId(user.id), status: 'PENDING' },
        { $set: { status: 'CANCELLED', decidedAt: new Date() }, $inc: { version: 1 } },
        { new: true },
      )
      .lean<PrivacyRequestDoc>()
      .exec();
    if (!doc) {
      const own = await this.requests.exists({ _id: id, userId: new Types.ObjectId(user.id) });
      if (!own) throw new NotFoundError('PrivacyRequest', id);
      throw new DomainError('STATE_CONFLICT', 'Only a request waiting for review can be cancelled.');
    }
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'privacy.erasure.cancel',
      entityType: 'PrivacyRequest',
      entityId: id,
      context: ctx,
    });
    return toPrivacyRequestView(doc);
  }

  async list(q: PrivacyRequestListQuery): Promise<Paginated<PrivacyRequestView>> {
    const filter: FilterQuery<PrivacyRequestDoc> = {};
    if (q.status) filter.status = q.status;
    if (q.q) filter.$or = [{ requestNo: containsText(q.q) }, { userName: containsText(q.q) }];
    const { docs, meta } = await findPage(this.requests, filter, q, { createdAt: -1, _id: -1 });
    const items = await Promise.all(
      docs.map(async (d) =>
        toPrivacyRequestView(d, d.status === 'PENDING' ? await this.blockersFor(d.userId) : undefined),
      ),
    );
    return { items, meta };
  }

  async get(id: string): Promise<PrivacyRequestView> {
    const doc = await this.getDoc(id);
    return toPrivacyRequestView(
      doc,
      doc.status === 'PENDING' ? await this.blockersFor(doc.userId) : undefined,
    );
  }

  private async getDoc(id: string): Promise<PrivacyRequestDoc> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('PrivacyRequest', id);
    const doc = await this.requests.findById(id).lean<PrivacyRequestDoc>().exec();
    if (!doc) throw new NotFoundError('PrivacyRequest', id);
    return doc;
  }

  /**
   * What must be settled before an account can be erased: people still on site, and wages not yet
   * paid (the payslip needs the payee). The last Super Admin cannot be erased.
   */
  async blockersFor(userId: Types.ObjectId): Promise<ErasureBlocker[]> {
    const out: ErasureBlocker[] = [];
    if (await this.roles.isLastSuperAdmin(userId.toHexString()))
      out.push({
        code: 'LAST_SUPER_ADMIN',
        message: 'This is the last Super Admin. Grant the role to someone else first.',
      });
    const pro = await this.professionalOf(userId);
    if (pro) {
      const active = await this.col('assignments').countDocuments({
        professionalId: pro._id,
        status: { $in: ['CONFIRMED', 'ACTIVE'] },
      });
      if (active)
        out.push({
          code: 'ACTIVE_ASSIGNMENTS',
          message: `${active} assignment(s) are confirmed or in progress. Complete, cancel or replace them first.`,
        });
      if (pro.personId) {
        const lines = await this.col('payroll_lines')
          .find({ personId: pro.personId, status: { $ne: 'PAID' } }, { projection: { runId: 1 } })
          .toArray();
        if (lines.length) {
          const live = await this.col('payroll_runs').countDocuments({
            _id: { $in: lines.map((l) => l.runId as Types.ObjectId) },
            status: { $ne: 'CANCELLED' },
          });
          if (live)
            out.push({
              code: 'UNPAID_PAYROLL',
              message: 'Some wages are not paid yet. Pay or cancel the payroll lines first.',
            });
        }
      }
    }
    return out;
  }

  async reject(
    staff: AuthUser,
    id: string,
    input: PrivacyDecisionInput,
    ctx: AuditContext,
  ): Promise<PrivacyRequestView> {
    const before = await this.getDoc(id);
    const doc = await this.decide(before, 'REJECTED', staff, input.note);
    await this.audit.record({
      actor: actorFromUser(staff),
      action: 'privacy.erasure.reject',
      entityType: 'PrivacyRequest',
      entityId: id,
      reason: input.note,
      context: ctx,
    });
    return toPrivacyRequestView(doc);
  }

  private async decide(
    before: PrivacyRequestDoc,
    status: 'COMPLETED' | 'REJECTED',
    staff: AuthUser,
    note: string,
    extra: Partial<PrivacyRequestDoc> = {},
    session?: ClientSession,
  ): Promise<PrivacyRequestDoc> {
    const staffDoc = await this.userDoc(staff.id, session);
    const doc = await this.requests
      .findOneAndUpdate(
        { _id: before._id, status: 'PENDING', version: before.version },
        {
          $set: {
            status,
            decidedAt: new Date(),
            decidedBy: new Types.ObjectId(staff.id),
            decidedByName: staffDoc ? String(staffDoc.name) : 'Staff',
            decisionNote: note,
            ...extra,
          },
          $inc: { version: 1 },
        },
        { new: true, session },
      )
      .lean<PrivacyRequestDoc>()
      .exec();
    if (!doc) throw new DomainError('STATE_CONFLICT', 'This request was already decided or cancelled.');
    return doc;
  }

  /* ------------------------------------------------------------------ erasure */

  async complete(
    staff: AuthUser,
    id: string,
    input: PrivacyDecisionInput,
    ctx: AuditContext,
  ): Promise<PrivacyRequestView> {
    const before = await this.getDoc(id);
    if (before.status !== 'PENDING')
      throw new DomainError('STATE_CONFLICT', 'This request was already decided or cancelled.');
    const blockers = await this.blockersFor(before.userId);
    if (blockers.length)
      throw new DomainError(
        'ERASURE_BLOCKED',
        blockers.map((b) => b.message).join(' '),
        blockers.map((b) => ({ field: b.code })),
      );

    const { doc, storageKeys } = await this.txn.run(async (session) => {
      const { summary, storageKeys } = await this.anonymise(before, session);
      const doc = await this.decide(before, 'COMPLETED', staff, input.note, { summary }, session);
      await this.audit.record(
        {
          actor: actorFromUser(staff),
          action: 'privacy.erasure.complete',
          entityType: 'User',
          entityId: before.userId.toHexString(),
          after: { requestNo: before.requestNo, summary },
          reason: input.note,
          context: ctx,
        },
        session,
      );
      return { doc, storageKeys };
    });

    // Files live outside the transaction; a failed delete is logged and does not undo the erasure.
    for (const key of storageKeys) {
      await this.storage.delete(key).catch((err: Error) => {
        this.logger.warn(`Erasure ${before.requestNo}: could not delete file ${key}: ${err.message}`);
      });
    }
    return toPrivacyRequestView(doc);
  }

  /** Anonymises everything tied to the account. Returns counts per collection and files to delete. */
  private async anonymise(
    req: PrivacyRequestDoc,
    session: ClientSession,
  ): Promise<{ summary: Record<string, number>; storageKeys: string[] }> {
    const userId = req.userId;
    const user = await this.userDoc(userId, session);
    if (!user) throw new NotFoundError('User', userId.toHexString());
    const now = new Date();
    const summary: Record<string, number> = {};
    const storageKeys: string[] = [];
    const opts = { session };

    // Account: contact details and credentials go; consent records stay as proof of consent.
    await this.col('users').updateOne(
      { _id: userId },
      {
        $set: {
          name: ERASED_NAME,
          status: 'DEACTIVATED',
          statusReason: `Erased on request ${req.requestNo}`,
          erasedAt: now,
        },
        $unset: {
          mobile: 1,
          mobileVerifiedAt: 1,
          email: 1,
          emailVerifiedAt: 1,
          passwordHash: 1,
          passwordReset: 1,
          mfa: 1,
          departmentIds: 1,
          lockedUntil: 1,
        },
        $inc: { permVersion: 1, version: 1 },
      },
      opts,
    );
    summary.account = 1;

    const revoked = await this.col('role_assignments').updateMany(
      { userId, active: true },
      { $set: { active: false, revokedAt: now, revokedBy: `privacy:${req.requestNo}` } },
      opts,
    );
    summary.roleGrantsRevoked = revoked.modifiedCount;

    for (const name of [
      'refresh_tokens',
      'notifications',
      'notification_preferences',
      'push_subscriptions',
    ]) {
      const r = await this.col(name).deleteMany({ userId }, opts);
      summary[name] = r.deletedCount;
    }
    if (typeof user.mobile === 'string') {
      const r = await this.col('otp_challenges').deleteMany({ mobile: user.mobile }, opts);
      summary.otp_challenges = r.deletedCount;
    }

    const complaints = await this.col('complaints').updateMany(
      { 'raisedBy.userId': userId },
      { $set: { 'raisedBy.name': ERASED_NAME } },
      opts,
    );
    summary.complaints = complaints.modifiedCount;

    // Leads the person sent from the public site before signing up.
    const leadMatch: Record<string, unknown>[] = [];
    if (typeof user.mobile === 'string') leadMatch.push({ 'lead.mobile': user.mobile });
    if (typeof user.email === 'string') leadMatch.push({ 'lead.email': user.email });
    if (leadMatch.length) {
      const leads = await this.col('enquiries').updateMany(
        { $or: leadMatch },
        { $set: { 'lead.name': ERASED_NAME, 'lead.mobile': '0000000000' }, $unset: { 'lead.email': 1 } },
        opts,
      );
      summary.enquiryLeads = leads.modifiedCount;
    }

    const pro = await this.professionalOf(userId, session);
    if (pro) {
      await this.col('professionals').updateOne(
        { _id: pro._id },
        {
          $set: {
            fullName: ERASED_NAME,
            status: 'DEACTIVATED',
            statusReason: `Erased on request ${req.requestNo}`,
            'eligibility.isMatchable': false,
            'eligibility.verifiedSkillIds': [],
            languages: [],
            qualifications: [],
          },
          $unset: {
            dob: 1,
            gender: 1,
            address: 1,
            currentAddress: 1,
            serviceLocation: 1,
            identity: 1,
            experience: 1,
            workPreferences: 1,
            emergencyContact: 1,
            bank: 1,
          },
          $inc: { version: 1 },
        },
        opts,
      );
      summary.professionalProfile = 1;

      if (pro.personId) {
        const personId = pro.personId as Types.ObjectId;
        // Freed so the same ID number or mobile can register afresh later.
        await this.col('persons').updateOne(
          { _id: personId },
          {
            $set: {
              fullName: ERASED_NAME,
              isActive: false,
              idHash: `erased:${personId.toHexString()}`,
              idLast4: '----',
            },
            $unset: { mobileHash: 1, activeRole: 1 },
          },
          opts,
        );
        summary.person = 1;
      }

      // Identity documents and attendance selfies are deleted outright, files and all.
      const docs = await this.col('documents')
        .find({ 'owner.id': pro._id }, { projection: { storageKey: 1 }, session })
        .toArray();
      storageKeys.push(...docs.map((d) => String(d.storageKey)).filter(Boolean));
      const removed = await this.col('documents').deleteMany({ 'owner.id': pro._id }, opts);
      summary.documents = removed.deletedCount;

      // Attendance stays (it is the basis of invoices and wages) without location or selfie.
      const att = await this.col('attendance_records').updateMany(
        { professionalId: pro._id },
        {
          $unset: {
            'checkIn.location': 1,
            'checkIn.selfieDocId': 1,
            'checkOut.location': 1,
            'checkOut.selfieDocId': 1,
          },
        },
        opts,
      );
      summary.attendanceStripped = att.modifiedCount;
    }

    return { summary, storageKeys };
  }
}
