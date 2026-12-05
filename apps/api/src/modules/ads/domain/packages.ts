import { DomainError } from '../../../core/errors/domain-error';
import type { AdPackageDoc, AdPackageSnapshotDoc } from '../schemas';

/**
 * Placements (of `placementIds`) that a campaign's package does not cover. Empty when the
 * campaign has no package: without a package any placement is allowed.
 */
export function placementsOutsidePackage(
  snapshot: AdPackageSnapshotDoc | null | undefined,
  placementIds: readonly string[],
): string[] {
  if (!snapshot) return [];
  const covered = new Set<string>(snapshot.placementIds);
  return [...new Set(placementIds)].filter((p) => !covered.has(p));
}

export function packageMismatchError(packageName: string, outside: string[]): DomainError {
  return new DomainError(
    'AD_PLACEMENT_NOT_IN_PACKAGE',
    `Package ${packageName} does not cover ${outside.join(', ')}.`,
    [{ field: 'placementIds' }],
  );
}

/** True when the package can be sold for a campaign starting on `startDate` (dates are `YYYY-MM-DD`). */
export function packageAvailableOn(
  p: Pick<AdPackageDoc, 'status' | 'effectiveFrom' | 'effectiveTo'>,
  startDate: string,
): boolean {
  return (
    p.status === 'ACTIVE' && p.effectiveFrom <= startDate && (!p.effectiveTo || p.effectiveTo >= startDate)
  );
}
