import type { AdApprovalStatus, AdStatus, AdStatusAction } from '@bijliwala/contracts';
import { DomainError } from '../../../core/errors/domain-error';

export interface AdState {
  status: AdStatus;
  approvalStatus: AdApprovalStatus;
}

export interface TransitionContext {
  /** `ads.approvalRequired` business setting. */
  approvalRequired: boolean;
  /** Schedule end, if any; an ad cannot be activated or resumed after it. */
  endAt: Date | null;
  now: Date;
}

/**
 * Advertisement lifecycle (docs/ad-management/architecture-analysis.md §9):
 *
 *   DRAFT/REJECTED --submit--> PENDING_APPROVAL --approve--> APPROVED --activate--> ACTIVE <-pause/resume-> PAUSED
 *                  (approval off: submit goes straight to APPROVED)   \--reject--> REJECTED
 *   APPROVED/ACTIVE/PAUSED --schedule end passes (job)--> EXPIRED
 *
 * Pure function: returns the next state or throws INVALID_STATE_TRANSITION.
 */
export function transition(from: AdState, action: AdStatusAction, ctx: TransitionContext): AdState {
  const ended = ctx.endAt !== null && ctx.endAt.getTime() <= ctx.now.getTime();
  switch (action) {
    case 'submit':
      if (from.status === 'DRAFT' || from.status === 'REJECTED') {
        return ctx.approvalRequired
          ? { status: 'PENDING_APPROVAL', approvalStatus: 'PENDING' }
          : { status: 'APPROVED', approvalStatus: 'NOT_REQUIRED' };
      }
      break;
    case 'approve':
      if (from.status === 'PENDING_APPROVAL') return { status: 'APPROVED', approvalStatus: 'APPROVED' };
      break;
    case 'reject':
      if (from.status === 'PENDING_APPROVAL') return { status: 'REJECTED', approvalStatus: 'REJECTED' };
      break;
    case 'activate':
      if (from.status === 'APPROVED') {
        if (ended) throw scheduleEnded();
        return { status: 'ACTIVE', approvalStatus: from.approvalStatus };
      }
      break;
    case 'pause':
      if (from.status === 'ACTIVE') return { status: 'PAUSED', approvalStatus: from.approvalStatus };
      break;
    case 'resume':
      if (from.status === 'PAUSED') {
        if (ended) throw scheduleEnded();
        return { status: 'ACTIVE', approvalStatus: from.approvalStatus };
      }
      break;
  }
  throw new DomainError(
    'INVALID_STATE_TRANSITION',
    `An ad that is ${humanStatus(from.status)} cannot be ${PAST[action]}.`,
  );
}

const PAST: Record<AdStatusAction, string> = {
  submit: 'submitted',
  approve: 'approved',
  reject: 'rejected',
  activate: 'activated',
  pause: 'paused',
  resume: 'resumed',
};

function humanStatus(status: AdStatus): string {
  return status.toLowerCase().replace('_', ' ');
}

function scheduleEnded(): DomainError {
  return new DomainError(
    'INVALID_STATE_TRANSITION',
    'The schedule has already ended. Change the end date first.',
    [{ field: 'schedule.endAt' }],
  );
}

/** States in which the schedule end moves the ad to EXPIRED. */
export const EXPIRABLE_STATUSES: readonly AdStatus[] = ['APPROVED', 'ACTIVE', 'PAUSED'];

/** An ACTIVE ad must be paused before it is deleted, so nothing disappears from the site by accident. */
export function assertDeletable(status: AdStatus): void {
  if (status === 'ACTIVE') throw new DomainError('AD_NOT_EDITABLE', 'Pause the ad before deleting it.');
}

/**
 * State after an edit. Changing what visitors see or where they are sent ("material" change) on an
 * approved/live ad sends it back for approval when approval is required. Editing an expired ad
 * returns it to DRAFT so it is reviewed and activated again.
 */
export function stateAfterEdit(from: AdState, material: boolean, approvalRequired: boolean): AdState {
  if (from.status === 'EXPIRED') return { status: 'DRAFT', approvalStatus: 'PENDING' };
  if (!material || !approvalRequired) return from;
  if (from.status === 'APPROVED' || from.status === 'ACTIVE' || from.status === 'PAUSED')
    return { status: 'PENDING_APPROVAL', approvalStatus: 'PENDING' };
  return from;
}
