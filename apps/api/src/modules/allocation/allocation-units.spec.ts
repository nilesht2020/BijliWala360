import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WorkSchedule } from '@bijliwala/contracts';
import { validateProposal, type LineFacts } from './domain/capacity-validator';
import { deriveLinkKey, signInvitationLink, verifyInvitationLink } from './domain/invitation-link';
import { calendarConflicts, haversineKm, overlaps, restrictToDates, workingDates } from './domain/schedule';
import { breakdownOf, score } from './domain/scoring';
import { staffedStatus } from './domain/states';

const day = (s: Partial<WorkSchedule> = {}): WorkSchedule => ({
  startDate: '2030-01-07', // Monday
  endDate: '2030-01-13',
  weekdays: [1, 2, 3, 4, 5],
  excludedDates: [],
  shift: { startMin: 540, endMin: 1080 },
  ...s,
});

describe('schedule overlap (BR-ALC-04)', () => {
  it('lists working dates by weekday and exclusions', () => {
    expect(workingDates(day({ excludedDates: ['2030-01-09'] }))).toEqual([
      '2030-01-07',
      '2030-01-08',
      '2030-01-10',
      '2030-01-11',
    ]);
  });

  it('detects same-day overlapping shifts', () => {
    expect(overlaps(day(), day({ shift: { startMin: 1020, endMin: 1200 } }))).toBe(true);
  });

  it('does not flag back-to-back shifts or disjoint weekdays', () => {
    expect(overlaps(day(), day({ shift: { startMin: 1080, endMin: 1320 } }))).toBe(false);
    expect(overlaps(day({ weekdays: [1, 3] }), day({ weekdays: [2, 4] }))).toBe(false);
  });

  it('does not flag disjoint date ranges', () => {
    expect(overlaps(day(), day({ startDate: '2030-02-01', endDate: '2030-02-28' }))).toBe(false);
  });

  it('catches a night shift spilling into the next morning', () => {
    const night = day({
      weekdays: [1],
      startDate: '2030-01-07',
      endDate: '2030-01-07',
      shift: { startMin: 1320, endMin: 360 },
    });
    const morning = day({
      weekdays: [2],
      startDate: '2030-01-08',
      endDate: '2030-01-08',
      shift: { startMin: 300, endMin: 600 },
    });
    expect(overlaps(night, morning)).toBe(true);
    expect(overlaps(morning, night)).toBe(true);
    const later = { ...morning, shift: { startMin: 360, endMin: 600 } };
    expect(overlaps(night, later)).toBe(false);
  });

  it('ignores a clash on an excluded date', () => {
    const a = day({ startDate: '2030-01-07', endDate: '2030-01-07', weekdays: [1] });
    expect(overlaps(a, day({ excludedDates: ['2030-01-07'] }))).toBe(false);
  });

  it('restricts a schedule to partial availability', () => {
    const r = restrictToDates(day(), ['2030-01-08', '2030-01-10']);
    expect(r.startDate).toBe('2030-01-08');
    expect(r.endDate).toBe('2030-01-10');
    expect(workingDates(r)).toEqual(['2030-01-08', '2030-01-10']);
  });

  it('checks the provider calendar', () => {
    expect(calendarConflicts({ weekly: [], blockedDates: [] }, day())).toEqual([]);
    expect(calendarConflicts({ weekly: [], blockedDates: ['2030-01-08'] }, day())).toHaveLength(1);
    const weekdaysOnly = [1, 2, 3, 4, 5].map((dow) => ({ dow, startMin: 480, endMin: 1140 }));
    expect(calendarConflicts({ weekly: weekdaysOnly, blockedDates: [] }, day())).toEqual([]);
    expect(calendarConflicts({ weekly: weekdaysOnly.slice(0, 2), blockedDates: [] }, day())).toHaveLength(1);
  });

  it('computes great-circle distance', () => {
    expect(Math.round(haversineKm([73.85, 18.52], [72.88, 19.08]))).toBeGreaterThan(110);
    expect(haversineKm([73.85, 18.52], [73.85, 18.52])).toBe(0);
  });
});

describe('matching score (FR-MAT-03)', () => {
  const weights = {
    skill: 0.25,
    distance: 0.2,
    experience: 0.15,
    rating: 0.15,
    reliability: 0.15,
    companyHistory: 0.05,
    workload: 0.05,
  };
  const base = {
    proficiency: 'EXPERT',
    distanceKm: 0,
    maxRadiusKm: 50,
    experienceYears: 10,
    minExperienceYears: 2,
    ratingAvg: 5,
    ratingCount: 4,
    attendanceRate: 1,
    noShowCount: 0,
    pastAssignmentsWithCompany: 1,
    activeAssignments: 0,
  };

  it('scores a perfect candidate 100', () => {
    expect(score(breakdownOf(base), weights)).toBe(100);
  });

  it('ranks nearer and more experienced candidates higher', () => {
    const far = score(breakdownOf({ ...base, distanceKm: 40 }), weights);
    const junior = score(breakdownOf({ ...base, experienceYears: 1 }), weights);
    expect(far).toBeLessThan(100);
    expect(junior).toBeLessThan(100);
  });

  it('gives new providers a neutral rating and reliability', () => {
    const b = breakdownOf({ ...base, ratingCount: 0, ratingAvg: 0, attendanceRate: 0 });
    expect(b.rating).toBe(0.6);
    expect(b.reliability).toBe(0.6);
  });
});

describe('capacity validator (FR-ALC-04/05)', () => {
  const line = (over: Partial<LineFacts> = {}): LineFacts => ({
    lineId: 'L1',
    positionId: 'P1',
    invitationId: 'I1',
    personId: 'A',
    isVendorLine: false,
    eligibilityProblems: [],
    conflicts: [],
    alreadyAssignedInJob: false,
    response: { interested: true },
    fullPeriod: true,
    ratingAvg: 0,
    ratingCount: 0,
    overridden: false,
    acknowledged: [],
    ...over,
  });
  const cap = (positions: Record<string, number>, vendor: Record<string, number> = {}) => ({
    positionRemaining: new Map(Object.entries(positions)),
    vendorRemaining: new Map(Object.entries(vendor)),
  });
  const opts = { lowRatingThreshold: 3.5 };

  it('passes a clean line', () => {
    const r = validateProposal([line()], cap({ P1: 1 }), opts).get('L1');
    expect(r).toEqual({ blocking: [], warnings: [] });
  });

  it('blocks lines over the position capacity (d)', () => {
    const r = validateProposal([line(), line({ lineId: 'L2', personId: 'B' })], cap({ P1: 1 }), opts);
    expect(r.get('L1')?.blocking).toEqual([]);
    expect(r.get('L2')?.blocking.map((b) => b.code)).toEqual(['ALLOCATION_CAPACITY_EXCEEDED']);
  });

  it('skips position capacity for replacements', () => {
    const r = validateProposal([line()], cap({ P1: 0 }), { ...opts, skipPositionCapacity: true });
    expect(r.get('L1')?.blocking).toEqual([]);
  });

  it('blocks a vendor over its offered headcount (c)', () => {
    const r = validateProposal(
      [line({ isVendorLine: true }), line({ lineId: 'L2', personId: 'B', isVendorLine: true })],
      cap({ P1: 5 }, { I1: 1 }),
      opts,
    );
    expect(r.get('L2')?.blocking.map((b) => b.code)).toEqual(['VENDOR_HEADCOUNT_EXCEEDED']);
  });

  it('blocks a person twice, a conflict, ineligibility and a closed response (a, b, e, f)', () => {
    const r = validateProposal(
      [
        line(),
        line({ lineId: 'L2' }),
        line({
          lineId: 'L3',
          personId: 'C',
          conflicts: ['job X'],
          eligibilityProblems: ['suspended'],
          response: { interested: false },
        }),
      ],
      cap({ P1: 5 }),
      opts,
    );
    expect(r.get('L2')?.blocking.map((b) => b.code)).toEqual(['DUPLICATE_PERSON_IN_JOB']);
    expect(
      r
        .get('L3')
        ?.blocking.map((b) => b.code)
        .sort(),
    ).toEqual(['COMMITMENT_CONFLICT', 'PROVIDER_NOT_ELIGIBLE', 'RESPONSE_NOT_INTERESTED'].sort());
  });

  it('raises acknowledgeable warnings', () => {
    const r = validateProposal(
      [line({ ratingAvg: 2, ratingCount: 3, fullPeriod: false, acknowledged: ['LOW_RATING'] })],
      cap({ P1: 1 }),
      opts,
    ).get('L1');
    expect(r?.blocking).toEqual([]);
    expect(r?.warnings.map((w) => [w.code, w.acknowledged])).toEqual([
      ['LOW_RATING', true],
      ['PARTIAL_AVAILABILITY', false],
    ]);
  });

  it('derives the staffing status', () => {
    expect(staffedStatus([{ required: 2, confirmed: 2 }])).toBe('STAFFED');
    expect(staffedStatus([{ required: 2, confirmed: 1 }])).toBe('PARTIALLY_STAFFED');
  });
});

describe('invitation deep links (FR-INV-03)', () => {
  const key = deriveLinkKey('pepper-pepper-pepper-pepper-pepper-01');
  const id = '6750a1b2c3d4e5f6a7b8c9d0';

  it('round-trips and rejects tampering and expiry', () => {
    const token = signInvitationLink(id, new Date(Date.now() + 60_000), key);
    expect(verifyInvitationLink(token, key)).toBe(id);
    expect(
      verifyInvitationLink(
        token.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')),
        key,
      ),
    ).toBeNull();
    expect(verifyInvitationLink(signInvitationLink(id, new Date(Date.now() - 1000), key), key)).toBeNull();
    expect(verifyInvitationLink('garbage', key)).toBeNull();
  });
});

describe('module boundaries (BR-ALC-02, ARCHITECTURE §6.4)', () => {
  it('the invitations service has no path to creating assignments', () => {
    const src = readFileSync(join(__dirname, 'invitations.service.ts'), 'utf8');
    expect(src).not.toMatch(/ASSIGNMENT_MODEL|COMMITMENT_MODEL|proposals\.service|assignments\.service/);
    expect(src).not.toMatch(/commitments\.(hold|confirm)\(/);
  });

  it('only the proposals service inserts assignments', () => {
    for (const file of ['assignments.service.ts', 'matching.service.ts', 'invitations.service.ts']) {
      const src = readFileSync(join(__dirname, file), 'utf8');
      expect(src).not.toMatch(/assignments\.(insertMany|create)\(/);
    }
    expect(readFileSync(join(__dirname, 'proposals.service.ts'), 'utf8')).toMatch(
      /assignments\.insertMany\(/,
    );
  });
});
