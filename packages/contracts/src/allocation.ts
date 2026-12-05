import { z } from 'zod';
import { localDateSchema, objectIdSchema, paginationQuerySchema, type Shift } from './common';
import {
  ASSIGNMENT_STATUSES,
  INVITATION_STATUSES,
  PROPOSAL_STATUSES,
  type AssignmentStatus,
  type InvitationStatus,
  type ProposalStatus,
} from './enums';

/* ================================================================ shared */

export const PROVIDER_KINDS = ['PROFESSIONAL', 'VENDOR'] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];

export const ASSIGNEE_KINDS = ['PROFESSIONAL', 'VENDOR_WORKER'] as const;
export type AssigneeKind = (typeof ASSIGNEE_KINDS)[number];

/** A concrete working pattern: dates, weekdays, excluded dates and the daily shift. */
export interface WorkSchedule {
  startDate: string;
  endDate: string;
  weekdays: number[];
  excludedDates: string[];
  shift: Shift;
}

/* ================================================================ matching (FR-MAT-01..06) */

/**
 * Reasons a provider is left out of a match run. Only the rules listed in the business setting
 * `matching.overridableRules` may be overridden; availability, commitment and block reasons never.
 */
export const MATCH_EXCLUSION_REASONS = [
  'DISTANCE',
  'EXPERIENCE',
  'DOCUMENTS',
  'CALENDAR',
  'NOT_AVAILABLE',
  'ON_LEAVE',
  'COMMITMENT',
  'BLOCKED',
  'NO_ELIGIBLE_WORKERS',
] as const;
export type MatchExclusionReason = (typeof MATCH_EXCLUSION_REASONS)[number];

/** Never overridable, whatever the configuration says (FR-MAT-05). */
export const NEVER_OVERRIDABLE: readonly MatchExclusionReason[] = [
  'CALENDAR',
  'NOT_AVAILABLE',
  'ON_LEAVE',
  'COMMITMENT',
  'BLOCKED',
  'NO_ELIGIBLE_WORKERS',
  'DOCUMENTS',
];

export const SCORE_FACTORS = [
  'skill',
  'distance',
  'experience',
  'rating',
  'reliability',
  'companyHistory',
  'workload',
] as const;
export type ScoreFactor = (typeof SCORE_FACTORS)[number];
export type ScoreBreakdown = Record<ScoreFactor, number>;

export const matchOverrideSchema = z
  .object({
    kind: z.enum(PROVIDER_KINDS),
    providerId: objectIdSchema,
    justification: z.string().trim().min(10, 'Explain why in at least 10 characters').max(1000),
  })
  .strict();
export type MatchOverrideInput = z.infer<typeof matchOverrideSchema>;

export interface MatchCandidateView {
  kind: ProviderKind;
  providerId: string;
  name: string;
  personId?: string;
  distanceKm: number;
  score: number;
  breakdown: ScoreBreakdown;
  rank: number;
  experienceYears?: number;
  ratingAvg?: number;
  /** Vendors: eligible, uncommitted workers for this position (FR-MAT-06). */
  eligibleWorkerCount?: number;
  topWorkers?: Array<{ workerId: string; name: string; score: number }>;
  /** Added through an override (FR-MAT-05). */
  overridden?: { rule: MatchExclusionReason[]; justification: string; by: string; at: string };
  /** Present when an invitation to this provider for this position is active. */
  invitation?: { id: string; status: InvitationStatus };
}

export interface MatchExclusionView {
  kind: ProviderKind;
  providerId: string;
  name: string;
  reasons: MatchExclusionReason[];
  distanceKm?: number;
  /** True when every reason may be overridden under the current configuration. */
  overridable: boolean;
}

export interface MatchRunView {
  id: string;
  jobId: string;
  positionId: string;
  runBy: string;
  runAt: string;
  inputs: {
    skillId: string;
    siteLocation: { lat: number; lng: number };
    schedule: WorkSchedule;
    minExperienceYears: number;
    requiredCertDocTypeCodes: string[];
    maxRadiusKm: number;
  };
  weights: { version: number; values: Record<string, number> };
  candidates: MatchCandidateView[];
  excluded: MatchExclusionView[];
  excludedCount: number;
  overrides: Array<{
    kind: ProviderKind;
    providerId: string;
    rules: MatchExclusionReason[];
    justification: string;
    by: string;
    at: string;
  }>;
  durationMs: number;
}

export interface MatchRunSummary {
  id: string;
  positionId: string;
  runAt: string;
  candidateCount: number;
  excludedCount: number;
}

/* ================================================================ invitations (FR-INV-01..10) */

export const invitationSendSchema = z
  .object({
    candidates: z
      .array(z.object({ kind: z.enum(PROVIDER_KINDS), providerId: objectIdSchema }).strict())
      .min(1, 'Choose at least one candidate')
      .max(200),
    deadlineHours: z.number().int().min(1).max(168).optional(),
  })
  .strict();
export type InvitationSendInput = z.infer<typeof invitationSendSchema>;

export const invitationWithdrawSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const invitationResponseSchema = z
  .object({
    decision: z.enum(['INTERESTED', 'DECLINED']),
    /** Professionals: available for the whole period. False requires `availableDates`. */
    fullPeriod: z.boolean().default(true),
    availableDates: z.array(localDateSchema).max(366).optional(),
    declineReason: z.string().trim().max(500).optional(),
    /** Vendors: how many workers they can supply (FR-INV-06). */
    offeredHeadcount: z.number().int().min(1).max(1000).optional(),
    proposedWorkerIds: z.array(objectIdSchema).max(1000).optional(),
  })
  .strict()
  .refine((r) => r.decision === 'DECLINED' || r.fullPeriod || (r.availableDates?.length ?? 0) > 0, {
    path: ['availableDates'],
    message: 'Choose the dates you are available',
  });
export type InvitationResponseInput = z.input<typeof invitationResponseSchema>;

export const invitationListQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(INVITATION_STATUSES).optional() })
  .strict();

export const adminInvitationListQuerySchema = paginationQuerySchema
  .extend({ positionId: objectIdSchema.optional(), status: z.enum(INVITATION_STATUSES).optional() })
  .strict();

export interface AvailabilitySnapshot {
  checkedAt: string;
  calendarOk: boolean;
  conflicts: Array<{ personId: string; workerId?: string; with: string }>;
}

export interface InvitationResponseView {
  responseVersion: number;
  decision: 'INTERESTED' | 'DECLINED';
  at: string;
  fullPeriod: boolean;
  availableDates?: string[];
  declineReason?: string;
  offeredHeadcount?: number;
  proposedWorkerIds?: string[];
  availabilitySnapshot: AvailabilitySnapshot;
}

/** Provider-facing view: no company commercial rates and no exact site address (FR-INV-02). */
export interface InvitationView {
  id: string;
  jobId: string;
  jobNo?: string;
  positionId: string;
  positionTitle: string;
  skillName?: string;
  categoryName?: string;
  recipient: { kind: ProviderKind; providerId: string; name?: string };
  offer: {
    payRatePaise?: number;
    payUnit?: string;
    shift: Shift;
    startDate: string;
    endDate: string;
    weekdays: number[];
    areaLabel: string;
    allowPartialAvailability: boolean;
    description?: string;
  };
  deadlineAt: string;
  status: InvitationStatus;
  viewedAt?: string;
  latestResponse?: InvitationResponseView;
  vendorCapacity?: { offeredHeadcount: number; reservedCount: number; confirmedCount: number };
  lockedByProposal: boolean;
  createdAt: string;
  /** Admin view only. */
  responses?: InvitationResponseView[];
  withdrawReason?: string;
  version: number;
}

export interface InvitationSendResult {
  created: Array<{ id: string; providerId: string; kind: ProviderKind }>;
  skipped: Array<{ providerId: string; kind: ProviderKind; reason: string }>;
}

export interface EligibleWorkerView {
  workerId: string;
  name: string;
  experienceYears: number;
  proficiency?: string;
  available: boolean;
  /** Why the worker cannot be offered (commitment or calendar). */
  reason?: string;
}

/* ================================================================ allocation proposals (FR-ALC-01..09) */

export const PROPOSAL_TYPES = ['STANDARD', 'REPLACEMENT'] as const;
export type ProposalType = (typeof PROPOSAL_TYPES)[number];

export const proposalLineInputSchema = z
  .object({
    positionId: objectIdSchema,
    invitationId: objectIdSchema,
    /** Required for vendor invitations: the named worker. */
    workerId: objectIdSchema.optional(),
  })
  .strict();
export type ProposalLineInput = z.infer<typeof proposalLineInputSchema>;

export const proposalCreateSchema = z
  .object({
    type: z.literal('STANDARD').default('STANDARD'),
    lines: z.array(proposalLineInputSchema).min(1, 'Add at least one person').max(200),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type ProposalCreateInput = z.input<typeof proposalCreateSchema>;

export const proposalUpdateSchema = z
  .object({
    lines: z.array(proposalLineInputSchema).min(1).max(200),
    note: z.string().trim().max(1000),
  })
  .partial()
  .strict();

export const replacementProposalSchema = z
  .object({
    invitationId: objectIdSchema,
    workerId: objectIdSchema.optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

export const warningAckSchema = z
  .object({ lineId: z.string().min(1).max(20), codes: z.array(z.string().min(1).max(40)).min(1).max(20) })
  .strict();

export const proposalRejectSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const proposalListQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(PROPOSAL_STATUSES).optional(), jobId: objectIdSchema.optional() })
  .strict();

/** Blocking codes map to FR-ALC-04 (a)–(f); warnings can be acknowledged (FR-ALC-05). */
export const BLOCKING_CODES = [
  'PROVIDER_NOT_ELIGIBLE',
  'WORKER_NOT_ELIGIBLE',
  'COMMITMENT_CONFLICT',
  'VENDOR_HEADCOUNT_EXCEEDED',
  'ALLOCATION_CAPACITY_EXCEEDED',
  'DUPLICATE_PERSON_IN_JOB',
  'RESPONSE_NOT_INTERESTED',
] as const;
export type BlockingCode = (typeof BLOCKING_CODES)[number];

export const WARNING_CODES = ['LOW_RATING', 'PARTIAL_AVAILABILITY', 'MATCH_OVERRIDE'] as const;
export type WarningCode = (typeof WARNING_CODES)[number];

export interface LineValidation {
  blocking: Array<{ code: BlockingCode; message: string }>;
  warnings: Array<{ code: WarningCode; message: string; acknowledged: boolean }>;
}

export interface ProposalLineView {
  lineId: string;
  positionId: string;
  positionTitle?: string;
  invitationId: string;
  responseVersion: number;
  assigneeKind: AssigneeKind;
  professionalId?: string;
  vendorId?: string;
  vendorName?: string;
  workerId?: string;
  personId: string;
  name: string;
  schedule: WorkSchedule;
  payRatePaise?: number;
  commitmentId?: string;
  validation: LineValidation;
}

export interface ProposalView {
  id: string;
  proposalNo: string;
  jobId: string;
  jobNo?: string;
  jobTitle?: string;
  type: ProposalType;
  replacesAssignmentId?: string;
  lines: ProposalLineView[];
  status: ProposalStatus;
  note?: string;
  createdBy: string;
  createdByName?: string;
  submittedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  clonedFromId?: string;
  assignmentIds: string[];
  /** Line count with blocking errors / unacknowledged warnings. */
  summary: { lines: number; blocking: number; unacknowledgedWarnings: number };
  createdAt: string;
  version: number;
}

export interface ProposalApproveResult {
  proposal: ProposalView;
  assignmentIds: string[];
  job: { id: string; status: string };
}

export interface AllocationCandidateView {
  invitationId: string;
  positionId: string;
  kind: ProviderKind;
  providerId: string;
  name: string;
  latestResponse: InvitationResponseView;
  /** Vendors: remaining places = offered − reserved − confirmed. */
  remainingHeadcount?: number;
  workers?: Array<EligibleWorkerView & { proposed: boolean }>;
}

/* ================================================================ assignments (FR-ASG-01..06) */

export const assignmentReasonSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const changeRequestCreateSchema = z
  .object({ type: z.literal('CANCELLATION'), reason: z.string().trim().min(10).max(1000) })
  .strict();

export const changeRequestDecisionSchema = z.object({ note: z.string().trim().max(500).optional() }).strict();

export const CHANGE_REQUEST_STATUSES = ['OPEN', 'APPROVED', 'REJECTED'] as const;
export type ChangeRequestStatus = (typeof CHANGE_REQUEST_STATUSES)[number];

export const assignmentListQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(ASSIGNMENT_STATUSES).optional(),
    jobId: objectIdSchema.optional(),
    personId: objectIdSchema.optional(),
  })
  .strict();

export const myAssignmentListQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(ASSIGNMENT_STATUSES).optional(),
    jobId: objectIdSchema.optional(),
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
  })
  .strict();

export const changeRequestListQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(CHANGE_REQUEST_STATUSES).optional() })
  .strict();

export interface AssignmentView {
  id: string;
  assignmentNo: string;
  jobId: string;
  jobNo?: string;
  jobTitle?: string;
  positionId: string;
  positionTitle?: string;
  skillName?: string;
  companyId: string;
  companyName?: string;
  siteId: string;
  site?: {
    name: string;
    city: string;
    /** Revealed to the provider once confirmed (FR-ASG-03). */
    address?: string;
    contact?: { name: string; mobile?: string };
  };
  assigneeKind: AssigneeKind;
  professionalId?: string;
  vendorId?: string;
  vendorName?: string;
  workerId?: string;
  personId: string;
  assignee: { name: string; verified: boolean; mobile?: string; experienceYears?: number };
  schedule: WorkSchedule & { timezone: string };
  /** Admin and provider views; never shown to the company. */
  payRatePaise?: number;
  /** Admin view only. */
  billRatePaise?: number;
  workOrderId?: string;
  workOrderNo?: string;
  sourceProposalId: string;
  status: AssignmentStatus;
  replacedById?: string;
  replacesId?: string;
  openChangeRequest?: { id: string; reason: string; at: string };
  statusHistory?: Array<{ from: string; to: string; at: string; reason?: string }>;
  createdAt: string;
  version: number;
}

export interface ChangeRequestView {
  id: string;
  assignmentId: string;
  assignmentNo?: string;
  assigneeName?: string;
  jobNo?: string;
  type: 'CANCELLATION';
  reason: string;
  status: ChangeRequestStatus;
  requestedBy: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
  createdAt: string;
}
