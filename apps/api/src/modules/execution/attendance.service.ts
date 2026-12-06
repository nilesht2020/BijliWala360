import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import type { z } from 'zod';
import {
  adminAttendanceListQuerySchema,
  attendanceListQuerySchema,
  type AttendanceCorrectionInput,
  type AttendanceReviewInput,
  type AttendanceSummary,
  type AttendanceSummaryRow,
  type AttendanceView,
  type CheckInInput,
  type CheckOutInput,
  type CorrectionRequestInput,
  type PageMeta,
  type ProxyAttendanceInput,
  type SiteCodeView,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { isPlatformUser } from '../../core/auth/guards';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { AppConfig } from '../../core/config/app-config';
import { addDays, findPage, todayIn } from '../../core/database/query';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { OutboxService } from '../../core/outbox/outbox.service';
import { AssignmentsService } from '../allocation/assignments.service';
import { haversineKm, workingDates } from '../allocation/domain/schedule';
import { ProviderDirectory } from '../allocation/providers.service';
import type { AssignmentDoc } from '../allocation/schemas';
import { CompaniesService, companyScopeOf, type SiteDoc } from '../companies/companies.module';
import { DocumentsService } from '../documents/documents.service';
import { JobsService } from '../jobs/jobs.module';
import { NotificationsService } from '../notifications/notifications.service';
import { RolesService } from '../users/roles.service';
import { assigneeParty, ComplaintsService } from './complaints.service';
import {
  codeWindow,
  isValidSiteCode,
  localParts,
  minutesAfterStart,
  overtimeMinutes,
  shiftDateFor,
  siteCode,
  siteCodeKey,
  workedMinutes,
} from './domain';
import { LeaveService } from './leave.service';
import { ATTENDANCE_MODEL, type AttendanceDoc, type AttendanceEvent } from './schemas';

type ListQuery = z.infer<typeof attendanceListQuerySchema>;
type AdminListQuery = z.infer<typeof adminAttendanceListQuerySchema>;

const LIVE = ['CONFIRMED', 'ACTIVE'];

/**
 * Attendance (FR-ATT-01..07, FR-EMP-04). One record per assignment and shift date (the date the
 * shift starts, in the site's time zone). Check-in is flagged, never blocked, outside the
 * geofence; a rotating site code (shown as a QR) is the GPS alternative. The first check-in
 * activates the assignment and starts the job.
 */
@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);
  private readonly codeKey: Buffer;

  constructor(
    @InjectModel(ATTENDANCE_MODEL) private readonly records: Model<AttendanceDoc>,
    private readonly assignments: AssignmentsService,
    private readonly providers: ProviderDirectory,
    private readonly companies: CompaniesService,
    private readonly jobs: JobsService,
    private readonly documents: DocumentsService,
    private readonly complaints: ComplaintsService,
    private readonly leave: LeaveService,
    private readonly roles: RolesService,
    private readonly notifications: NotificationsService,
    private readonly outbox: OutboxService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
    private readonly app: AppConfig,
  ) {
    this.codeKey = siteCodeKey(app.env.HASH_PEPPER);
  }

  /* ---------------------------------------------------------------- helpers */

  private async site(siteId: Types.ObjectId): Promise<SiteDoc> {
    const site = (await this.companies.sitesByIds([siteId])).get(siteId.toHexString());
    if (!site) throw new NotFoundError('Site', siteId.toHexString());
    return site;
  }

  private async event(
    a: AssignmentDoc,
    site: SiteDoc,
    input: { lat?: number; lng?: number; accuracyM?: number; siteCode?: string },
    at: Date,
    by: string,
  ): Promise<AttendanceEvent> {
    const rotate = await this.config.get('attendance.siteCodeRotateSeconds');
    if (input.siteCode && !isValidSiteCode(this.codeKey, a.siteId.toHexString(), input.siteCode, at, rotate))
      throw new DomainError(
        'SITE_CODE_INVALID',
        'The site code is wrong or has expired. Scan the QR again.',
        [{ field: 'siteCode' }],
      );
    const geofence = site.geofenceMeters ?? (await this.config.get('attendance.geofenceMeters'));
    const hasGps = input.lat !== undefined && input.lng !== undefined;
    const distanceM = hasGps
      ? Math.round(haversineKm([input.lng as number, input.lat as number], site.location.coordinates) * 1000)
      : undefined;
    return {
      at,
      ...(hasGps
        ? { location: { type: 'Point', coordinates: [input.lng as number, input.lat as number] } }
        : {}),
      ...(input.accuracyM !== undefined ? { accuracyM: input.accuracyM } : {}),
      ...(distanceM !== undefined ? { distanceM } : {}),
      // A valid site code proves presence; otherwise the GPS distance decides (FR-ATT-02).
      outsideGeofence: input.siteCode ? false : distanceM === undefined || distanceM > geofence,
      method: input.siteCode ? 'SITE_CODE' : 'GPS',
      by: new Types.ObjectId(by),
      proxy: false,
    };
  }

  private recordBase(a: AssignmentDoc, date: string) {
    return {
      assignmentId: a._id,
      jobId: a.jobId,
      siteId: a.siteId,
      companyId: a.companyId,
      personId: a.personId,
      ...(a.professionalId ? { professionalId: a.professionalId } : {}),
      ...(a.vendorId ? { vendorId: a.vendorId } : {}),
      ...(a.workerId ? { workerId: a.workerId } : {}),
      date,
    };
  }

  /** Writes the check-in on the day's record (creating it, or filling a no-show placeholder). */
  private async writeCheckIn(
    a: AssignmentDoc,
    date: string,
    checkIn: AttendanceEvent,
    late: boolean,
    extra: { checkOut?: AttendanceEvent },
    session: ClientSession,
  ): Promise<AttendanceDoc> {
    const worked = extra.checkOut ? workedMinutes(checkIn.at, extra.checkOut.at) : undefined;
    const set = {
      checkIn,
      late,
      noShow: false,
      ...(extra.checkOut
        ? {
            checkOut: extra.checkOut,
            workedMinutes: worked,
            overtimeMinutes: overtimeMinutes(worked ?? 0, a.schedule.shift),
          }
        : {}),
    };
    try {
      const doc = await this.records
        .findOneAndUpdate(
          { assignmentId: a._id, date, checkIn: { $exists: false } },
          { $set: set, $setOnInsert: this.recordBase(a, date), $inc: { version: 1 } },
          { upsert: true, new: true, session },
        )
        .lean<AttendanceDoc>()
        .exec();
      return doc as AttendanceDoc;
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError('ATTENDANCE_ALREADY_MARKED', 'Attendance for this shift is already marked.');
      throw err;
    }
  }

  /* ---------------------------------------------------------------- check-in / check-out (FR-ATT-01/02) */

  private async ownAssignment(user: AuthUser, id: string): Promise<AssignmentDoc> {
    if (user.userType !== 'PROFESSIONAL') throw new NotFoundError('Assignment', id);
    const a = await this.assignments.findVisible(user, id);
    if (!a) throw new NotFoundError('Assignment', id);
    if (!LIVE.includes(a.status))
      throw new DomainError(
        'ASSIGNMENT_NOT_ACTIVE',
        `Assignment ${a.assignmentNo} is ${a.status.toLowerCase()}.`,
      );
    return a;
  }

  async checkIn(
    user: AuthUser,
    assignmentId: string,
    input: CheckInInput,
    ctx: AuditContext,
  ): Promise<AttendanceDoc> {
    const a = await this.ownAssignment(user, assignmentId);
    const now = new Date();
    const local = localParts(now, a.schedule.timezone);
    const date = shiftDateFor(a.schedule, local);
    if (!date)
      throw new DomainError('NOT_SCHEDULED_TODAY', 'You are not scheduled to work on this assignment today.');
    if ((await this.leave.onLeaveOn([a.personId], date)).size > 0)
      throw new DomainError('ON_LEAVE', 'You are on approved leave today.');
    if (input.selfieDocId && a.professionalId)
      await this.documents.assertUsable(
        input.selfieDocId,
        'PROFESSIONAL',
        a.professionalId.toHexString(),
        'ATTENDANCE_SELFIE',
      );
    const site = await this.site(a.siteId);
    const event = await this.event(a, site, input, now, user.id);
    if (input.selfieDocId) event.selfieDocId = new Types.ObjectId(input.selfieDocId);
    const lateAfter = await this.config.get('attendance.lateAfterMinutes');
    const late = minutesAfterStart(date, a.schedule.shift, local) > lateAfter;
    return this.txn.run(async (session) => {
      const rec = await this.writeCheckIn(a, date, event, late, {}, session);
      await this.assignments.activateOnCheckIn(a, user.id, session);
      await this.outbox.add(
        {
          type: 'attendance.checked_in',
          aggregateType: 'AttendanceRecord',
          aggregateId: rec._id.toHexString(),
          payload: { assignmentId, date, late, outsideGeofence: event.outsideGeofence },
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'attendance.check_in',
          entityType: 'AttendanceRecord',
          entityId: rec._id.toHexString(),
          after: {
            date,
            method: event.method,
            distanceM: event.distanceM,
            outsideGeofence: event.outsideGeofence,
            late,
          },
          context: ctx,
        },
        session,
      );
      return rec;
    });
  }

  async checkOut(
    user: AuthUser,
    assignmentId: string,
    input: CheckOutInput,
    ctx: AuditContext,
  ): Promise<AttendanceDoc> {
    const a = await this.ownAssignment(user, assignmentId);
    const now = new Date();
    const windowHours = await this.config.get('attendance.checkOutWindowHours');
    const open = await this.records
      .findOne({
        assignmentId: a._id,
        'checkIn.at': { $gte: new Date(now.getTime() - windowHours * 3_600_000) },
        checkOut: { $exists: false },
      })
      .sort({ 'checkIn.at': -1 })
      .lean<AttendanceDoc>()
      .exec();
    if (!open?.checkIn) throw new DomainError('CHECKOUT_BEFORE_CHECKIN', 'Check in before checking out.');
    const site = await this.site(a.siteId);
    const event = await this.event(a, site, input, now, user.id);
    const worked = workedMinutes(open.checkIn.at, now);
    const updated = await this.records
      .findOneAndUpdate(
        { _id: open._id, version: open.version, checkOut: { $exists: false } },
        {
          $set: {
            checkOut: event,
            workedMinutes: worked,
            overtimeMinutes: overtimeMinutes(worked, a.schedule.shift),
          },
          $inc: { version: 1 },
        },
        { new: true },
      )
      .lean<AttendanceDoc>()
      .exec();
    if (!updated)
      throw new DomainError('CONCURRENT_MODIFICATION', 'Attendance changed at the same time. Reload.');
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'attendance.check_out',
      entityType: 'AttendanceRecord',
      entityId: open._id.toHexString(),
      after: { workedMinutes: worked, outsideGeofence: event.outsideGeofence },
      context: ctx,
    });
    return updated;
  }

  /** FR-ATT-03: a Vendor Admin marks attendance for a worker without a login (tagged proxy). */
  async proxy(user: AuthUser, input: ProxyAttendanceInput, ctx: AuditContext): Promise<AttendanceDoc> {
    if (user.userType !== 'VENDOR') throw new NotFoundError('Assignment', input.assignmentId);
    const a = await this.assignments.findVisible(user, input.assignmentId);
    if (!a || !a.workerId) throw new NotFoundError('Assignment', input.assignmentId);
    if (!LIVE.includes(a.status))
      throw new DomainError(
        'ASSIGNMENT_NOT_ACTIVE',
        `Assignment ${a.assignmentNo} is ${a.status.toLowerCase()}.`,
      );
    if (!workingDates(a.schedule).includes(input.date))
      throw new DomainError('NOT_SCHEDULED_TODAY', 'The worker is not scheduled on that date.', [
        { field: 'date' },
      ]);
    if (input.date > todayIn(a.schedule.timezone))
      throw new DomainError('VALIDATION_FAILED', 'Attendance cannot be marked for a future date.', [
        { field: 'date' },
      ]);
    const checkInAt = new Date(input.checkInAt);
    if (checkInAt.getTime() > Date.now())
      throw new DomainError('VALIDATION_FAILED', 'The check-in time is in the future.', [
        { field: 'checkInAt' },
      ]);
    const by = new Types.ObjectId(user.id);
    const proxyEvent = (at: Date): AttendanceEvent => ({
      at,
      outsideGeofence: false,
      method: 'PROXY',
      by,
      proxy: true,
    });
    const local = localParts(checkInAt, a.schedule.timezone);
    const lateAfter = await this.config.get('attendance.lateAfterMinutes');
    const late = minutesAfterStart(input.date, a.schedule.shift, local) > lateAfter;
    return this.txn.run(async (session) => {
      const rec = await this.writeCheckIn(
        a,
        input.date,
        proxyEvent(checkInAt),
        late,
        input.checkOutAt ? { checkOut: proxyEvent(new Date(input.checkOutAt)) } : {},
        session,
      );
      await this.assignments.activateOnCheckIn(a, user.id, session);
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'attendance.proxy',
          entityType: 'AttendanceRecord',
          entityId: rec._id.toHexString(),
          after: {
            date: input.date,
            checkInAt: input.checkInAt,
            checkOutAt: input.checkOutAt ?? null,
            note: input.note ?? null,
          },
          context: ctx,
        },
        session,
      );
      return rec;
    });
  }

  /* ---------------------------------------------------------------- reads */

  private async scopedFilter(user: AuthUser): Promise<FilterQuery<AttendanceDoc>> {
    const { filter } = await this.assignments.scopeFor(user);
    return filter as FilterQuery<AttendanceDoc>;
  }

  async list(user: AuthUser, q: ListQuery): Promise<{ items: AttendanceView[]; meta: PageMeta }> {
    const filter = await this.scopedFilter(user);
    if (q.jobId) filter.jobId = new Types.ObjectId(q.jobId);
    if (q.assignmentId) filter.assignmentId = new Types.ObjectId(q.assignmentId);
    // AND with the user's own site scope rather than replacing it.
    if (q.siteId) filter.$and = [{ siteId: new Types.ObjectId(q.siteId) }];
    if (q.from || q.to)
      filter.date = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
    const { docs, meta } = await findPage(this.records, filter, q, { date: -1, _id: -1 });
    return { items: await this.toViews(docs, false), meta };
  }

  async adminList(q: AdminListQuery): Promise<{ items: AttendanceView[]; meta: PageMeta }> {
    const filter: FilterQuery<AttendanceDoc> = {};
    if (q.jobId) filter.jobId = new Types.ObjectId(q.jobId);
    if (q.assignmentId) filter.assignmentId = new Types.ObjectId(q.assignmentId);
    if (q.siteId) filter.siteId = new Types.ObjectId(q.siteId);
    if (q.personId) filter.personId = new Types.ObjectId(q.personId);
    if (q.correctionRequested === 'true') filter['correctionRequest.status'] = 'OPEN';
    if (q.noShow) filter.noShow = q.noShow === 'true';
    if (q.from || q.to)
      filter.date = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
    const { docs, meta } = await findPage(this.records, filter, q, { date: -1, _id: -1 });
    return { items: await this.toViews(docs, true), meta };
  }

  async getDoc(id: string): Promise<AttendanceDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.records.findById(id).lean<AttendanceDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Attendance record', id);
    return doc;
  }

  private async getScoped(user: AuthUser, id: string): Promise<AttendanceDoc> {
    const filter = await this.scopedFilter(user);
    const doc = Types.ObjectId.isValid(id)
      ? await this.records
          .findOne({ _id: id, ...filter })
          .lean<AttendanceDoc>()
          .exec()
      : null;
    if (!doc) throw new NotFoundError('Attendance record', id);
    return doc;
  }

  /* ---------------------------------------------------------------- company review (FR-ATT-04) */

  async review(
    user: AuthUser,
    id: string,
    input: AttendanceReviewInput,
    ctx: AuditContext,
  ): Promise<AttendanceDoc> {
    if (!companyScopeOf(user)) throw new NotFoundError('Attendance record', id);
    const rec = await this.getScoped(user, id);
    if (!rec.checkIn) throw new DomainError('INVALID_STATE_TRANSITION', 'There is no check-in to review.');
    if (rec.companyReview)
      throw new DomainError('ATTENDANCE_ALREADY_REVIEWED', 'This day was already reviewed.');
    const a = (await this.assignments.docsByIds([rec.assignmentId])).get(rec.assignmentId.toHexString());
    if (!a) throw new NotFoundError('Assignment', rec.assignmentId.toHexString());
    return this.txn.run(async (session) => {
      let complaintId: Types.ObjectId | undefined;
      if (input.status === 'DISPUTED') {
        const c = await this.complaints.createSystem(
          {
            raisedBy: { userId: new Types.ObjectId(user.id), userType: user.userType, name: 'Company' },
            ref: { type: 'ATTENDANCE', id: rec._id, label: `${a.assignmentNo} on ${rec.date}` },
            companyId: rec.companyId,
            jobId: rec.jobId,
            againstParty: assigneeParty(a),
            category: 'ATTENDANCE_DISPUTE',
            severity: 'MEDIUM',
            subject: `Attendance disputed: ${a.assigneeName} on ${rec.date}`,
            description: input.note ?? 'Disputed by the company.',
          },
          actorFromUser(user),
          session,
        );
        complaintId = c._id;
      }
      const updated = await this.records
        .findOneAndUpdate(
          { _id: rec._id, version: rec.version, companyReview: { $exists: false } },
          {
            $set: {
              companyReview: {
                status: input.status,
                by: new Types.ObjectId(user.id),
                at: new Date(),
                ...(input.note ? { note: input.note } : {}),
                ...(complaintId ? { complaintId } : {}),
              },
            },
            $inc: { version: 1 },
          },
          { new: true, session },
        )
        .lean<AttendanceDoc>()
        .exec();
      if (!updated)
        throw new DomainError('ATTENDANCE_ALREADY_REVIEWED', 'This day was reviewed at the same time.');
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: `attendance.${input.status.toLowerCase()}`,
          entityType: 'AttendanceRecord',
          entityId: id,
          after: { status: input.status, complaintId: complaintId?.toHexString() },
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  /** The daily grid's "confirm all": confirms checked-in, unreviewed days in the user's scope. */
  async confirmMany(user: AuthUser, ids: string[], ctx: AuditContext): Promise<{ confirmed: number }> {
    if (!companyScopeOf(user)) return { confirmed: 0 };
    const filter = await this.scopedFilter(user);
    const res = await this.records.updateMany(
      {
        ...filter,
        _id: { $in: ids.map((i) => new Types.ObjectId(i)) },
        checkIn: { $exists: true },
        companyReview: { $exists: false },
      },
      {
        $set: { companyReview: { status: 'CONFIRMED', by: new Types.ObjectId(user.id), at: new Date() } },
        $inc: { version: 1 },
      },
    );
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'attendance.confirm_many',
      entityType: 'AttendanceRecord',
      entityId: ids[0] ?? '',
      after: { requested: ids.length, confirmed: res.modifiedCount },
      context: ctx,
    });
    return { confirmed: res.modifiedCount };
  }

  /* ---------------------------------------------------------------- corrections (FR-ATT-05, FR-EMP-04) */

  async requestCorrection(user: AuthUser, id: string, input: CorrectionRequestInput): Promise<AttendanceDoc> {
    if (companyScopeOf(user)) throw new NotFoundError('Attendance record', id);
    const rec = await this.getScoped(user, id);
    if (rec.payrollRunId)
      throw new DomainError('INVALID_STATE_TRANSITION', 'This day has already been paid.');
    const updated = await this.records
      .findOneAndUpdate(
        { _id: rec._id, version: rec.version },
        {
          $set: {
            correctionRequest: {
              status: 'OPEN',
              by: new Types.ObjectId(user.id),
              at: new Date(),
              reason: input.reason,
              ...(input.checkInAt ? { checkInAt: new Date(input.checkInAt) } : {}),
              ...(input.checkOutAt ? { checkOutAt: new Date(input.checkOutAt) } : {}),
            },
          },
          $inc: { version: 1 },
        },
        { new: true },
      )
      .lean<AttendanceDoc>()
      .exec();
    if (!updated)
      throw new DomainError('CONCURRENT_MODIFICATION', 'Attendance changed at the same time. Reload.');
    return updated;
  }

  /** Admin correction with a reason; the before/after is kept on the record and audited. */
  async correct(
    id: string,
    input: AttendanceCorrectionInput,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<AttendanceDoc> {
    const rec = await this.getDoc(id);
    if (rec.payrollRunId)
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        'This day has already been paid; correct it in payroll.',
      );
    const a = (await this.assignments.docsByIds([rec.assignmentId])).get(rec.assignmentId.toHexString());
    if (!a) throw new NotFoundError('Assignment', rec.assignmentId.toHexString());
    const by = new Types.ObjectId(user.id);
    const adminEvent = (at: Date): AttendanceEvent => ({
      at,
      outsideGeofence: false,
      method: 'ADMIN',
      by,
      proxy: false,
    });
    const checkIn =
      input.checkInAt === undefined
        ? rec.checkIn
        : input.checkInAt === null
          ? undefined
          : {
              ...(rec.checkIn ?? adminEvent(new Date(input.checkInAt))),
              at: new Date(input.checkInAt),
              method: 'ADMIN' as const,
            };
    const checkOut =
      input.checkOutAt === undefined
        ? rec.checkOut
        : input.checkOutAt === null
          ? undefined
          : {
              ...(rec.checkOut ?? adminEvent(new Date(input.checkOutAt))),
              at: new Date(input.checkOutAt),
              method: 'ADMIN' as const,
            };
    if (checkOut && !checkIn)
      throw new DomainError('CHECKOUT_BEFORE_CHECKIN', 'A check-out needs a check-in.');
    if (checkIn && checkOut && checkOut.at <= checkIn.at)
      throw new DomainError('VALIDATION_FAILED', 'Check-out must be after check-in.', [
        { field: 'checkOutAt' },
      ]);
    const worked = checkIn && checkOut ? workedMinutes(checkIn.at, checkOut.at) : undefined;
    const lateAfter = await this.config.get('attendance.lateAfterMinutes');
    const late = checkIn
      ? minutesAfterStart(rec.date, a.schedule.shift, localParts(checkIn.at, a.schedule.timezone)) > lateAfter
      : false;
    const before = { checkInAt: rec.checkIn?.at ?? null, checkOutAt: rec.checkOut?.at ?? null };
    const after = { checkInAt: checkIn?.at ?? null, checkOutAt: checkOut?.at ?? null };
    const unset: Record<string, 1> = {};
    if (!checkIn) unset.checkIn = 1;
    if (!checkOut) {
      unset.checkOut = 1;
      unset.workedMinutes = 1;
      unset.overtimeMinutes = 1;
    }
    return this.txn.run(async (session) => {
      const updated = await this.records
        .findOneAndUpdate(
          { _id: rec._id, version: rec.version },
          {
            $set: {
              ...(checkIn ? { checkIn } : {}),
              ...(checkOut
                ? {
                    checkOut,
                    workedMinutes: worked,
                    overtimeMinutes: overtimeMinutes(worked ?? 0, a.schedule.shift),
                  }
                : {}),
              late,
              noShow: !checkIn,
              ...(rec.correctionRequest?.status === 'OPEN' ? { 'correctionRequest.status': 'RESOLVED' } : {}),
            },
            ...(Object.keys(unset).length ? { $unset: unset } : {}),
            $push: { corrections: { by, at: new Date(), reason: input.reason, before, after } },
            $inc: { version: 1 },
          },
          { new: true, session },
        )
        .lean<AttendanceDoc>()
        .exec();
      if (!updated)
        throw new DomainError('CONCURRENT_MODIFICATION', 'Attendance changed at the same time. Reload.');
      if (checkIn) await this.assignments.activateOnCheckIn(a, user.id, session);
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'attendance.correct',
          entityType: 'AttendanceRecord',
          entityId: id,
          before,
          after,
          reason: input.reason,
          context: ctx,
        },
        session,
      );
      return updated;
    });
  }

  /* ---------------------------------------------------------------- no-show sweep (FR-ATT-06) */

  /**
   * Runs every few minutes. For each live assignment due today whose shift started more than the
   * grace period ago without a check-in, writes a no-show placeholder (once, by the unique index)
   * and alerts Ops and the provider. A later check-in fills the placeholder.
   */
  /**
   * Duty reminder (requirement doc §9): from `notification.dutyReminderHour` IST the evening before,
   * each assignee with a working day tomorrow (not on approved leave) is reminded once. The marker in
   * `duty_reminders` (unique per assignment and date, kept 7 days) makes the hourly job idempotent.
   */
  async sendDutyReminders(now = new Date()): Promise<number> {
    const fromHour = await this.config.get('notification.dutyReminderHour');
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(now),
    );
    if (hour < fromHour) return 0;
    const tomorrow = addDays(todayIn('Asia/Kolkata', now), 1);
    const weekday = new Date(`${tomorrow}T00:00:00Z`).getUTCDay();
    const due = (await this.assignments.liveCovering(tomorrow)).filter(
      (a) => a.schedule.weekdays.includes(weekday) && !(a.schedule.excludedDates ?? []).includes(tomorrow),
    );
    if (due.length === 0) return 0;
    const onLeave = await this.leave.onLeaveOn(
      due.map((a) => a.personId),
      tomorrow,
    );
    const markers = this.records.db.collection('duty_reminders');
    await markers.createIndex({ assignmentId: 1, date: 1 }, { unique: true });
    await markers.createIndex({ at: 1 }, { expireAfterSeconds: 7 * 86_400 });
    const pad = (m: number) =>
      `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    let sent = 0;
    for (const a of due) {
      if (onLeave.has(a.personId.toHexString())) continue;
      const recipients = a.assigneeUserId
        ? [a.assigneeUserId.toHexString()]
        : a.vendorId
          ? (await this.providers.vendorAdminUserIds(a.vendorId)).map(String)
          : [];
      if (recipients.length === 0) continue;
      const marked = await markers
        .insertOne({ assignmentId: a._id, date: tomorrow, at: now })
        .then(() => true)
        .catch((err: { code?: number }) => {
          if (err.code === 11000) return false;
          throw err;
        });
      if (!marked) continue;
      await this.notifications.requestNow({
        eventType: 'assignment.duty_reminder',
        priority: 'NORMAL',
        recipients: recipients.map((userId) => ({ userId })),
        data: {
          assignmentNo: a.assignmentNo,
          name: a.assigneeName,
          date: tomorrow,
          shift: `${pad(a.schedule.shift.startMin)}–${pad(a.schedule.shift.endMin)}`,
          id: a._id.toHexString(),
        },
      });
      sent += 1;
    }
    return sent;
  }

  async sweepNoShows(now = new Date()): Promise<number> {
    const grace = await this.config.get('attendance.noShowGraceMinutes');
    const today = todayIn('Asia/Kolkata', now);
    const yesterday = todayIn('Asia/Kolkata', new Date(now.getTime() - 86_400_000));
    const candidates = new Map(
      [
        ...(await this.assignments.liveCovering(today)),
        ...(await this.assignments.liveCovering(yesterday)),
      ].map((a) => [a._id.toHexString(), a]),
    );
    const due: Array<{ a: AssignmentDoc; date: string }> = [];
    for (const a of candidates.values()) {
      const local = localParts(now, a.schedule.timezone);
      const date = shiftDateFor(a.schedule, local);
      if (!date) continue;
      if (minutesAfterStart(date, a.schedule.shift, local) <= grace) continue;
      due.push({ a, date });
    }
    if (due.length === 0) return 0;
    const existing = await this.records
      .find({ $or: due.map((d) => ({ assignmentId: d.a._id, date: d.date })) }, { assignmentId: 1, date: 1 })
      .lean<AttendanceDoc[]>()
      .exec();
    const have = new Set(existing.map((r) => `${r.assignmentId.toHexString()}:${r.date}`));
    const ops = (await this.roles.userIdsWithRole('OPS_ADMIN')).map(String);
    let created = 0;
    for (const { a, date } of due) {
      if (have.has(`${a._id.toHexString()}:${date}`)) continue;
      if ((await this.leave.onLeaveOn([a.personId], date)).size > 0) continue;
      try {
        await this.txn.run(async (session) => {
          await this.records.create(
            [
              {
                ...this.recordBase(a, date),
                noShow: true,
                noShowAlertedAt: now,
                late: false,
                corrections: [],
              },
            ],
            {
              session,
            },
          );
          const providerUsers = a.assigneeUserId
            ? [a.assigneeUserId.toHexString()]
            : a.vendorId
              ? (await this.providers.vendorAdminUserIds(a.vendorId)).map(String)
              : [];
          await this.notifications.request(
            {
              eventType: 'attendance.no_show',
              priority: 'CRITICAL',
              recipients: [...new Set([...ops, ...providerUsers])].map((userId) => ({ userId })),
              data: { assignmentNo: a.assignmentNo, name: a.assigneeName, date, id: a._id.toHexString() },
            },
            session,
          );
          await this.outbox.add(
            {
              type: 'attendance.no_show',
              aggregateType: 'Assignment',
              aggregateId: a._id.toHexString(),
              payload: { assignmentId: a._id.toHexString(), date },
            },
            session,
          );
        });
        created += 1;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
      }
    }
    if (created > 0) this.logger.log(`Flagged ${created} no-show(s)`);
    return created;
  }

  /* ---------------------------------------------------------------- summary (FR-ATT-07) */

  /** Days, hours and overtime per assignment in a period; the input for attendance billing (Phase 7). */
  async summary(jobId: string, from: string, to: string): Promise<AttendanceSummary> {
    const job = await this.jobs.getDoc(jobId);
    const page = await this.assignments.adminList({ page: 1, pageSize: 100, jobId: job._id.toHexString() });
    const docs = await this.assignments.docsByIds(page.items.map((a) => new Types.ObjectId(a.id)));
    const records = await this.records
      .find({ jobId: job._id, date: { $gte: from, $lte: to } })
      .lean<AttendanceDoc[]>()
      .exec();
    const byAssignment = new Map<string, AttendanceDoc[]>();
    for (const r of records)
      byAssignment.set(r.assignmentId.toHexString(), [
        ...(byAssignment.get(r.assignmentId.toHexString()) ?? []),
        r,
      ]);
    const today = todayIn(job.schedule.timezone);
    const rows: AttendanceSummaryRow[] = [];
    for (const v of page.items) {
      const a = docs.get(v.id);
      if (!a) continue;
      const rs = byAssignment.get(v.id) ?? [];
      const last = to < today ? to : today;
      const scheduledDays = workingDates(a.schedule).filter((d) => d >= from && d <= last).length;
      rows.push({
        assignmentId: v.id,
        assignmentNo: a.assignmentNo,
        personName: a.assigneeName,
        ...(v.positionTitle ? { positionTitle: v.positionTitle } : {}),
        scheduledDays,
        presentDays: rs.filter((r) => r.checkIn).length,
        confirmedDays: rs.filter((r) => r.companyReview?.status === 'CONFIRMED').length,
        disputedDays: rs.filter((r) => r.companyReview?.status === 'DISPUTED').length,
        noShowDays: rs.filter((r) => r.noShow && !r.checkIn).length,
        lateDays: rs.filter((r) => r.late).length,
        workedMinutes: rs.reduce((s, r) => s + (r.workedMinutes ?? 0), 0),
        overtimeMinutes: rs.reduce((s, r) => s + (r.overtimeMinutes ?? 0), 0),
      });
    }
    const sum = (k: keyof AttendanceSummary['totals']) => rows.reduce((s, r) => s + r[k], 0);
    return {
      jobId,
      from,
      to,
      rows,
      totals: {
        scheduledDays: sum('scheduledDays'),
        presentDays: sum('presentDays'),
        confirmedDays: sum('confirmedDays'),
        disputedDays: sum('disputedDays'),
        noShowDays: sum('noShowDays'),
        lateDays: sum('lateDays'),
        workedMinutes: sum('workedMinutes'),
        overtimeMinutes: sum('overtimeMinutes'),
      },
    };
  }

  /* ---------------------------------------------------------------- billing and payroll hooks (Phase 7) */

  /**
   * Client-approved days not yet billed (FR-BIL-01): checked in and confirmed by the company.
   * Disputed and unreviewed days are not billable.
   */
  async billable(
    jobId: Types.ObjectId,
    from: string,
    to: string,
    session?: ClientSession,
  ): Promise<AttendanceDoc[]> {
    return this.records
      .find(
        {
          jobId,
          date: { $gte: from, $lte: to },
          checkIn: { $exists: true },
          'companyReview.status': 'CONFIRMED',
          billedInvoiceId: { $exists: false },
        },
        undefined,
        { session },
      )
      .lean<AttendanceDoc[]>()
      .exec();
  }

  /** Jobs that have billable days in the period (billing run). */
  async jobsWithBillable(from: string, to: string, companyId?: Types.ObjectId): Promise<Types.ObjectId[]> {
    return (await this.records.distinct('jobId', {
      date: { $gte: from, $lte: to },
      checkIn: { $exists: true },
      'companyReview.status': 'CONFIRMED',
      billedInvoiceId: { $exists: false },
      ...(companyId ? { companyId } : {}),
    })) as Types.ObjectId[];
  }

  /** Marks days billed exactly once; fails if any was billed concurrently. */
  async markBilled(ids: Types.ObjectId[], invoiceId: Types.ObjectId, session: ClientSession): Promise<void> {
    const res = await this.records.updateMany(
      { _id: { $in: ids }, billedInvoiceId: { $exists: false } },
      { $set: { billedInvoiceId: invoiceId }, $inc: { version: 1 } },
      { session },
    );
    if (res.modifiedCount !== ids.length)
      throw new DomainError(
        'CONCURRENT_MODIFICATION',
        'Some days were billed at the same time. Generate again.',
      );
  }

  async releaseBilled(invoiceId: Types.ObjectId, session: ClientSession): Promise<void> {
    await this.records.updateMany(
      { billedInvoiceId: invoiceId },
      { $unset: { billedInvoiceId: 1 } },
      { session },
    );
  }

  /** Approved days not yet paid (FR-PAY-01): checked in and confirmed by the company. */
  async payable(
    from: string,
    to: string,
    filter: { companyId?: Types.ObjectId; jobId?: Types.ObjectId },
    session?: ClientSession,
  ): Promise<AttendanceDoc[]> {
    return this.records
      .find(
        {
          ...filter,
          date: { $gte: from, $lte: to },
          checkIn: { $exists: true },
          'companyReview.status': 'CONFIRMED',
          payrollRunId: { $exists: false },
        },
        undefined,
        { session },
      )
      .lean<AttendanceDoc[]>()
      .exec();
  }

  /** Marks days paid exactly once (ARCHITECTURE §11.3): a concurrent run makes this fail. */
  async markPaid(ids: Types.ObjectId[], runId: Types.ObjectId, session: ClientSession): Promise<void> {
    const res = await this.records.updateMany(
      { _id: { $in: ids }, payrollRunId: { $exists: false } },
      { $set: { payrollRunId: runId }, $inc: { version: 1 } },
      { session },
    );
    if (res.modifiedCount !== ids.length)
      throw new DomainError(
        'ATTENDANCE_ALREADY_PAID',
        'Some days were included in another payroll run at the same time.',
      );
  }

  async releasePayroll(runId: Types.ObjectId, session: ClientSession): Promise<void> {
    await this.records.updateMany({ payrollRunId: runId }, { $unset: { payrollRunId: 1 } }, { session });
  }

  /* ---------------------------------------------------------------- site code (QR attendance) */

  async siteCodeFor(user: AuthUser, siteId: string): Promise<SiteCodeView> {
    if (!Types.ObjectId.isValid(siteId)) throw new NotFoundError('Site', siteId);
    const site = await this.site(new Types.ObjectId(siteId));
    if (!isPlatformUser(user)) {
      const scope = companyScopeOf(user);
      if (
        !scope ||
        scope.companyId !== site.companyId.toHexString() ||
        (scope.siteIds && !scope.siteIds.includes(siteId))
      )
        throw new NotFoundError('Site', siteId);
    }
    const rotate = await this.config.get('attendance.siteCodeRotateSeconds');
    const now = new Date();
    const window = codeWindow(now, rotate);
    const code = siteCode(this.codeKey, siteId, window);
    return {
      siteId,
      code,
      url: `${this.app.env.WEB_BASE_URL}/provider/check-in?site=${siteId}&code=${code}`,
      validUntil: new Date((window + 1) * rotate * 1000).toISOString(),
      rotateSeconds: rotate,
    };
  }

  /* ---------------------------------------------------------------- views */

  async recordsFor(assignmentIds: Types.ObjectId[], date: string): Promise<Map<string, AttendanceDoc>> {
    if (assignmentIds.length === 0) return new Map();
    const docs = await this.records
      .find({ assignmentId: { $in: assignmentIds }, date })
      .lean<AttendanceDoc[]>()
      .exec();
    return new Map(docs.map((d) => [d.assignmentId.toHexString(), d]));
  }

  async toViews(docs: AttendanceDoc[], admin: boolean): Promise<AttendanceView[]> {
    const assignments = await this.assignments.docsByIds(
      [...new Set(docs.map((d) => d.assignmentId.toHexString()))].map((i) => new Types.ObjectId(i)),
    );
    const jobs = await this.jobs.docsByIds(
      [...new Set(docs.map((d) => d.jobId.toHexString()))].map((i) => new Types.ObjectId(i)),
    );
    const ev = (e: AttendanceEvent | undefined) =>
      e && {
        at: new Date(e.at).toISOString(),
        // Raw coordinates are for admins only; others see the distance and the geofence flag.
        ...(e.location && admin ? { lng: e.location.coordinates[0], lat: e.location.coordinates[1] } : {}),
        ...(e.accuracyM !== undefined ? { accuracyM: e.accuracyM } : {}),
        ...(e.distanceM !== undefined ? { distanceM: e.distanceM } : {}),
        outsideGeofence: e.outsideGeofence,
        method: e.method,
        ...(e.selfieDocId ? { selfieDocId: e.selfieDocId.toHexString() } : {}),
        proxy: e.proxy,
      };
    return docs.map((d) => {
      const a = assignments.get(d.assignmentId.toHexString());
      const job = jobs.get(d.jobId.toHexString());
      const position = job?.positions.find((p) => a && p._id.equals(a.positionId));
      const checkIn = ev(d.checkIn);
      const checkOut = ev(d.checkOut);
      return {
        id: d._id.toHexString(),
        assignmentId: d.assignmentId.toHexString(),
        ...(a ? { assignmentNo: a.assignmentNo, personName: a.assigneeName } : {}),
        jobId: d.jobId.toHexString(),
        ...(job ? { jobNo: job.jobNo } : {}),
        ...(position ? { positionTitle: position.title } : {}),
        siteId: d.siteId.toHexString(),
        date: d.date,
        ...(checkIn ? { checkIn } : {}),
        ...(checkOut ? { checkOut } : {}),
        late: d.late,
        ...(d.workedMinutes !== undefined ? { workedMinutes: d.workedMinutes } : {}),
        ...(d.overtimeMinutes !== undefined ? { overtimeMinutes: d.overtimeMinutes } : {}),
        noShow: d.noShow,
        ...(d.companyReview
          ? {
              companyReview: {
                status: d.companyReview.status,
                at: new Date(d.companyReview.at).toISOString(),
                ...(d.companyReview.note ? { note: d.companyReview.note } : {}),
                ...(d.companyReview.complaintId
                  ? { complaintId: d.companyReview.complaintId.toHexString() }
                  : {}),
              },
            }
          : {}),
        ...(d.correctionRequest
          ? {
              correctionRequest: {
                status: d.correctionRequest.status,
                reason: d.correctionRequest.reason,
                at: new Date(d.correctionRequest.at).toISOString(),
                ...(d.correctionRequest.checkInAt
                  ? { checkInAt: new Date(d.correctionRequest.checkInAt).toISOString() }
                  : {}),
                ...(d.correctionRequest.checkOutAt
                  ? { checkOutAt: new Date(d.correctionRequest.checkOutAt).toISOString() }
                  : {}),
              },
            }
          : {}),
        ...(admin
          ? {
              corrections: d.corrections.map((c) => ({
                at: new Date(c.at).toISOString(),
                reason: c.reason,
                before: c.before,
                after: c.after,
              })),
            }
          : {}),
        version: d.version,
      };
    });
  }

  async toView(doc: AttendanceDoc, admin: boolean): Promise<AttendanceView> {
    const [v] = await this.toViews([doc], admin);
    return v as AttendanceView;
  }
}
