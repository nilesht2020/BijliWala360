import type { AdCampaignAction, AdCampaignStatus } from '@bijliwala/contracts';
import { DomainError } from '../../../core/errors/domain-error';

/**
 * Campaign lifecycle (lightweight grouping of ads):
 *
 *   DRAFT --activate--> ACTIVE <--pause / activate--> PAUSED
 *   ACTIVE / PAUSED --end (or end date passes)--> ENDED   (final)
 *
 * Ads in a campaign are served only while it is ACTIVE and today is within its dates.
 * `today` is the site-local date (YYYY-MM-DD).
 */
export function campaignTransition(
  from: AdCampaignStatus,
  action: AdCampaignAction,
  dates: { endDate: string; today: string },
): AdCampaignStatus {
  if (action === 'activate' && (from === 'DRAFT' || from === 'PAUSED')) {
    if (dates.endDate < dates.today)
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        'The campaign end date has passed. Change it first.',
        [{ field: 'endDate' }],
      );
    return 'ACTIVE';
  }
  if (action === 'pause' && from === 'ACTIVE') return 'PAUSED';
  if (action === 'end' && (from === 'ACTIVE' || from === 'PAUSED')) return 'ENDED';
  throw new DomainError(
    'INVALID_STATE_TRANSITION',
    `A ${from.toLowerCase()} campaign cannot be ${action === 'end' ? 'ended' : `${action}d`}.`,
  );
}

/** Only drafts can be deleted; their ads are detached, not deleted. */
export function assertCampaignDeletable(status: AdCampaignStatus): void {
  if (status !== 'DRAFT')
    throw new DomainError(
      'AD_CAMPAIGN_NOT_DELETABLE',
      'Only draft campaigns can be deleted. End it instead.',
    );
}

/** Ads can be added to any campaign that has not ended. */
export function assertCampaignOpen(status: AdCampaignStatus): void {
  if (status === 'ENDED')
    throw new DomainError('INVALID_STATE_TRANSITION', 'This campaign has ended; ads can no longer be added.');
}
