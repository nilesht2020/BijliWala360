import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common';
import type { UserType } from './enums';

/* ================================================================ DPDP Act 2023 (SRS §10.4, Phase 11) */

/**
 * Erasure is the only request kind: data access is served instantly by the self-service export,
 * so it needs no review. Withdrawing consent to processing is the same as asking for erasure.
 */
export const PRIVACY_REQUEST_TYPES = ['ERASURE'] as const;
export type PrivacyRequestType = (typeof PRIVACY_REQUEST_TYPES)[number];

export const PRIVACY_REQUEST_STATUSES = ['PENDING', 'COMPLETED', 'REJECTED', 'CANCELLED'] as const;
export type PrivacyRequestStatus = (typeof PRIVACY_REQUEST_STATUSES)[number];

/** Where a request came from: the person's own account, or staff recording an emailed grievance. */
export const PRIVACY_REQUEST_CHANNELS = ['SELF', 'STAFF'] as const;
export type PrivacyRequestChannel = (typeof PRIVACY_REQUEST_CHANNELS)[number];

export const erasureRequestSchema = z
  .object({
    reason: z.string().trim().max(1000).optional(),
    /** The person confirms they understand the account cannot be restored. */
    confirm: z.literal(true, { errorMap: () => ({ message: 'Please confirm to continue' }) }),
  })
  .strict();
export type ErasureRequestInput = z.infer<typeof erasureRequestSchema>;

/** Staff record a request received by email or letter to the grievance officer. */
export const staffErasureRequestSchema = z
  .object({
    userId: objectIdSchema,
    reason: z.string().trim().min(3).max(1000),
  })
  .strict();
export type StaffErasureRequestInput = z.infer<typeof staffErasureRequestSchema>;

export const privacyDecisionSchema = z.object({ note: z.string().trim().min(3).max(1000) }).strict();
export type PrivacyDecisionInput = z.infer<typeof privacyDecisionSchema>;

export const privacyRequestListQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(PRIVACY_REQUEST_STATUSES).optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();
export type PrivacyRequestListQuery = z.infer<typeof privacyRequestListQuerySchema>;

/** One accepted policy: sign-up terms, or a declaration in the technician wizard (FR-TEC-05). */
export interface ConsentRecordView {
  source: 'SIGN_UP' | 'DECLARATION';
  code: string;
  version: string;
  acceptedAt: string;
  ip?: string;
  userAgent?: string;
}

/** A reason erasure cannot run yet; staff must clear it (or reject the request) first. */
export interface ErasureBlocker {
  code: 'LAST_SUPER_ADMIN' | 'ACTIVE_ASSIGNMENTS' | 'UNPAID_PAYROLL';
  message: string;
}

export interface PrivacyRequestView {
  id: string;
  requestNo: string;
  type: PrivacyRequestType;
  status: PrivacyRequestStatus;
  channel: PrivacyRequestChannel;
  userId: string;
  /** Name and type when the request was raised (the account itself is anonymised on completion). */
  userName: string;
  userType: UserType;
  reason?: string;
  requestedAt: string;
  /** Respond-by date shown to staff: requestedAt plus the configured response window. */
  dueBy: string;
  decidedAt?: string;
  decidedByName?: string;
  decisionNote?: string;
  /** Only on the staff detail and list views of PENDING requests. */
  blockers?: ErasureBlocker[];
  /** Counts of what erasure changed, filled on completion. */
  summary?: Record<string, number>;
}

/** The person's own privacy page: what they agreed to and their requests. */
export interface MyPrivacyView {
  consents: ConsentRecordView[];
  requests: PrivacyRequestView[];
  /** True when an erasure request is waiting for review (only one may be open). */
  hasOpenRequest: boolean;
  grievanceEmail?: string;
}
