import { Schema, Types } from 'mongoose';
import {
  ASSIGNMENT_STATUSES,
  CHANGE_REQUEST_STATUSES,
  COMMITMENT_STATUSES,
  INVITATION_STATUSES,
  PROPOSAL_STATUSES,
  type AssigneeKind,
  type AssignmentStatus,
  type ChangeRequestStatus,
  type CommitmentStatus,
  type InvitationStatus,
  type LineValidation,
  type MatchExclusionReason,
  type ProposalStatus,
  type ProposalType,
  type ProviderKind,
  type ScoreBreakdown,
  type Shift,
  type WorkSchedule,
} from '@bijliwala/contracts';

/* Collections of the allocation core (DATABASE §9). One Nest module owns them all; the rule that
   invitations never create assignments is enforced by which service may write `assignments`
   (only AllocationProposalsService, see allocation-architecture.spec.ts). */

export const COMMITMENT_MODEL = 'Commitment';
export const ASSIGNMENT_MODEL = 'Assignment';
export const CHANGE_REQUEST_MODEL = 'AssignmentChangeRequest';
export const MATCH_RUN_MODEL = 'MatchRun';
export const INVITATION_MODEL = 'Invitation';
export const PROPOSAL_MODEL = 'AllocationProposal';

const shiftSchema = new Schema<Shift>({ startMin: Number, endMin: Number }, { _id: false });
const scheduleSchema = new Schema<WorkSchedule>(
  {
    startDate: String,
    endDate: String,
    weekdays: [Number],
    excludedDates: { type: [String], default: [] },
    shift: shiftSchema,
  },
  { _id: false },
);
const historySchema = new Schema(
  { from: String, to: String, by: Schema.Types.ObjectId, at: Date, reason: String },
  { _id: false },
);

/* ================================================================ commitments */

export interface CommitmentDoc {
  _id: Types.ObjectId;
  personId: Types.ObjectId;
  jobId: Types.ObjectId;
  positionId: Types.ObjectId;
  proposalId: Types.ObjectId;
  assignmentId?: Types.ObjectId;
  status: CommitmentStatus;
  startDate: string;
  endDate: string;
  weekdays: number[];
  excludedDates: string[];
  shift: Shift;
  releasedAt?: Date;
  releaseReason?: string;
  createdAt: Date;
}

export const commitmentSchema = new Schema<CommitmentDoc>(
  {
    personId: { type: Schema.Types.ObjectId, required: true },
    jobId: { type: Schema.Types.ObjectId, required: true },
    positionId: { type: Schema.Types.ObjectId, required: true },
    proposalId: { type: Schema.Types.ObjectId, required: true },
    assignmentId: Schema.Types.ObjectId,
    status: { type: String, enum: COMMITMENT_STATUSES, required: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    weekdays: { type: [Number], required: true },
    excludedDates: { type: [String], default: [] },
    shift: { type: shiftSchema, required: true },
    releasedAt: Date,
    releaseReason: String,
  },
  { collection: 'commitments', timestamps: true, versionKey: false },
);
commitmentSchema.index({ personId: 1, status: 1, startDate: 1, endDate: 1 });
commitmentSchema.index({ proposalId: 1 });
commitmentSchema.index({ assignmentId: 1 }, { sparse: true });

/* ================================================================ assignments */

export interface AssignmentDoc {
  _id: Types.ObjectId;
  assignmentNo: string;
  jobId: Types.ObjectId;
  positionId: Types.ObjectId;
  companyId: Types.ObjectId;
  siteId: Types.ObjectId;
  workOrderId?: Types.ObjectId;
  assigneeKind: AssigneeKind;
  professionalId?: Types.ObjectId;
  vendorId?: Types.ObjectId;
  workerId?: Types.ObjectId;
  personId: Types.ObjectId;
  assigneeUserId?: Types.ObjectId;
  assigneeName: string;
  schedule: WorkSchedule & { timezone: string };
  payRatePaise?: number;
  /** Unit of the pay rate (the position's unit); DAY when missing (assignments before Phase 7). */
  payUnit?: 'HOUR' | 'DAY' | 'MONTH' | 'FIXED';
  billRatePaise: number;
  sourceProposalId: Types.ObjectId;
  commitmentId: Types.ObjectId;
  status: AssignmentStatus;
  replacedById?: Types.ObjectId;
  replacesId?: Types.ObjectId;
  statusHistory: Array<{ from: string; to: string; by?: Types.ObjectId; at: Date; reason?: string }>;
  version: number;
  createdAt: Date;
}

export const assignmentSchema = new Schema<AssignmentDoc>(
  {
    assignmentNo: { type: String, required: true },
    jobId: { type: Schema.Types.ObjectId, required: true },
    positionId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    siteId: { type: Schema.Types.ObjectId, required: true },
    workOrderId: Schema.Types.ObjectId,
    assigneeKind: { type: String, required: true },
    professionalId: Schema.Types.ObjectId,
    vendorId: Schema.Types.ObjectId,
    workerId: Schema.Types.ObjectId,
    personId: { type: Schema.Types.ObjectId, required: true },
    assigneeUserId: Schema.Types.ObjectId,
    assigneeName: { type: String, required: true },
    schedule: {
      type: new Schema(
        {
          startDate: String,
          endDate: String,
          weekdays: [Number],
          excludedDates: { type: [String], default: [] },
          shift: shiftSchema,
          timezone: String,
        },
        { _id: false },
      ),
      required: true,
    },
    payRatePaise: Number,
    payUnit: String,
    billRatePaise: { type: Number, required: true },
    sourceProposalId: { type: Schema.Types.ObjectId, required: true },
    commitmentId: { type: Schema.Types.ObjectId, required: true },
    status: { type: String, enum: ASSIGNMENT_STATUSES, required: true },
    replacedById: Schema.Types.ObjectId,
    replacesId: Schema.Types.ObjectId,
    statusHistory: { type: [historySchema], default: [] },
    version: { type: Number, default: 0 },
  },
  { collection: 'assignments', timestamps: true, versionKey: false },
);
assignmentSchema.index({ assignmentNo: 1 }, { unique: true });
// A person can hold at most one live assignment per job (FR-ALC-04 (e), ARCHITECTURE §6.3 step 6).
assignmentSchema.index(
  { jobId: 1, personId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['CONFIRMED', 'ACTIVE'] } },
    name: 'one_live_assignment_per_person_per_job',
  },
);
assignmentSchema.index({ personId: 1, status: 1, 'schedule.startDate': 1 });
assignmentSchema.index({ vendorId: 1, status: 1 });
assignmentSchema.index({ workerId: 1, status: 1 }, { sparse: true });
assignmentSchema.index({ professionalId: 1, status: 1 });
assignmentSchema.index({ companyId: 1, siteId: 1, status: 1 });
assignmentSchema.index({ jobId: 1, status: 1 });

/* ================================================================ assignment change requests */

export interface ChangeRequestDoc {
  _id: Types.ObjectId;
  assignmentId: Types.ObjectId;
  type: 'CANCELLATION';
  requestedBy: Types.ObjectId;
  reason: string;
  status: ChangeRequestStatus;
  decidedBy?: Types.ObjectId;
  decidedAt?: Date;
  note?: string;
  createdAt: Date;
}

export const changeRequestSchema = new Schema<ChangeRequestDoc>(
  {
    assignmentId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: ['CANCELLATION'], required: true },
    requestedBy: { type: Schema.Types.ObjectId, required: true },
    reason: { type: String, required: true },
    status: { type: String, enum: CHANGE_REQUEST_STATUSES, required: true, default: 'OPEN' },
    decidedBy: Schema.Types.ObjectId,
    decidedAt: Date,
    note: String,
  },
  { collection: 'assignment_change_requests', timestamps: true, versionKey: false },
);
changeRequestSchema.index({ assignmentId: 1 });
changeRequestSchema.index({ status: 1, createdAt: 1 });
// One open request per assignment.
changeRequestSchema.index(
  { assignmentId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'OPEN' }, name: 'one_open_request' },
);

/* ================================================================ match runs */

export interface MatchCandidateDoc {
  kind: ProviderKind;
  providerId: Types.ObjectId;
  name: string;
  personId?: Types.ObjectId;
  eligibleWorkerCount?: number;
  topWorkers?: Array<{ workerId: Types.ObjectId; name: string; score: number }>;
  distanceKm: number;
  score: number;
  breakdown: ScoreBreakdown;
  rank: number;
  experienceYears?: number;
  ratingAvg?: number;
  overridden?: { rules: MatchExclusionReason[]; justification: string; by: Types.ObjectId; at: Date };
}

export interface MatchExclusionDoc {
  kind: ProviderKind;
  providerId: Types.ObjectId;
  name: string;
  reasons: MatchExclusionReason[];
  distanceKm?: number;
  /** Kept for providers whose reasons may be overridden, so an override can rank them. */
  candidate?: Omit<MatchCandidateDoc, 'rank'>;
}

export interface MatchRunDoc {
  _id: Types.ObjectId;
  jobId: Types.ObjectId;
  positionId: Types.ObjectId;
  runBy: Types.ObjectId;
  runAt: Date;
  inputs: {
    skillId: Types.ObjectId;
    siteLocation: { lat: number; lng: number };
    schedule: WorkSchedule;
    minExperienceYears: number;
    requiredCertDocTypeCodes: string[];
    maxRadiusKm: number;
  };
  weights: { version: number; values: Record<string, number> };
  candidates: MatchCandidateDoc[];
  excluded: MatchExclusionDoc[];
  excludedCount: number;
  overrides: Array<{
    kind: ProviderKind;
    providerId: Types.ObjectId;
    rules: MatchExclusionReason[];
    justification: string;
    by: Types.ObjectId;
    at: Date;
  }>;
  durationMs: number;
  version: number;
}

export const matchRunSchema = new Schema<MatchRunDoc>(
  {
    jobId: { type: Schema.Types.ObjectId, required: true },
    positionId: { type: Schema.Types.ObjectId, required: true },
    runBy: { type: Schema.Types.ObjectId, required: true },
    runAt: { type: Date, required: true },
    inputs: { type: Schema.Types.Mixed, required: true },
    weights: { type: Schema.Types.Mixed, required: true },
    candidates: { type: Schema.Types.Mixed, default: () => [] },
    excluded: { type: Schema.Types.Mixed, default: () => [] },
    excludedCount: { type: Number, default: 0 },
    overrides: { type: Schema.Types.Mixed, default: () => [] },
    durationMs: { type: Number, default: 0 },
    version: { type: Number, default: 0 },
  },
  { collection: 'match_runs', timestamps: false, versionKey: false },
);
matchRunSchema.index({ jobId: 1, positionId: 1, runAt: -1 });

/* ================================================================ invitations */

export type InvitationRecipient =
  | {
      kind: 'PROFESSIONAL';
      professionalId: Types.ObjectId;
      personId: Types.ObjectId;
      userId: Types.ObjectId;
      name: string;
    }
  | { kind: 'VENDOR'; vendorId: Types.ObjectId; userIds: Types.ObjectId[]; name: string };

export interface InvitationResponseDoc {
  responseVersion: number;
  decision: 'INTERESTED' | 'DECLINED';
  by: Types.ObjectId;
  at: Date;
  fullPeriod: boolean;
  availableDates?: string[];
  offeredHeadcount?: number;
  proposedWorkerIds?: Types.ObjectId[];
  declineReason?: string;
  availabilitySnapshot: {
    checkedAt: Date;
    calendarOk: boolean;
    conflicts: Array<{ personId: string; workerId?: string; with: string }>;
  };
  idempotencyKey?: string;
}

export interface InvitationDoc {
  _id: Types.ObjectId;
  jobId: Types.ObjectId;
  positionId: Types.ObjectId;
  matchRunId: Types.ObjectId;
  recipient: InvitationRecipient;
  offer: {
    payRatePaise?: number;
    payUnit?: string;
    shift: Shift;
    startDate: string;
    endDate: string;
    weekdays: number[];
    excludedDates: string[];
    areaLabel: string;
    allowPartialAvailability: boolean;
  };
  deadlineAt: Date;
  status: InvitationStatus;
  viewedAt?: Date;
  sentBy: Types.ObjectId;
  withdrawnBy?: Types.ObjectId;
  withdrawReason?: string;
  responses: InvitationResponseDoc[];
  currentResponseVersion: number;
  vendorCapacity?: { offeredHeadcount: number; reservedCount: number; confirmedCount: number };
  lockedByProposal: boolean;
  version: number;
  createdAt: Date;
}

const ACTIVE_INVITATION_FILTER = { status: { $in: ['SENT', 'VIEWED', 'RESPONDED_INTERESTED'] } };

export const invitationSchema = new Schema<InvitationDoc>(
  {
    jobId: { type: Schema.Types.ObjectId, required: true },
    positionId: { type: Schema.Types.ObjectId, required: true },
    matchRunId: { type: Schema.Types.ObjectId, required: true },
    recipient: { type: Schema.Types.Mixed, required: true },
    offer: { type: Schema.Types.Mixed, required: true },
    deadlineAt: { type: Date, required: true },
    status: { type: String, enum: INVITATION_STATUSES, required: true },
    viewedAt: Date,
    sentBy: { type: Schema.Types.ObjectId, required: true },
    withdrawnBy: Schema.Types.ObjectId,
    withdrawReason: String,
    responses: { type: Schema.Types.Mixed, default: () => [] },
    currentResponseVersion: { type: Number, default: 0 },
    vendorCapacity: {
      type: new Schema(
        { offeredHeadcount: Number, reservedCount: Number, confirmedCount: Number },
        { _id: false },
      ),
    },
    lockedByProposal: { type: Boolean, default: false },
    version: { type: Number, default: 0 },
  },
  { collection: 'invitations', timestamps: true, versionKey: false },
);
// One active invitation per provider per position (FR-INV-01).
invitationSchema.index(
  { positionId: 1, 'recipient.professionalId': 1 },
  {
    unique: true,
    partialFilterExpression: { ...ACTIVE_INVITATION_FILTER, 'recipient.kind': 'PROFESSIONAL' },
    name: 'one_active_invitation_per_professional',
  },
);
invitationSchema.index(
  { positionId: 1, 'recipient.vendorId': 1 },
  {
    unique: true,
    partialFilterExpression: { ...ACTIVE_INVITATION_FILTER, 'recipient.kind': 'VENDOR' },
    name: 'one_active_invitation_per_vendor',
  },
);
invitationSchema.index({ jobId: 1, positionId: 1, status: 1 });
invitationSchema.index({ 'recipient.userId': 1, status: 1, deadlineAt: -1 });
invitationSchema.index({ 'recipient.vendorId': 1, status: 1, deadlineAt: -1 });
invitationSchema.index({ status: 1, deadlineAt: 1 });

/* ================================================================ allocation proposals */

export interface ProposalLineDoc {
  lineId: string;
  positionId: Types.ObjectId;
  invitationId: Types.ObjectId;
  responseVersion: number;
  assigneeKind: AssigneeKind;
  professionalId?: Types.ObjectId;
  vendorId?: Types.ObjectId;
  workerId?: Types.ObjectId;
  personId: Types.ObjectId;
  name: string;
  schedule: WorkSchedule;
  payRatePaise?: number;
  commitmentId?: Types.ObjectId;
  validation: LineValidation;
}

export interface ProposalDoc {
  _id: Types.ObjectId;
  proposalNo: string;
  jobId: Types.ObjectId;
  type: ProposalType;
  replacesAssignmentId?: Types.ObjectId;
  lines: ProposalLineDoc[];
  status: ProposalStatus;
  note?: string;
  createdBy: Types.ObjectId;
  submittedAt?: Date;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  rejectedBy?: Types.ObjectId;
  rejectedAt?: Date;
  rejectionReason?: string;
  cancelledBy?: Types.ObjectId;
  cancelledAt?: Date;
  clonedFromId?: Types.ObjectId;
  assignmentIds: Types.ObjectId[];
  version: number;
  createdAt: Date;
}

export const proposalSchema = new Schema<ProposalDoc>(
  {
    proposalNo: { type: String, required: true },
    jobId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: ['STANDARD', 'REPLACEMENT'], required: true },
    replacesAssignmentId: Schema.Types.ObjectId,
    lines: {
      type: [
        new Schema(
          {
            lineId: String,
            positionId: Schema.Types.ObjectId,
            invitationId: Schema.Types.ObjectId,
            responseVersion: Number,
            assigneeKind: String,
            professionalId: Schema.Types.ObjectId,
            vendorId: Schema.Types.ObjectId,
            workerId: Schema.Types.ObjectId,
            personId: Schema.Types.ObjectId,
            name: String,
            schedule: scheduleSchema,
            payRatePaise: Number,
            commitmentId: Schema.Types.ObjectId,
            validation: { type: Schema.Types.Mixed, default: () => ({ blocking: [], warnings: [] }) },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    status: { type: String, enum: PROPOSAL_STATUSES, required: true },
    note: String,
    createdBy: { type: Schema.Types.ObjectId, required: true },
    submittedAt: Date,
    approvedBy: Schema.Types.ObjectId,
    approvedAt: Date,
    rejectedBy: Schema.Types.ObjectId,
    rejectedAt: Date,
    rejectionReason: String,
    cancelledBy: Schema.Types.ObjectId,
    cancelledAt: Date,
    clonedFromId: Schema.Types.ObjectId,
    assignmentIds: { type: [Schema.Types.ObjectId], default: [] },
    version: { type: Number, default: 0 },
  },
  { collection: 'allocation_proposals', timestamps: true, versionKey: false },
);
proposalSchema.index({ proposalNo: 1 }, { unique: true });
proposalSchema.index({ jobId: 1, status: 1 });
proposalSchema.index({ status: 1, submittedAt: 1 });
proposalSchema.index({ 'lines.personId': 1, status: 1 });
// One open replacement per assignment.
proposalSchema.index(
  { replacesAssignmentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      replacesAssignmentId: { $type: 'objectId' },
      status: { $in: ['DRAFT', 'PENDING_APPROVAL'] },
    },
    name: 'one_open_replacement',
  },
);

export const oid = (v: string | Types.ObjectId): Types.ObjectId =>
  typeof v === 'string' ? new Types.ObjectId(v) : v;
