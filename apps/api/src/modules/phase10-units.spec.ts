import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  GEO_SCOPABLE_PERMISSIONS,
  SENSITIVE_PERMISSION_GROUPS,
  sensitiveGroupOf,
  type Permission,
} from '@bijliwala/contracts';
import type { AuthUser } from '../core/auth/auth.types';
import { GEO_SCOPED, PLATFORM_ONLY, REQUIRED_PERMISSIONS } from '../core/auth/decorators';
import { addressInAreas } from '../core/auth/geo-scope.service';
import { PermissionsGuard, isPlatformUser, isStaffUser } from '../core/auth/guards';
import { exportColumns } from './reports/reports.module';
import {
  ageingBucket,
  addDays,
  lastDayOfMonth,
  monthsBetween,
  pct,
  totalsOf,
} from './reports/reports.service';
import { resolveAccess, scopeAllowedForRole, scopeKeyOf } from './users/domain/access';

const MH = '64b000000000000000000027';
const KA = '64b000000000000000000029';
const PUNE = '64c000000000000000000001';

describe('location-scoped access (FR-DEP-02, FR-DEP-05)', () => {
  const roles = [
    { code: 'OPS_ADMIN', permissions: ['company.read', 'job.read', 'complaint.manage'] },
    { code: 'SALES_EXECUTIVE', permissions: ['company.read', 'enquiry.manage'] },
  ];

  it('limits scopable permissions to the granted states and drops the rest', () => {
    const access = resolveAccess([{ roleCode: 'OPS_ADMIN', scope: { type: 'STATE', stateId: MH } }], roles);
    expect([...access.permissions].sort()).toEqual(['company.read', 'job.read']);
    expect(access.geo).toEqual({
      'company.read': { stateIds: [MH], cityIds: [] },
      'job.read': { stateIds: [MH], cityIds: [] },
    });
    expect(access.scopes).toEqual([{ type: 'STATE', stateId: MH }]);
  });

  it('unions several locations and lets a platform-wide grant lift the limit', () => {
    const access = resolveAccess(
      [
        { roleCode: 'OPS_ADMIN', scope: { type: 'STATE', stateId: MH } },
        { roleCode: 'OPS_ADMIN', scope: { type: 'CITY', cityId: PUNE } },
        { roleCode: 'OPS_ADMIN', scope: { type: 'STATE', stateId: KA } },
        { roleCode: 'SALES_EXECUTIVE', scope: { type: 'PLATFORM' } },
      ],
      roles,
    );
    expect(access.geo?.['job.read']).toEqual({ stateIds: [MH, KA], cityIds: [PUNE] });
    expect(access.geo?.['company.read']).toBeUndefined(); // also held platform-wide
    expect(access.permissions.has('enquiry.manage')).toBe(true);
    expect(access.geo?.['enquiry.manage']).toBeUndefined();
  });

  it('allows location scopes only for administration roles other than Super Admin', () => {
    expect(scopeAllowedForRole({ code: 'OPS_ADMIN', scopeType: 'PLATFORM' }, 'STATE')).toBe(true);
    expect(scopeAllowedForRole({ code: 'OPS_ADMIN', scopeType: 'PLATFORM' }, 'CITY')).toBe(true);
    expect(scopeAllowedForRole({ code: 'SUPER_ADMIN', scopeType: 'PLATFORM' }, 'STATE')).toBe(false);
    expect(scopeAllowedForRole({ code: 'PROFESSIONAL', scopeType: 'PLATFORM' }, 'CITY')).toBe(false);
    expect(scopeAllowedForRole({ code: 'COMPANY_ADMIN', scopeType: 'COMPANY' }, 'STATE')).toBe(false);
    expect(scopeAllowedForRole({ code: 'COMPANY_ADMIN', scopeType: 'COMPANY' }, 'COMPANY')).toBe(true);
    expect(scopeKeyOf({ type: 'CITY', cityId: PUNE })).toBe(`CITY:${PUNE}`);
  });

  it('keeps location-scopable permissions to read-only and report families', () => {
    for (const p of GEO_SCOPABLE_PERMISSIONS) expect(sensitiveGroupOf(p) === 'FINANCIAL').toBe(false);
    expect(SENSITIVE_PERMISSION_GROUPS.EXPORTS).toContain('report.export');
    expect(sensitiveGroupOf('document.read')).toBe('DOCUMENTS');
  });
});

describe('PermissionsGuard with location limits', () => {
  const user = (
    geo?: AuthUser['geo'],
    scopes: AuthUser['scopes'] = [{ type: 'STATE', stateId: MH }],
  ): AuthUser => ({
    id: 'u1',
    userType: 'ADMIN',
    permVersion: 1,
    roleCodes: ['OPS_ADMIN'],
    permissions: new Set<Permission>(['company.read', 'audit.read']),
    scopes,
    ...(geo ? { geo } : {}),
  });
  const run = (u: AuthUser, meta: { perms?: Permission[]; geoScoped?: boolean; platformOnly?: boolean }) => {
    const reflector = new Reflector();
    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: unknown) => {
      if (key === REQUIRED_PERMISSIONS) return meta.perms;
      if (key === GEO_SCOPED) return meta.geoScoped;
      if (key === PLATFORM_ONLY) return meta.platformOnly;
      return undefined;
    });
    const ctx = {
      getType: () => 'http',
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => ({ user: u }) }),
    } as unknown as ExecutionContext;
    return () => new PermissionsGuard(reflector).canActivate(ctx);
  };
  const limited = { 'company.read': { stateIds: [MH], cityIds: [] } };

  it('refuses a location-limited permission on a route that does not filter by location', () => {
    expect(run(user(limited), { perms: ['company.read'] })).toThrow();
    expect(run(user(limited), { perms: ['company.read'], geoScoped: true })()).toBe(true);
  });

  it('lets location-only staff into platform routes only where they are location-filtered', () => {
    const u = user(limited);
    expect(isPlatformUser(u)).toBe(false);
    expect(isStaffUser(u)).toBe(true);
    expect(run(u, { perms: ['company.read'], platformOnly: true })).toThrow();
    expect(run(u, { perms: ['company.read'], platformOnly: true, geoScoped: true })()).toBe(true);
  });

  it('is unchanged for platform-wide permissions', () => {
    expect(
      run(user(undefined, [{ type: 'PLATFORM' }]), { perms: ['company.read'], platformOnly: true })(),
    ).toBe(true);
  });
});

describe('location filters', () => {
  it('matches an address by state or city, and every area must hold', () => {
    expect(addressInAreas(['address'], [])).toEqual({});
    const f = addressInAreas(['address'], [{ stateIds: [MH], cityIds: [] }]) as { $or: object[] };
    expect(f.$or).toHaveLength(1);
    const two = addressInAreas(
      ['address', 'currentAddress'],
      [
        { stateIds: [MH], cityIds: [] },
        { stateIds: [], cityIds: [PUNE] },
      ],
    ) as { $and: object[] };
    expect(two.$and).toHaveLength(2);
    // An empty area matches nothing.
    expect(addressInAreas(['address'], [{ stateIds: [], cityIds: [] }])).toEqual({ _id: { $exists: false } });
  });
});

describe('report helpers (FR-RPT-06, FR-RPT-10)', () => {
  it('ages invoices into the configured buckets', () => {
    const b = [30, 60, 90];
    expect(ageingBucket(undefined, '2026-12-06', b)).toBe(0);
    expect(ageingBucket('2026-12-10', '2026-12-06', b)).toBe(0);
    expect(ageingBucket('2026-12-01', '2026-12-06', b)).toBe(1);
    expect(ageingBucket('2026-10-20', '2026-12-06', b)).toBe(2);
    expect(ageingBucket('2026-09-01', '2026-12-06', b)).toBe(4);
  });

  it('walks months and dates across year ends', () => {
    expect(monthsBetween('2025-11-15', '2026-02-01')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('computes percentages and totals', () => {
    expect(pct(1, 3)).toBe(33.3);
    expect(pct(1, 0)).toBeNull();
    const cols = [
      { key: 'a', label: 'A', kind: 'text' as const },
      { key: 'n', label: 'N', kind: 'number' as const },
      { key: 'm', label: 'M', kind: 'money' as const },
      { key: 'p', label: 'P', kind: 'percent' as const },
    ];
    expect(
      totalsOf(cols, [
        { a: 'x', n: 2, m: 100, p: 50 },
        { a: 'y', n: null, m: 50, p: 10 },
      ]),
    ).toEqual({ n: 2, m: 150 });
  });

  it('exports money in rupees and leaves missing values empty', () => {
    const [money, pctCol] = exportColumns([
      { key: 'm', label: 'Collected', kind: 'money' },
      { key: 'p', label: 'Rate', kind: 'percent' },
    ]);
    expect(money!.header).toBe('Collected (₹)');
    expect(money!.value({ m: 12345 })).toBe(123.45);
    expect(pctCol!.header).toBe('Rate (%)');
    expect(pctCol!.value({ p: null })).toBe('');
  });
});
