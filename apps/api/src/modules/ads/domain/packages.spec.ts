import { Types } from 'mongoose';
import type { AdPackageSnapshotDoc } from '../schemas';
import { packageAvailableOn, packageMismatchError, placementsOutsidePackage } from './packages';

const snapshot: AdPackageSnapshotDoc = {
  packageId: new Types.ObjectId(),
  code: 'PKG-0001',
  name: 'Home monthly',
  pricingModel: 'FIXED_MONTHLY',
  placementIds: ['AD_HOME_TOP', 'AD_HOME_MIDDLE'],
  pricePaise: 1_000_000,
  gstRateBp: 1800,
};

describe('package placement coverage', () => {
  it('allows any placement when the campaign has no package', () => {
    expect(placementsOutsidePackage(null, ['AD_FOOTER'])).toEqual([]);
    expect(placementsOutsidePackage(undefined, ['AD_FOOTER'])).toEqual([]);
  });

  it('lists each uncovered placement once', () => {
    expect(placementsOutsidePackage(snapshot, ['AD_HOME_TOP'])).toEqual([]);
    expect(placementsOutsidePackage(snapshot, ['AD_HOME_TOP', 'AD_FOOTER', 'AD_FOOTER'])).toEqual([
      'AD_FOOTER',
    ]);
  });

  it('explains the mismatch with a 422 code', () => {
    const err = packageMismatchError('Home monthly', ['AD_FOOTER']);
    expect(err.code).toBe('AD_PLACEMENT_NOT_IN_PACKAGE');
    expect(err.message).toContain('AD_FOOTER');
  });
});

describe('package availability', () => {
  const pkg = { status: 'ACTIVE', effectiveFrom: '2026-12-01', effectiveTo: '2026-12-31' } as const;

  it('is on sale inside its validity window, inclusive', () => {
    expect(packageAvailableOn(pkg, '2026-12-01')).toBe(true);
    expect(packageAvailableOn(pkg, '2026-12-31')).toBe(true);
    expect(packageAvailableOn(pkg, '2026-11-30')).toBe(false);
    expect(packageAvailableOn(pkg, '2027-01-01')).toBe(false);
  });

  it('has no end when effectiveTo is missing, and is never on sale when switched off', () => {
    expect(packageAvailableOn({ status: 'ACTIVE', effectiveFrom: '2026-12-01' }, '2030-01-01')).toBe(true);
    expect(packageAvailableOn({ ...pkg, status: 'INACTIVE' }, '2026-12-10')).toBe(false);
  });
});
