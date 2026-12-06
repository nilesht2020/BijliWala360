import {
  isGeoScopable,
  isPermission,
  PERMISSIONS,
  type Permission,
  type RoleScopeInput,
  type ScopeType,
  type UserType,
} from '@bijliwala/contracts';
import type { GeoArea, ResolvedAccess, RoleScope } from '../../../core/auth/auth.types';

/** Role code that always carries every permission, including ones added after it was seeded. */
export const SUPER_ADMIN = 'SUPER_ADMIN';

export interface AssignmentLike {
  roleCode: string;
  scope: {
    type: string;
    companyId?: { toString(): string };
    vendorId?: { toString(): string };
    advertiserId?: { toString(): string };
    stateId?: { toString(): string };
    cityId?: { toString(): string };
    siteIds?: { toString(): string }[];
  };
}

export interface RoleLike {
  code: string;
  permissions: readonly string[];
}

export function scopeKeyOf(scope: RoleScopeInput): string {
  switch (scope.type) {
    case 'PLATFORM':
      return 'PLATFORM';
    case 'COMPANY':
      return `COMPANY:${scope.companyId}`;
    case 'VENDOR':
      return `VENDOR:${scope.vendorId}`;
    case 'ADVERTISER':
      return `ADVERTISER:${scope.advertiserId}`;
    case 'STATE':
      return `STATE:${scope.stateId}`;
    case 'CITY':
      return `CITY:${scope.cityId}`;
  }
}

function toRoleScope(scope: AssignmentLike['scope']): RoleScope | null {
  if (scope.type === 'PLATFORM') return { type: 'PLATFORM' };
  if (scope.type === 'COMPANY' && scope.companyId) {
    return {
      type: 'COMPANY',
      companyId: scope.companyId.toString(),
      ...(scope.siteIds?.length ? { siteIds: scope.siteIds.map((s) => s.toString()) } : {}),
    };
  }
  if (scope.type === 'VENDOR' && scope.vendorId)
    return { type: 'VENDOR', vendorId: scope.vendorId.toString() };
  if (scope.type === 'ADVERTISER' && scope.advertiserId)
    return { type: 'ADVERTISER', advertiserId: scope.advertiserId.toString() };
  if (scope.type === 'STATE' && scope.stateId) return { type: 'STATE', stateId: scope.stateId.toString() };
  if (scope.type === 'CITY' && scope.cityId) return { type: 'CITY', cityId: scope.cityId.toString() };
  return null;
}

/**
 * Pure access resolution: the union of permissions of all active role assignments, the role codes,
 * and the distinct scopes. Unknown permission strings in the DB are ignored defensively.
 *
 * STATE and CITY grants (FR-DEP-02) contribute only location-scopable permissions, each limited to
 * the granted locations; a permission also held through any other grant is unrestricted. Other
 * permissions of a location-scoped role are dropped (FR-DEP-05).
 */
export function resolveAccess(
  assignments: readonly AssignmentLike[],
  roles: readonly RoleLike[],
): ResolvedAccess {
  const byCode = new Map(roles.map((r) => [r.code, r]));
  const permissions = new Set<Permission>();
  const unrestricted = new Set<Permission>();
  const geo = new Map<Permission, GeoArea>();
  const roleCodes = new Set<string>();
  const scopes = new Map<string, RoleScope>();

  for (const a of assignments) {
    const role = byCode.get(a.roleCode);
    if (!role) continue;
    const scope = toRoleScope(a.scope);
    if (!scope) continue;
    roleCodes.add(role.code);
    scopes.set(JSON.stringify(scope), scope);
    const perms: readonly string[] = role.code === SUPER_ADMIN ? PERMISSIONS : role.permissions;
    for (const p of perms) {
      if (!isPermission(p)) continue;
      if (scope.type === 'STATE' || scope.type === 'CITY') {
        if (!isGeoScopable(p)) continue;
        permissions.add(p);
        const area = geo.get(p) ?? { stateIds: [], cityIds: [] };
        if (scope.type === 'STATE' && !area.stateIds.includes(scope.stateId))
          area.stateIds.push(scope.stateId);
        if (scope.type === 'CITY' && !area.cityIds.includes(scope.cityId)) area.cityIds.push(scope.cityId);
        geo.set(p, area);
      } else {
        permissions.add(p);
        unrestricted.add(p);
      }
    }
  }

  const limited = [...geo.entries()].filter(([p]) => !unrestricted.has(p));
  return {
    roleCodes: [...roleCodes].sort(),
    permissions,
    scopes: [...scopes.values()],
    ...(limited.length ? { geo: Object.fromEntries(limited) } : {}),
  };
}

/** Self-service roles that belong to a specific non-admin user type. */
const USER_TYPE_ROLES: Record<string, UserType> = {
  PROFESSIONAL: 'PROFESSIONAL',
  VENDOR_WORKER: 'VENDOR_WORKER',
};

/**
 * Which user types may hold a role:
 *  - PLATFORM roles are administration roles (ADMIN users), except the PROFESSIONAL role;
 *  - COMPANY roles go to COMPANY users;
 *  - VENDOR roles go to VENDOR users, except VENDOR_WORKER which goes to worker logins.
 */
export function roleAllowedForUserType(
  role: { code: string; scopeType: ScopeType },
  userType: UserType,
): boolean {
  if (role.scopeType === 'STATE' || role.scopeType === 'CITY') return false; // grant scopes, not role types
  const pinned = USER_TYPE_ROLES[role.code];
  if (pinned) return userType === pinned;
  switch (role.scopeType) {
    case 'PLATFORM':
      return userType === 'ADMIN';
    case 'COMPANY':
      return userType === 'COMPANY';
    case 'VENDOR':
      return userType === 'VENDOR';
    case 'ADVERTISER':
      return userType === 'ADVERTISER';
  }
}

/**
 * Whether a role may be granted in a scope: the scope type must equal the role's type, except that
 * administration roles (PLATFORM, other than Super Admin and the Professional role) may also be
 * limited to a STATE or a CITY.
 */
export function scopeAllowedForRole(
  role: { code: string; scopeType: ScopeType },
  scopeType: ScopeType,
): boolean {
  if (scopeType === role.scopeType) return true;
  if (scopeType !== 'STATE' && scopeType !== 'CITY') return false;
  return role.scopeType === 'PLATFORM' && role.code !== SUPER_ADMIN && !(role.code in USER_TYPE_ROLES);
}
