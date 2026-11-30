import { AD_STATUSES, AD_STATUS_ACTIONS, type AdStatus, type AdStatusAction } from '@bijliwala/contracts';
import {
  assertDeletable,
  stateAfterEdit,
  transition,
  type AdState,
  type TransitionContext,
} from './ad-state';

const now = new Date('2026-12-10T10:00:00Z');
const ctx = (over: Partial<TransitionContext> = {}): TransitionContext => ({
  approvalRequired: true,
  endAt: null,
  now,
  ...over,
});
const st = (status: AdStatus): AdState => ({
  status,
  approvalStatus:
    status === 'APPROVED' || status === 'ACTIVE' || status === 'PAUSED' ? 'APPROVED' : 'PENDING',
});

describe('ad state machine', () => {
  it('walks the happy path with approval', () => {
    let s = transition(st('DRAFT'), 'submit', ctx());
    expect(s).toEqual({ status: 'PENDING_APPROVAL', approvalStatus: 'PENDING' });
    s = transition(s, 'approve', ctx());
    expect(s).toEqual({ status: 'APPROVED', approvalStatus: 'APPROVED' });
    s = transition(s, 'activate', ctx());
    expect(s.status).toBe('ACTIVE');
    s = transition(s, 'pause', ctx());
    expect(s.status).toBe('PAUSED');
    s = transition(s, 'resume', ctx());
    expect(s).toEqual({ status: 'ACTIVE', approvalStatus: 'APPROVED' });
  });

  it('skips the review when approval is not required', () => {
    expect(transition(st('DRAFT'), 'submit', ctx({ approvalRequired: false }))).toEqual({
      status: 'APPROVED',
      approvalStatus: 'NOT_REQUIRED',
    });
  });

  it('lets a rejected ad be resubmitted', () => {
    const rejected = transition(st('PENDING_APPROVAL'), 'reject', ctx());
    expect(rejected).toEqual({ status: 'REJECTED', approvalStatus: 'REJECTED' });
    expect(transition(rejected, 'submit', ctx()).status).toBe('PENDING_APPROVAL');
  });

  it('refuses to activate or resume after the schedule has ended', () => {
    const ended = ctx({ endAt: new Date('2026-12-10T09:59:59Z') });
    expect(() => transition(st('APPROVED'), 'activate', ended)).toThrow(/schedule has already ended/);
    expect(() => transition(st('PAUSED'), 'resume', ended)).toThrow(/schedule has already ended/);
    expect(transition(st('APPROVED'), 'activate', ctx({ endAt: new Date('2026-12-11') })).status).toBe(
      'ACTIVE',
    );
  });

  const allowed: Record<AdStatusAction, AdStatus[]> = {
    submit: ['DRAFT', 'REJECTED'],
    approve: ['PENDING_APPROVAL'],
    reject: ['PENDING_APPROVAL'],
    activate: ['APPROVED'],
    pause: ['ACTIVE'],
    resume: ['PAUSED'],
  };
  const invalid = AD_STATUS_ACTIONS.flatMap((action) =>
    AD_STATUSES.filter((s) => !allowed[action].includes(s)).map((s) => [action, s] as const),
  );

  it.each(invalid)('rejects %s from %s', (action, status) => {
    expect(() => transition(st(status), action, ctx())).toThrow(
      expect.objectContaining({ code: 'INVALID_STATE_TRANSITION' }),
    );
  });

  it('only blocks deleting a live ad', () => {
    expect(() => assertDeletable('ACTIVE')).toThrow(expect.objectContaining({ code: 'AD_NOT_EDITABLE' }));
    for (const s of AD_STATUSES.filter((x) => x !== 'ACTIVE')) expect(() => assertDeletable(s)).not.toThrow();
  });
});

describe('state after an edit', () => {
  it('sends a materially changed live ad back for approval', () => {
    for (const s of ['APPROVED', 'ACTIVE', 'PAUSED'] as const)
      expect(stateAfterEdit(st(s), true, true)).toEqual({
        status: 'PENDING_APPROVAL',
        approvalStatus: 'PENDING',
      });
  });

  it('keeps the state for small changes or when approval is off', () => {
    expect(stateAfterEdit(st('ACTIVE'), false, true)).toEqual(st('ACTIVE'));
    expect(stateAfterEdit(st('ACTIVE'), true, false)).toEqual(st('ACTIVE'));
    expect(stateAfterEdit(st('DRAFT'), true, true)).toEqual(st('DRAFT'));
  });

  it('turns an edited expired ad back into a draft', () => {
    expect(stateAfterEdit(st('EXPIRED'), false, true)).toEqual({
      status: 'DRAFT',
      approvalStatus: 'PENDING',
    });
  });
});
