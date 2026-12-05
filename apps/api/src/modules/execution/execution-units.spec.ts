import type { WorkSchedule } from '@bijliwala/contracts';
import {
  isValidSiteCode,
  localParts,
  minutesAfterStart,
  overtimeMinutes,
  performanceScore,
  shiftDateFor,
  siteCode,
  siteCodeKey,
  workedMinutes,
} from './domain';

const day: WorkSchedule = {
  startDate: '2030-01-07', // Monday
  endDate: '2030-01-13',
  weekdays: [1, 2, 3, 4, 5],
  excludedDates: [],
  shift: { startMin: 540, endMin: 1080 },
};
const night: WorkSchedule = { ...day, shift: { startMin: 1320, endMin: 360 } };

describe('shift date resolution (FR-ATT-01, T-14)', () => {
  it('uses today for a day shift', () => {
    expect(shiftDateFor(day, { date: '2030-01-08', minute: 530 })).toBe('2030-01-08');
  });

  it('assigns an after-midnight check-in to the night shift that started yesterday', () => {
    expect(shiftDateFor(night, { date: '2030-01-09', minute: 30 })).toBe('2030-01-08');
    // Friday night's shift ends Saturday morning; Saturday itself is not a working day.
    expect(shiftDateFor(night, { date: '2030-01-12', minute: 120 })).toBe('2030-01-11');
  });

  it('refuses days off', () => {
    expect(shiftDateFor(day, { date: '2030-01-12', minute: 600 })).toBeNull();
  });

  it('measures lateness across midnight', () => {
    expect(minutesAfterStart('2030-01-08', night.shift, { date: '2030-01-09', minute: 15 })).toBe(135);
    expect(minutesAfterStart('2030-01-08', day.shift, { date: '2030-01-08', minute: 530 })).toBe(-10);
  });

  it('computes worked time and overtime', () => {
    const inAt = new Date('2030-01-08T03:30:00Z');
    const outAt = new Date('2030-01-08T13:30:00Z');
    expect(workedMinutes(inAt, outAt)).toBe(600);
    expect(overtimeMinutes(600, day.shift)).toBe(60);
    expect(overtimeMinutes(400, day.shift)).toBe(0);
  });

  it('reads local time in the site time zone', () => {
    expect(localParts(new Date('2030-01-08T20:00:00Z'), 'Asia/Kolkata')).toEqual({
      date: '2030-01-09',
      minute: 90,
    });
  });
});

describe('rotating site codes (QR attendance)', () => {
  const key = siteCodeKey('pepper-pepper-pepper-pepper-pepper-01');
  it('accepts the current and previous code only', () => {
    const at = new Date('2030-01-08T10:00:00Z');
    const w = Math.floor(at.getTime() / 1000 / 120);
    expect(siteCode(key, 'site-a', w)).toMatch(/^\d{6}$/);
    expect(isValidSiteCode(key, 'site-a', siteCode(key, 'site-a', w), at, 120)).toBe(true);
    expect(isValidSiteCode(key, 'site-a', siteCode(key, 'site-a', w - 1), at, 120)).toBe(true);
    expect(isValidSiteCode(key, 'site-a', siteCode(key, 'site-a', w - 2), at, 120)).toBe(false);
    expect(isValidSiteCode(key, 'site-b', siteCode(key, 'site-a', w), at, 120)).toBe(false);
  });
});

describe('performance score (FR-PERF-02)', () => {
  const weights = { rating: 0.35, attendance: 0.3, noShows: 0.15, complaints: 0.1, cancellations: 0.1 };
  const base = {
    ratingAvg: 5,
    ratingCount: 3,
    attendanceRate: 1,
    attendedDays: 20,
    dueDays: 20,
    noShows: 0,
    validComplaints: 0,
    cancellations: 0,
  };
  it('scores a perfect record 100', () => {
    expect(performanceScore(base, weights)).toBe(100);
  });
  it('penalises no-shows, valid complaints and cancellations', () => {
    expect(performanceScore({ ...base, noShows: 2 }, weights)).toBe(94);
    expect(performanceScore({ ...base, validComplaints: 1 }, weights)).toBe(97.5);
    expect(performanceScore({ ...base, cancellations: 4 }, weights)).toBe(90);
  });
  it('is neutral for people with no history', () => {
    const fresh = { ...base, ratingAvg: 0, ratingCount: 0, attendanceRate: 0, attendedDays: 0, dueDays: 0 };
    expect(performanceScore(fresh, weights)).toBe(74);
  });
});
