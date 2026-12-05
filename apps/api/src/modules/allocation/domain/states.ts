import type { AssignmentStatus, InvitationStatus, ProposalStatus } from '@bijliwala/contracts';

/** Invitation lifecycle (FR-INV-04). Responding again moves between the two RESPONDED states. */
export const INVITATION_TRANSITIONS: Record<InvitationStatus, readonly InvitationStatus[]> = {
  SENT: ['VIEWED', 'RESPONDED_INTERESTED', 'RESPONDED_DECLINED', 'EXPIRED', 'WITHDRAWN'],
  VIEWED: ['RESPONDED_INTERESTED', 'RESPONDED_DECLINED', 'EXPIRED', 'WITHDRAWN'],
  RESPONDED_INTERESTED: ['RESPONDED_INTERESTED', 'RESPONDED_DECLINED', 'WITHDRAWN'],
  RESPONDED_DECLINED: ['RESPONDED_INTERESTED', 'RESPONDED_DECLINED', 'WITHDRAWN'],
  EXPIRED: [],
  WITHDRAWN: [],
};

/** Invitations that still occupy the "one active invitation per provider per position" slot. */
export const ACTIVE_INVITATION_STATUSES: readonly InvitationStatus[] = [
  'SENT',
  'VIEWED',
  'RESPONDED_INTERESTED',
];
/** Invitations the provider may still answer (before the deadline and while not locked). */
export const RESPONDABLE_INVITATION_STATUSES: readonly InvitationStatus[] = [
  'SENT',
  'VIEWED',
  'RESPONDED_INTERESTED',
  'RESPONDED_DECLINED',
];

/** Proposal lifecycle (FR-ALC-03). */
export const PROPOSAL_TRANSITIONS: Record<ProposalStatus, readonly ProposalStatus[]> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
  PENDING_APPROVAL: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: [],
  REJECTED: [],
  CANCELLED: [],
};

/** Assignment lifecycle (FR-ASG-02). */
export const ASSIGNMENT_TRANSITIONS: Record<AssignmentStatus, readonly AssignmentStatus[]> = {
  CONFIRMED: ['ACTIVE', 'COMPLETED', 'CANCELLED', 'REPLACED', 'NO_SHOW'],
  ACTIVE: ['COMPLETED', 'CANCELLED', 'REPLACED'],
  COMPLETED: [],
  CANCELLED: [],
  REPLACED: [],
  NO_SHOW: [],
};

/** Assignments that hold a place on the position and a commitment on the person's calendar. */
export const LIVE_ASSIGNMENT_STATUSES: readonly AssignmentStatus[] = ['CONFIRMED', 'ACTIVE'];

export function canTransition<S extends string>(table: Record<S, readonly S[]>, from: S, to: S): boolean {
  return table[from].includes(to);
}

/** Jobs where allocation work (matching, invitations, proposals) may happen. */
export const ALLOCATABLE_JOB_STATUSES = [
  'OPEN',
  'MATCHING',
  'ALLOCATING',
  'PARTIALLY_STAFFED',
  'STAFFED',
  'IN_PROGRESS',
] as const;

/** Status of a job once positions are (partly) filled. */
export function staffedStatus(
  positions: Array<{ required: number; confirmed: number }>,
): 'STAFFED' | 'PARTIALLY_STAFFED' {
  return positions.every((p) => p.confirmed >= p.required) ? 'STAFFED' : 'PARTIALLY_STAFFED';
}
