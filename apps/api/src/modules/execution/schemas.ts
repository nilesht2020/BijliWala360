import { Schema, Types } from 'mongoose';
import {
  COMPLAINT_SEVERITIES,
  COMPLAINT_STATUSES,
  LEAVE_STATUSES,
  type ComplaintCategory,
  type ComplaintOutcome,
  type ComplaintRefType,
  type ComplaintSeverity,
  type ComplaintStatus,
  type LeaveStatus,
  type LeaveType,
  type PerformanceInputs,
  type PerformanceSubject,
} from '@bijliwala/contracts';

/* Collections of the execution phase (DATABASE §10, §15.4 leave). */

export const ATTENDANCE_MODEL = 'AttendanceRecord';
export const COMPLAINT_MODEL = 'Complaint';
export const RATING_MODEL = 'Rating';
export const PERFORMANCE_MODEL = 'PerformanceSnapshot';
export const LEAVE_MODEL = 'LeaveRequest';

/* ================================================================ attendance_records */

export interface AttendanceEvent {
  at: Date;
  location?: { type: 'Point'; coordinates: [number, number] };
  accuracyM?: number;
  distanceM?: number;
  outsideGeofence: boolean;
  method: 'GPS' | 'SITE_CODE' | 'PROXY' | 'ADMIN';
  selfieDocId?: Types.ObjectId;
  by: Types.ObjectId;
  proxy: boolean;
}

export interface AttendanceDoc {
  _id: Types.ObjectId;
  assignmentId: Types.ObjectId;
  jobId: Types.ObjectId;
  siteId: Types.ObjectId;
  companyId: Types.ObjectId;
  personId: Types.ObjectId;
  professionalId?: Types.ObjectId;
  vendorId?: Types.ObjectId;
  workerId?: Types.ObjectId;
  /** Site-local calendar date of the shift start. */
  date: string;
  checkIn?: AttendanceEvent;
  checkOut?: AttendanceEvent;
  late: boolean;
  workedMinutes?: number;
  overtimeMinutes?: number;
  noShow: boolean;
  noShowAlertedAt?: Date;
  companyReview?: {
    status: 'CONFIRMED' | 'DISPUTED';
    by: Types.ObjectId;
    at: Date;
    note?: string;
    complaintId?: Types.ObjectId;
  };
  correctionRequest?: {
    status: 'OPEN' | 'RESOLVED';
    by: Types.ObjectId;
    at: Date;
    reason: string;
    checkInAt?: Date;
    checkOutAt?: Date;
  };
  corrections: Array<{ by: Types.ObjectId; at: Date; reason: string; before: object; after: object }>;
  /** Set by payroll (Phase 7) so attendance is never paid twice. */
  payrollRunId?: Types.ObjectId;
  /** Set by attendance billing (Phase 7) so a day is never billed twice. */
  billedInvoiceId?: Types.ObjectId;
  version: number;
  createdAt: Date;
}

const eventSchema = new Schema<AttendanceEvent>(
  {
    at: { type: Date, required: true },
    location: {
      type: new Schema({ type: { type: String, enum: ['Point'] }, coordinates: [Number] }, { _id: false }),
    },
    accuracyM: Number,
    distanceM: Number,
    outsideGeofence: { type: Boolean, default: false },
    method: { type: String, required: true },
    selfieDocId: Schema.Types.ObjectId,
    by: { type: Schema.Types.ObjectId, required: true },
    proxy: { type: Boolean, default: false },
  },
  { _id: false },
);

export const attendanceSchema = new Schema<AttendanceDoc>(
  {
    assignmentId: { type: Schema.Types.ObjectId, required: true },
    jobId: { type: Schema.Types.ObjectId, required: true },
    siteId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    personId: { type: Schema.Types.ObjectId, required: true },
    professionalId: Schema.Types.ObjectId,
    vendorId: Schema.Types.ObjectId,
    workerId: Schema.Types.ObjectId,
    date: { type: String, required: true },
    checkIn: { type: eventSchema },
    checkOut: { type: eventSchema },
    late: { type: Boolean, default: false },
    workedMinutes: Number,
    overtimeMinutes: Number,
    noShow: { type: Boolean, default: false },
    noShowAlertedAt: Date,
    companyReview: {
      type: new Schema(
        {
          status: String,
          by: Schema.Types.ObjectId,
          at: Date,
          note: String,
          complaintId: Schema.Types.ObjectId,
        },
        { _id: false },
      ),
    },
    correctionRequest: {
      type: new Schema(
        {
          status: String,
          by: Schema.Types.ObjectId,
          at: Date,
          reason: String,
          checkInAt: Date,
          checkOutAt: Date,
        },
        { _id: false },
      ),
    },
    corrections: {
      type: [
        new Schema(
          {
            by: Schema.Types.ObjectId,
            at: Date,
            reason: String,
            before: Schema.Types.Mixed,
            after: Schema.Types.Mixed,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    payrollRunId: Schema.Types.ObjectId,
    billedInvoiceId: Schema.Types.ObjectId,
    version: { type: Number, default: 0 },
  },
  { collection: 'attendance_records', timestamps: true, versionKey: false },
);
attendanceSchema.index({ assignmentId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ jobId: 1, date: 1 });
attendanceSchema.index({ companyId: 1, siteId: 1, date: 1 });
attendanceSchema.index({ personId: 1, date: -1 });
attendanceSchema.index({ vendorId: 1, date: -1 }, { sparse: true });
attendanceSchema.index({ 'correctionRequest.status': 1 }, { sparse: true });
attendanceSchema.index({ payrollRunId: 1 }, { sparse: true });
attendanceSchema.index({ billedInvoiceId: 1 }, { sparse: true });

/* ================================================================ complaints */

export interface ComplaintDoc {
  _id: Types.ObjectId;
  complaintNo: string;
  raisedBy: { userId: Types.ObjectId; userType: string; name: string };
  ref: { type: ComplaintRefType; id: Types.ObjectId; label?: string };
  /** For tenant scoping: the job's company, and the provider side when known. */
  companyId?: Types.ObjectId;
  jobId?: Types.ObjectId;
  againstParty?: {
    type: 'PROFESSIONAL' | 'VENDOR' | 'VENDOR_WORKER' | 'COMPANY' | 'PLATFORM';
    id?: Types.ObjectId;
    name?: string;
  };
  category: ComplaintCategory;
  severity: ComplaintSeverity;
  subject: string;
  description: string;
  attachmentDocIds: Types.ObjectId[];
  status: ComplaintStatus;
  assignedTo?: Types.ObjectId;
  slaDueAt: Date;
  escalationLevel: number;
  lastEscalatedAt?: Date;
  comments: Array<{
    by: Types.ObjectId;
    byName: string;
    side: 'RAISER' | 'ADMIN';
    at: Date;
    text: string;
    internal: boolean;
  }>;
  resolution?: { outcome: ComplaintOutcome; note: string; by: Types.ObjectId; at: Date };
  version: number;
  createdAt: Date;
}

export const complaintSchema = new Schema<ComplaintDoc>(
  {
    complaintNo: { type: String, required: true },
    raisedBy: {
      type: new Schema({ userId: Schema.Types.ObjectId, userType: String, name: String }, { _id: false }),
      required: true,
    },
    ref: {
      type: new Schema({ type: String, id: Schema.Types.ObjectId, label: String }, { _id: false }),
      required: true,
    },
    companyId: Schema.Types.ObjectId,
    jobId: Schema.Types.ObjectId,
    againstParty: {
      type: new Schema({ type: String, id: Schema.Types.ObjectId, name: String }, { _id: false }),
    },
    category: { type: String, required: true },
    severity: { type: String, enum: COMPLAINT_SEVERITIES, required: true },
    subject: { type: String, required: true },
    description: { type: String, required: true },
    attachmentDocIds: { type: [Schema.Types.ObjectId], default: [] },
    status: { type: String, enum: COMPLAINT_STATUSES, required: true },
    assignedTo: Schema.Types.ObjectId,
    slaDueAt: { type: Date, required: true },
    escalationLevel: { type: Number, default: 0 },
    lastEscalatedAt: Date,
    comments: {
      type: [
        new Schema(
          {
            by: Schema.Types.ObjectId,
            byName: String,
            side: String,
            at: Date,
            text: String,
            internal: Boolean,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    resolution: {
      type: new Schema(
        { outcome: String, note: String, by: Schema.Types.ObjectId, at: Date },
        { _id: false },
      ),
    },
    version: { type: Number, default: 0 },
  },
  { collection: 'complaints', timestamps: true, versionKey: false },
);
complaintSchema.index({ complaintNo: 1 }, { unique: true });
complaintSchema.index({ status: 1, slaDueAt: 1 });
complaintSchema.index({ 'ref.type': 1, 'ref.id': 1 });
complaintSchema.index({ 'raisedBy.userId': 1, createdAt: -1 });
complaintSchema.index({ companyId: 1, createdAt: -1 }, { sparse: true });
complaintSchema.index({ 'againstParty.type': 1, 'againstParty.id': 1 });

/* ================================================================ ratings */

export interface RatingDoc {
  _id: Types.ObjectId;
  assignmentId: Types.ObjectId;
  companyId: Types.ObjectId;
  ratedBy: Types.ObjectId;
  targetKind: 'PROFESSIONAL' | 'VENDOR_WORKER';
  professionalId?: Types.ObjectId;
  vendorId?: Types.ObjectId;
  workerId?: Types.ObjectId;
  stars: number;
  comment?: string;
  createdAt: Date;
}

export const ratingSchema = new Schema<RatingDoc>(
  {
    assignmentId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    ratedBy: { type: Schema.Types.ObjectId, required: true },
    targetKind: { type: String, required: true },
    professionalId: Schema.Types.ObjectId,
    vendorId: Schema.Types.ObjectId,
    workerId: Schema.Types.ObjectId,
    stars: { type: Number, required: true, min: 1, max: 5 },
    comment: String,
  },
  { collection: 'ratings', timestamps: true, versionKey: false },
);
ratingSchema.index({ assignmentId: 1 }, { unique: true });
ratingSchema.index({ professionalId: 1 }, { sparse: true });
ratingSchema.index({ workerId: 1 }, { sparse: true });
ratingSchema.index({ vendorId: 1 }, { sparse: true });

/* ================================================================ performance_snapshots */

export interface PerformanceDoc {
  _id: Types.ObjectId;
  subjectKind: PerformanceSubject;
  subjectId: Types.ObjectId;
  computedAt: Date;
  weightsVersion: number;
  inputs: PerformanceInputs;
  score: number;
}

export const performanceSchema = new Schema<PerformanceDoc>(
  {
    subjectKind: { type: String, required: true },
    subjectId: { type: Schema.Types.ObjectId, required: true },
    computedAt: { type: Date, required: true },
    weightsVersion: { type: Number, default: 0 },
    inputs: { type: Schema.Types.Mixed, required: true },
    score: { type: Number, required: true },
  },
  { collection: 'performance_snapshots', versionKey: false },
);
performanceSchema.index({ subjectKind: 1, subjectId: 1, computedAt: -1 });
// Keep a year of snapshots.
performanceSchema.index({ computedAt: 1 }, { expireAfterSeconds: 366 * 24 * 3600 });

/* ================================================================ leave_requests */

export interface LeaveDoc {
  _id: Types.ObjectId;
  personId: Types.ObjectId;
  personName: string;
  professionalId?: Types.ObjectId;
  vendorId?: Types.ObjectId;
  workerId?: Types.ObjectId;
  from: string;
  to: string;
  type: LeaveType;
  reason: string;
  status: LeaveStatus;
  requestedBy: Types.ObjectId;
  decidedBy?: Types.ObjectId;
  decidedAt?: Date;
  note?: string;
  version: number;
  createdAt: Date;
}

export const leaveSchema = new Schema<LeaveDoc>(
  {
    personId: { type: Schema.Types.ObjectId, required: true },
    personName: { type: String, required: true },
    professionalId: Schema.Types.ObjectId,
    vendorId: Schema.Types.ObjectId,
    workerId: Schema.Types.ObjectId,
    from: { type: String, required: true },
    to: { type: String, required: true },
    type: { type: String, required: true },
    reason: { type: String, required: true },
    status: { type: String, enum: LEAVE_STATUSES, required: true },
    requestedBy: { type: Schema.Types.ObjectId, required: true },
    decidedBy: Schema.Types.ObjectId,
    decidedAt: Date,
    note: String,
    version: { type: Number, default: 0 },
  },
  { collection: 'leave_requests', timestamps: true, versionKey: false },
);
leaveSchema.index({ personId: 1, from: 1 });
leaveSchema.index({ status: 1, createdAt: 1 });
leaveSchema.index({ personId: 1, status: 1, from: 1, to: 1 });
leaveSchema.index({ vendorId: 1, createdAt: -1 }, { sparse: true });
