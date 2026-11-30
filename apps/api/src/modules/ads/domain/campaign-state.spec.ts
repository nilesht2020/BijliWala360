import {
  AD_CAMPAIGN_ACTIONS,
  AD_CAMPAIGN_STATUSES,
  type AdCampaignAction,
  type AdCampaignStatus,
} from '@bijliwala/contracts';
import { assertCampaignDeletable, assertCampaignOpen, campaignTransition } from './campaign-state';

const dates = { endDate: '2026-12-31', today: '2026-12-10' };

describe('campaign state machine', () => {
  it('activates, pauses, resumes and ends', () => {
    expect(campaignTransition('DRAFT', 'activate', dates)).toBe('ACTIVE');
    expect(campaignTransition('ACTIVE', 'pause', dates)).toBe('PAUSED');
    expect(campaignTransition('PAUSED', 'activate', dates)).toBe('ACTIVE');
    expect(campaignTransition('ACTIVE', 'end', dates)).toBe('ENDED');
    expect(campaignTransition('PAUSED', 'end', dates)).toBe('ENDED');
  });

  it('can still be activated on its last day but not after it', () => {
    expect(campaignTransition('DRAFT', 'activate', { endDate: '2026-12-10', today: '2026-12-10' })).toBe(
      'ACTIVE',
    );
    expect(() =>
      campaignTransition('DRAFT', 'activate', { endDate: '2026-12-09', today: '2026-12-10' }),
    ).toThrow(/end date has passed/);
  });

  const allowed: Record<AdCampaignAction, AdCampaignStatus[]> = {
    activate: ['DRAFT', 'PAUSED'],
    pause: ['ACTIVE'],
    end: ['ACTIVE', 'PAUSED'],
  };
  const invalid = AD_CAMPAIGN_ACTIONS.flatMap((a) =>
    AD_CAMPAIGN_STATUSES.filter((s) => !allowed[a].includes(s)).map((s) => [a, s] as const),
  );
  it.each(invalid)('rejects %s from %s', (action, status) => {
    expect(() => campaignTransition(status, action, dates)).toThrow(
      expect.objectContaining({ code: 'INVALID_STATE_TRANSITION' }),
    );
  });

  it('deletes drafts only and keeps ended campaigns closed', () => {
    expect(() => assertCampaignDeletable('DRAFT')).not.toThrow();
    for (const s of ['ACTIVE', 'PAUSED', 'ENDED'] as const)
      expect(() => assertCampaignDeletable(s)).toThrow(
        expect.objectContaining({ code: 'AD_CAMPAIGN_NOT_DELETABLE' }),
      );
    expect(() => assertCampaignOpen('ENDED')).toThrow();
    expect(() => assertCampaignOpen('PAUSED')).not.toThrow();
  });
});
