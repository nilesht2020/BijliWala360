import type { AdTargeting } from '@bijliwala/contracts';
import {
  isWithinCampaignDates,
  isWithinSchedule,
  istParts,
  matchesTargeting,
  type ServeContext,
} from './eligibility';
import { selectAds, stableOrder, type Candidate } from './selection';
import { deriveTrackingKey, newServeId, signToken, verifyToken, type TrackingPayload } from './tokens';

/** 2026-12-10 is a Thursday. 10:00 IST = 04:30 UTC. */
const at = (ist: string) => new Date(`${ist}+05:30`);
const ctx = (over: Partial<ServeContext> = {}): ServeContext => ({
  page: 'home',
  device: 'MOBILE',
  now: at('2026-12-10T10:00:00'),
  ...over,
});

describe('IST time', () => {
  it('converts across the UTC date line', () => {
    expect(istParts(new Date('2026-12-09T20:00:00Z'))).toEqual({
      dayOfWeek: 4,
      minuteOfDay: 90,
      date: '2026-12-10',
    });
  });
});

describe('schedule', () => {
  const base = { startAt: at('2026-12-01T00:00:00'), endAt: at('2026-12-31T00:00:00') };

  it('honours start (inclusive) and end (exclusive)', () => {
    expect(isWithinSchedule(base, at('2026-12-01T00:00:00'))).toBe(true);
    expect(isWithinSchedule(base, at('2026-11-30T23:59:59'))).toBe(false);
    expect(isWithinSchedule(base, at('2026-12-31T00:00:00'))).toBe(false);
    expect(isWithinSchedule({ ...base, endAt: null }, at('2030-01-01T00:00:00'))).toBe(true);
  });

  it('limits to days of the week in IST', () => {
    const weekdays = { ...base, daysOfWeek: [1, 2, 3, 4, 5] };
    expect(isWithinSchedule(weekdays, at('2026-12-10T10:00:00'))).toBe(true); // Thursday
    expect(isWithinSchedule(weekdays, at('2026-12-13T10:00:00'))).toBe(false); // Sunday
  });

  it('supports daily windows, including ones that pass midnight', () => {
    const office = { ...base, dailyStartMin: 9 * 60, dailyEndMin: 18 * 60 };
    expect(isWithinSchedule(office, at('2026-12-10T09:00:00'))).toBe(true);
    expect(isWithinSchedule(office, at('2026-12-10T18:00:00'))).toBe(false);
    const night = { ...base, dailyStartMin: 22 * 60, dailyEndMin: 6 * 60 };
    expect(isWithinSchedule(night, at('2026-12-10T23:30:00'))).toBe(true);
    expect(isWithinSchedule(night, at('2026-12-10T05:59:00'))).toBe(true);
    expect(isWithinSchedule(night, at('2026-12-10T12:00:00'))).toBe(false);
  });

  it('checks inclusive campaign dates in IST', () => {
    const c = { startDate: '2026-12-10', endDate: '2026-12-10' };
    expect(isWithinCampaignDates(c, at('2026-12-10T00:00:00'))).toBe(true);
    expect(isWithinCampaignDates(c, at('2026-12-10T23:59:00'))).toBe(true);
    expect(isWithinCampaignDates(c, at('2026-12-11T00:00:00'))).toBe(false);
  });
});

describe('targeting', () => {
  const rule = (t: Partial<AdTargeting>): AdTargeting => ({
    operator: 'AND',
    conditions: [],
    groups: [],
    ...t,
  });

  it('treats no rules as everyone', () => {
    expect(matchesTargeting(null, ctx())).toBe(true);
    expect(matchesTargeting(rule({}), ctx())).toBe(true);
  });

  it('evaluates the documented AND example', () => {
    const t = rule({
      conditions: [
        { field: 'page', operator: 'IN', value: ['home'] },
        { field: 'deviceType', operator: 'IN', value: ['MOBILE', 'DESKTOP'] },
      ],
    });
    expect(matchesTargeting(t, ctx())).toBe(true);
    expect(matchesTargeting(t, ctx({ device: 'TABLET' }))).toBe(false);
    expect(matchesTargeting(t, ctx({ page: 'category' }))).toBe(false);
  });

  it('supports OR, NOT_IN and nested groups', () => {
    const t = rule({
      operator: 'OR',
      conditions: [{ field: 'pageCategory', operator: 'IN', value: ['Electrical'] }],
      groups: [
        {
          operator: 'AND',
          conditions: [
            { field: 'deviceType', operator: 'IN', value: ['DESKTOP'] },
            { field: 'dayOfWeek', operator: 'NOT_IN', value: ['0', '6'] },
          ],
        },
      ],
    });
    expect(matchesTargeting(t, ctx({ page: 'category', pageCategory: 'electrical' }))).toBe(true);
    expect(matchesTargeting(t, ctx({ device: 'DESKTOP' }))).toBe(true); // Thursday
    expect(matchesTargeting(t, ctx({ device: 'DESKTOP', now: at('2026-12-13T10:00:00') }))).toBe(false);
    expect(matchesTargeting(t, ctx())).toBe(false);
  });

  it('handles missing context: IN fails, NOT_IN passes', () => {
    expect(
      matchesTargeting(
        rule({ conditions: [{ field: 'pageCategory', operator: 'IN', value: ['hvac'] }] }),
        ctx(),
      ),
    ).toBe(false);
    expect(
      matchesTargeting(
        rule({ conditions: [{ field: 'pageCategory', operator: 'NOT_IN', value: ['hvac'] }] }),
        ctx(),
      ),
    ).toBe(true);
  });

  it('matches languages on the primary subtag', () => {
    const t = rule({ conditions: [{ field: 'language', operator: 'IN', value: ['hi'] }] });
    expect(matchesTargeting(t, ctx({ language: 'hi-IN' }))).toBe(true);
    expect(matchesTargeting(t, ctx({ language: 'en-IN' }))).toBe(false);
  });
});

describe('selection', () => {
  const c = (id: string, priority: number, weight = 1, created = '2026-12-01'): Candidate => ({
    id,
    priority,
    rotationWeight: weight,
    createdAt: new Date(created),
  });
  const ids = (list: Candidate[]) => list.map((x) => x.id);

  it('orders deterministically: priority, weight, age, id', () => {
    const list = [c('d', 50), c('b', 50, 1, '2026-11-01'), c('a', 90), c('c', 50, 5), c('e', 50)];
    expect(ids(stableOrder(list))).toEqual(['a', 'c', 'b', 'd', 'e']);
  });

  it('PRIORITY takes the best ads up to the limit', () => {
    const list = [c('low', 10), c('high', 90), c('mid', 50)];
    expect(ids(selectAds(list, 'PRIORITY', 1))).toEqual(['high']);
    expect(ids(selectAds(list, 'PRIORITY', 2))).toEqual(['high', 'mid']);
    expect(ids(selectAds(list, 'PRIORITY', 5))).toEqual(['high', 'mid', 'low']);
  });

  it('ROUND_ROBIN gives every ad equal turns', () => {
    const list = [c('a', 50), c('b', 50), c('c', 50)];
    const shown = Array.from({ length: 9 }, (_, i) => selectAds(list, 'ROUND_ROBIN', 1, i)[0]!.id);
    expect(shown).toEqual(['a', 'b', 'c', 'a', 'b', 'c', 'a', 'b', 'c']);
    expect(ids(selectAds(list, 'ROUND_ROBIN', 2, 2))).toEqual(['c', 'a']);
  });

  it('RANDOM is weighted and never repeats an ad', () => {
    const list = [c('light', 50, 1), c('heavy', 50, 3)];
    expect(ids(selectAds(list, 'RANDOM', 1, 0, () => 0.1))).toEqual(['heavy']); // heavy is first, 3/4
    expect(ids(selectAds(list, 'RANDOM', 1, 0, () => 0.9))).toEqual(['light']);
    expect(ids(selectAds(list, 'RANDOM', 2, 0, () => 0.5)).sort()).toEqual(['heavy', 'light']);
  });

  it('returns nothing for no candidates or a zero limit', () => {
    expect(selectAds([], 'PRIORITY', 3)).toEqual([]);
    expect(selectAds([c('a', 1)], 'ROUND_ROBIN', 0)).toEqual([]);
  });
});

describe('tracking tokens', () => {
  const key = deriveTrackingKey('test-pepper-test-pepper-test-pepper-0123');
  const payload = (over: Partial<TrackingPayload> = {}): TrackingPayload => ({
    t: 'i',
    s: newServeId(),
    a: 'a'.repeat(24),
    p: 'AD_HOME_TOP',
    g: 'home',
    d: 'MOBILE',
    x: Math.floor(Date.now() / 1000) + 600,
    ...over,
  });

  it('round-trips and keeps each serve unique', () => {
    const p = payload();
    expect(verifyToken(signToken(p, key), key, 'i')).toEqual({ ok: true, payload: p });
    expect(newServeId()).not.toBe(newServeId());
  });

  it('rejects tampering, the wrong key, the wrong type and expiry', () => {
    const token = signToken(payload(), key);
    const [body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...payload(), a: 'b'.repeat(24) })).toString('base64url');
    expect(verifyToken(`${forged}.${sig}`, key, 'i')).toMatchObject({ ok: false, reason: 'signature' });
    expect(verifyToken(token, deriveTrackingKey('another-secret-another-secret-0000'), 'i').ok).toBe(false);
    expect(verifyToken(token, key, 'c')).toMatchObject({ ok: false, reason: 'malformed' });
    expect(verifyToken(`${body}`, key, 'i')).toMatchObject({ ok: false, reason: 'malformed' });
    const old = signToken(payload({ x: Math.floor(Date.now() / 1000) - 1 }), key);
    expect(verifyToken(old, key, 'i')).toMatchObject({
      ok: false,
      reason: 'expired',
      payload: { a: 'a'.repeat(24) },
    });
  });
});
