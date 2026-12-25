import {
  BUSINESS_CONFIG,
  BUSINESS_CONFIG_KEYS,
  ERROR_CODES,
  PERMISSIONS,
  SYSTEM_ROLES,
  applyBasisPoints,
  adultDobSchema,
  categoryCreateSchema,
  employeeStatusOf,
  isAtLeastAge,
  latestDobForAge,
  localDateSchema,
  missingDeclarations,
  parseBusinessConfigValue,
} from './index';

describe('business config registry', () => {
  it.each(BUSINESS_CONFIG_KEYS)('default for %s satisfies its own schema', (key) => {
    const entry = BUSINESS_CONFIG[key];
    expect(entry.schema.safeParse(entry.defaultValue).success).toBe(true);
  });

  it('rejects matching weights that do not sum to 1', () => {
    expect(() =>
      parseBusinessConfigValue('matching.weights', {
        skill: 0.5,
        distance: 0.5,
        experience: 0.5,
        rating: 0,
        reliability: 0,
        companyHistory: 0,
        workload: 0,
      }),
    ).toThrow();
  });
});

describe('system roles', () => {
  it('only reference known permissions and have unique codes', () => {
    const codes = new Set<string>();
    for (const role of SYSTEM_ROLES) {
      expect(codes.has(role.code)).toBe(false);
      codes.add(role.code);
      for (const p of role.permissions) expect(PERMISSIONS).toContain(p);
    }
  });

  it('keeps allocation approval separate from proposing for ops admins', () => {
    const ops = SYSTEM_ROLES.find((r) => r.code === 'OPS_ADMIN');
    expect(ops?.permissions).toContain('allocation.propose');
    expect(ops?.permissions).not.toContain('allocation.approve');
  });
});

describe('error codes', () => {
  it('map to valid HTTP statuses', () => {
    for (const status of Object.values(ERROR_CODES)) {
      expect(status).toBeGreaterThanOrEqual(400);
      expect(status).toBeLessThan(600);
    }
  });
});

describe('money', () => {
  it.each([
    [10000, 1800, 1800],
    [333, 1800, 60], // 59.94 -> 60
    [25, 1800, 5], // 4.5 -> 5 (half-up)
    [0, 1800, 0],
  ])('applyBasisPoints(%i, %i) = %i', (amount, bp, expected) => {
    expect(applyBasisPoints(amount, bp)).toBe(expected);
  });

  it('rejects non-integer paise', () => {
    expect(() => applyBasisPoints(10.5, 1800)).toThrow(RangeError);
  });
});

describe('localDateSchema', () => {
  it('accepts valid and rejects invalid dates', () => {
    expect(localDateSchema.safeParse('2026-11-13').success).toBe(true);
    expect(localDateSchema.safeParse('2026-13-01').success).toBe(false);
    expect(localDateSchema.safeParse('13-11-2026').success).toBe(false);
  });
});

describe('employee wizard rules (FR-TEC-05, FR-TEC-07)', () => {
  it('maps provider statuses onto the requirement document employee statuses', () => {
    expect(employeeStatusOf({ status: 'PENDING_PAYMENT' })).toBe('SUBMITTED');
    expect(employeeStatusOf({ status: 'PENDING_VERIFICATION' })).toBe('PENDING_VERIFICATION');
    expect(employeeStatusOf({ status: 'PENDING_VERIFICATION', reviewStarted: true })).toBe('UNDER_REVIEW');
    expect(employeeStatusOf({ status: 'CHANGES_REQUESTED' })).toBe('DOCUMENTS_REQUIRED');
    expect(employeeStatusOf({ status: 'APPROVED' })).toBe('ACTIVE');
    expect(employeeStatusOf({ status: 'APPROVED', availableForWork: false })).toBe('TEMPORARILY_UNAVAILABLE');
    expect(employeeStatusOf({ status: 'APPROVED', onAssignment: true })).toBe('ON_ASSIGNMENT');
    expect(employeeStatusOf({ status: 'DEACTIVATED' })).toBe('INACTIVE');
  });

  it('asks again for a policy whose version changed', () => {
    const current = {
      TERMS: '2.0',
      PRIVACY: '1.0',
      VERIFICATION_CONSENT: '1.0',
      INFORMATION_ACCURACY: '1.0',
      EMPLOYMENT_POLICY: '1.0',
    };
    const accepted = Object.entries(current).map(([code]) => ({ code, version: '1.0' }));
    expect(missingDeclarations(accepted, current)).toEqual(['TERMS']);
    expect(missingDeclarations([], current)).toHaveLength(5);
  });
});

describe('technician minimum age', () => {
  const today = new Date(2026, 11, 17);

  it('accepts someone who turns 18 today and refuses someone a day younger', () => {
    expect(latestDobForAge(18, today)).toBe('2008-12-17');
    expect(isAtLeastAge('2008-12-17', 18, today)).toBe(true);
    expect(isAtLeastAge('2008-12-18', 18, today)).toBe(false);
  });

  it('treats a 29 Feb birthday as 18 on 1 Mar in a non-leap year', () => {
    expect(latestDobForAge(18, new Date(2028, 1, 29))).toBe('2010-03-01');
  });

  it('refuses an under-18 or future date of birth with a clear message', () => {
    const res = adultDobSchema.safeParse('2030-01-01');
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.message).toBe('You must be at least 18 years old to register');
    expect(adultDobSchema.safeParse('1990-05-01').success).toBe(true);
  });
});

describe('service category image', () => {
  const parse = (imageUrl: string) => categoryCreateSchema.safeParse({ name: 'Solar', imageUrl }).success;

  it('accepts an image on this site or a full web address, and nothing else', () => {
    expect(parse('/api/v1/public/cms/media/65f000000000000000000001')).toBe(true);
    expect(parse('/images/services/hvac.webp')).toBe(true);
    expect(parse('https://cdn.example.com/solar.webp')).toBe(true);
    expect(parse('//evil.example.com/x.png')).toBe(false);
    expect(parse('solar.webp')).toBe(false);
  });
});
