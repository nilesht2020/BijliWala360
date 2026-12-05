import { z } from 'zod';
import { localDateSchema, objectIdSchema, paginationQuerySchema, type Shift } from './common';
import {
  COMPLAINT_SEVERITIES,
  COMPLAINT_STATUSES,
  type ComplaintSeverity,
  type ComplaintStatus,
} from './enums';

/* ================================================================ attendance (FR-ATT-01..07, FR-EMP-04) */

const latSchema = z.number().min(-90).max(90);
const lngSchema = z.number().min(-180).max(180);

export const checkInSchema = z
  .object({
    lat: latSchema.optional(),
    lng: lngSchema.optional(),
    accuracyM: z.number().min(0).max(100_000).optional(),
    selfieDocId: objectIdSchema.optional(),
    /** Rotating site code shown as a QR on the site (alternative to GPS, FR-PRJ-04 v2). */
    siteCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter the 6-digit site code')
      .optional(),
  })
  .strict()
  .refine((v) => (v.lat !== undefined && v.lng !== undefined) || !!v.siteCode, {
    message: 'Share your location or enter the site code',
    path: ['lat'],
  });
export type CheckInInput = z.input<typeof checkInSchema>;

export const checkOutSchema = z
  .object({
    lat: latSchema.optional(),
    lng: lngSchema.optional(),
    accuracyM: z.number().min(0).max(100_000).optional(),
    siteCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/)
      .optional(),
  })
  .strict();
export type CheckOutInput = z.input<typeof checkOutSchema>;

const isoInstant = z.string().datetime({ offset: true });

export const proxyAttendanceSchema = z
  .object({
    assignmentId: objectIdSchema,
    date: localDateSchema,
    checkInAt: isoInstant,
    checkOutAt: isoInstant.optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((v) => !v.checkOutAt || v.checkOutAt > v.checkInAt, {
    path: ['checkOutAt'],
    message: 'Check-out must be after check-in',
  });
export type ProxyAttendanceInput = z.infer<typeof proxyAttendanceSchema>;

export const attendanceReviewSchema = z
  .object({ status: z.enum(['CONFIRMED', 'DISPUTED']), note: z.string().trim().max(1000).optional() })
  .strict()
  .refine((v) => v.status !== 'DISPUTED' || (v.note?.length ?? 0) >= 5, {
    path: ['note'],
    message: 'Say what is wrong (at least 5 characters)',
  });
export type AttendanceReviewInput = z.infer<typeof attendanceReviewSchema>;

export const attendanceBulkConfirmSchema = z
  .object({ ids: z.array(objectIdSchema).min(1).max(500) })
  .strict();

export const attendanceCorrectionSchema = z
  .object({
    checkInAt: isoInstant.nullable().optional(),
    checkOutAt: isoInstant.nullable().optional(),
    reason: z.string().trim().min(5).max(500),
  })
  .strict()
  .refine((v) => v.checkInAt !== undefined || v.checkOutAt !== undefined, {
    message: 'Change the check-in or the check-out time',
    path: ['checkInAt'],
  });
export type AttendanceCorrectionInput = z.infer<typeof attendanceCorrectionSchema>;

export const correctionRequestSchema = z
  .object({
    reason: z.string().trim().min(5).max(500),
    checkInAt: isoInstant.optional(),
    checkOutAt: isoInstant.optional(),
  })
  .strict();
export type CorrectionRequestInput = z.infer<typeof correctionRequestSchema>;

export const attendanceListQuerySchema = paginationQuerySchema
  .extend({
    jobId: objectIdSchema.optional(),
    assignmentId: objectIdSchema.optional(),
    siteId: objectIdSchema.optional(),
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
  })
  .strict();

export const adminAttendanceListQuerySchema = attendanceListQuerySchema
  .extend({
    personId: objectIdSchema.optional(),
    correctionRequested: z.enum(['true', 'false']).optional(),
    noShow: z.enum(['true', 'false']).optional(),
  })
  .strict();

export const attendanceSummaryQuerySchema = z
  .object({ jobId: objectIdSchema, from: localDateSchema, to: localDateSchema })
  .strict()
  .refine((v) => v.to >= v.from, { path: ['to'], message: 'The end must be on or after the start' });

export interface AttendanceEventView {
  at: string;
  lat?: number;
  lng?: number;
  accuracyM?: number;
  distanceM?: number;
  outsideGeofence: boolean;
  method: 'GPS' | 'SITE_CODE' | 'PROXY' | 'ADMIN';
  selfieDocId?: string;
  proxy: boolean;
}

export interface AttendanceView {
  id: string;
  assignmentId: string;
  assignmentNo?: string;
  jobId: string;
  jobNo?: string;
  siteId: string;
  personName?: string;
  positionTitle?: string;
  date: string;
  checkIn?: AttendanceEventView;
  checkOut?: AttendanceEventView;
  late: boolean;
  workedMinutes?: number;
  overtimeMinutes?: number;
  noShow: boolean;
  companyReview?: { status: 'CONFIRMED' | 'DISPUTED'; at: string; note?: string; complaintId?: string };
  correctionRequest?: {
    status: 'OPEN' | 'RESOLVED';
    reason: string;
    at: string;
    checkInAt?: string;
    checkOutAt?: string;
  };
  /** Admin view only. */
  corrections?: Array<{ at: string; reason: string; before: object; after: object }>;
  version: number;
}

export interface AttendanceSummaryRow {
  assignmentId: string;
  assignmentNo: string;
  personName: string;
  positionTitle?: string;
  scheduledDays: number;
  presentDays: number;
  confirmedDays: number;
  disputedDays: number;
  noShowDays: number;
  lateDays: number;
  workedMinutes: number;
  overtimeMinutes: number;
}

export interface AttendanceSummary {
  jobId: string;
  from: string;
  to: string;
  rows: AttendanceSummaryRow[];
  totals: Omit<AttendanceSummaryRow, 'assignmentId' | 'assignmentNo' | 'personName' | 'positionTitle'>;
}

/** A rotating site code for QR attendance (shown to site supervisors). */
export interface SiteCodeView {
  siteId: string;
  code: string;
  /** Deep link encoded in the QR: opens check-in with the code filled in. */
  url: string;
  validUntil: string;
  rotateSeconds: number;
}

/* ================================================================ daily operations (FR-PRJ-04) */

export const DAILY_STATES = [
  'PRESENT',
  'LATE',
  'CHECKED_OUT',
  'ABSENT',
  'NOT_YET_DUE',
  'ON_LEAVE',
  'NOT_SCHEDULED',
] as const;
export type DailyState = (typeof DAILY_STATES)[number];

export const dailyOpsQuerySchema = z
  .object({ jobId: objectIdSchema.optional(), date: localDateSchema.optional() })
  .strict();

export interface DailyOpsRow {
  assignmentId: string;
  assignmentNo: string;
  jobId: string;
  jobNo: string;
  personName: string;
  positionTitle?: string;
  shift: Shift;
  state: DailyState;
  attendanceId?: string;
  checkInAt?: string;
  checkOutAt?: string;
  outsideGeofence?: boolean;
  review?: 'CONFIRMED' | 'DISPUTED';
}

export interface DailyOpsView {
  date: string;
  totals: {
    assigned: number;
    present: number;
    late: number;
    absent: number;
    onLeave: number;
    notYetDue: number;
    pendingApproval: number;
    disputed: number;
    replacementRequests: number;
  };
  rows: DailyOpsRow[];
}

/* ================================================================ complaints (FR-CMPL-01..04) */

export const COMPLAINT_REF_TYPES = ['JOB', 'ASSIGNMENT', 'ATTENDANCE'] as const;
export type ComplaintRefType = (typeof COMPLAINT_REF_TYPES)[number];

export const COMPLAINT_CATEGORIES = [
  'ATTENDANCE_DISPUTE',
  'CONDUCT',
  'QUALITY_OF_WORK',
  'SAFETY',
  'PAYMENT',
  'SITE_CONDITIONS',
  'OTHER',
] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const COMPLAINT_OUTCOMES = ['VALID', 'INVALID', 'PARTIAL'] as const;
export type ComplaintOutcome = (typeof COMPLAINT_OUTCOMES)[number];

export const COMPLAINT_TRANSITIONS: Record<ComplaintStatus, readonly ComplaintStatus[]> = {
  OPEN: ['IN_PROGRESS', 'RESOLVED'],
  IN_PROGRESS: ['RESOLVED'],
  RESOLVED: ['CLOSED', 'REOPENED'],
  REOPENED: ['IN_PROGRESS', 'RESOLVED'],
  CLOSED: [],
};

export function canTransitionComplaint(from: ComplaintStatus, to: ComplaintStatus): boolean {
  return COMPLAINT_TRANSITIONS[from].includes(to);
}

/** Complaints whose SLA clock is running. */
export const OPEN_COMPLAINT_STATUSES: readonly ComplaintStatus[] = ['OPEN', 'IN_PROGRESS', 'REOPENED'];

export const complaintCreateSchema = z
  .object({
    ref: z.object({ type: z.enum(COMPLAINT_REF_TYPES), id: objectIdSchema }).strict(),
    category: z.enum(COMPLAINT_CATEGORIES),
    severity: z.enum(COMPLAINT_SEVERITIES).default('MEDIUM'),
    subject: z.string().trim().min(5).max(150),
    description: z.string().trim().min(10).max(5000),
    attachmentDocIds: z.array(objectIdSchema).max(5).default([]),
  })
  .strict();
export type ComplaintCreateInput = z.input<typeof complaintCreateSchema>;

export const complaintCommentSchema = z
  .object({
    text: z.string().trim().min(1).max(3000),
    /** Admin only: hidden from the people who raised it. */
    internal: z.boolean().default(false),
  })
  .strict();

export const complaintAssignSchema = z.object({ userId: objectIdSchema.nullable() }).strict();
export const complaintResolveSchema = z
  .object({ outcome: z.enum(COMPLAINT_OUTCOMES), note: z.string().trim().min(5).max(2000) })
  .strict();
export const complaintReopenSchema = z.object({ reason: z.string().trim().min(5).max(1000) }).strict();

export const complaintListQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(COMPLAINT_STATUSES).optional() })
  .strict();

export const adminComplaintListQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(COMPLAINT_STATUSES).optional(),
    severity: z.enum(COMPLAINT_SEVERITIES).optional(),
    slaBreached: z.enum(['true', 'false']).optional(),
    assignedToMe: z.enum(['true', 'false']).optional(),
  })
  .strict();

export interface ComplaintView {
  id: string;
  complaintNo: string;
  raisedBy: { userId: string; userType: string; name?: string };
  ref: { type: ComplaintRefType; id: string; label?: string };
  jobId?: string;
  jobNo?: string;
  /** Admin view only. */
  againstParty?: { type: string; id?: string; name?: string };
  category: ComplaintCategory;
  severity: ComplaintSeverity;
  subject: string;
  description: string;
  attachmentDocIds: string[];
  status: ComplaintStatus;
  assignedTo?: { userId: string; name?: string };
  slaDueAt: string;
  slaBreached: boolean;
  escalationLevel: number;
  comments: Array<{
    by: string;
    byName?: string;
    side: 'RAISER' | 'ADMIN';
    at: string;
    text: string;
    internal: boolean;
  }>;
  resolution?: { outcome: ComplaintOutcome; note: string; at: string };
  createdAt: string;
  version: number;
}

/* ================================================================ ratings and performance (FR-PERF-01/02) */

export const ratingCreateSchema = z
  .object({ stars: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() })
  .strict();
export type RatingCreateInput = z.infer<typeof ratingCreateSchema>;

export interface RatingView {
  id: string;
  assignmentId: string;
  stars: number;
  comment?: string;
  createdAt: string;
}

export const PERFORMANCE_SUBJECTS = ['PROFESSIONAL', 'VENDOR_WORKER', 'VENDOR'] as const;
export type PerformanceSubject = (typeof PERFORMANCE_SUBJECTS)[number];

export interface PerformanceInputs {
  ratingAvg: number;
  ratingCount: number;
  /** Days attended / days that were due (0..1). */
  attendanceRate: number;
  attendedDays: number;
  dueDays: number;
  noShows: number;
  validComplaints: number;
  cancellations: number;
}

export interface PerformanceView {
  subjectKind: PerformanceSubject;
  subjectId: string;
  score: number;
  inputs: PerformanceInputs;
  computedAt: string;
  history: Array<{ score: number; computedAt: string }>;
}

/* ================================================================ leave (FR-EMP-03, Phase 6 v2) */

export const LEAVE_TYPES = ['CASUAL', 'SICK', 'EMERGENCY', 'OTHER'] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];
export const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const leaveCreateSchema = z
  .object({
    from: localDateSchema,
    to: localDateSchema,
    type: z.enum(LEAVE_TYPES),
    reason: z.string().trim().min(3).max(500),
    /** Vendor admins request leave for one of their workers. */
    workerId: objectIdSchema.optional(),
  })
  .strict()
  .refine((v) => v.to >= v.from, { path: ['to'], message: 'The last day must be on or after the first' });
export type LeaveCreateInput = z.infer<typeof leaveCreateSchema>;

export const leaveDecisionSchema = z.object({ note: z.string().trim().max(500).optional() }).strict();

export const leaveListQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(LEAVE_STATUSES).optional() })
  .strict();

export interface LeaveView {
  id: string;
  personName: string;
  professionalId?: string;
  vendorId?: string;
  workerId?: string;
  from: string;
  to: string;
  type: LeaveType;
  reason: string;
  status: LeaveStatus;
  decidedAt?: string;
  note?: string;
  /** Live assignments that fall inside the leave (admin view, for replacement). */
  conflicts?: Array<{ assignmentId: string; assignmentNo: string; jobNo?: string }>;
  createdAt: string;
}
