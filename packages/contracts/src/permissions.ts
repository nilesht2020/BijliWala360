/** Permission catalogue (API.md §2). Roles are DB-configurable bundles of these codes. */
export const PERMISSIONS = [
  // users & rbac
  'user.read',
  'user.manage',
  'role.manage',
  'session.revoke',
  // config & audit
  'config.read',
  'config.manage',
  'audit.read',
  'template.manage',
  // catalogue
  'category.manage',
  'skill.manage',
  'doctype.manage',
  'plan.manage',
  // providers
  'provider.read',
  'registration.verify',
  'registration.waive',
  'provider.suspend',
  'identity.resolve',
  'profile.self',
  'vendor.manage',
  'worker.manage',
  // documents
  'document.upload',
  'document.read',
  'document.verify',
  // companies
  'company.read',
  'company.activate',
  'company.manage',
  'company.users.manage',
  'site.manage',
  // demand
  'enquiry.create',
  'enquiry.manage',
  'quotation.manage',
  'quotation.decide',
  // jobs & allocation
  'job.read',
  'job.manage',
  'matching.run',
  'matching.override',
  'invitation.send',
  'invitation.respond',
  'allocation.propose',
  'allocation.approve',
  'assignment.read',
  'assignment.manage',
  'assignment.request_change',
  'allocation.override_offer',
  // work orders (v2)
  'work_order.read',
  'work_order.manage',
  'work_order.sign',
  // execution
  'attendance.mark',
  'attendance.proxy',
  'attendance.review',
  'attendance.correct',
  'complaint.create',
  'complaint.manage',
  'rating.create',
  // finance
  'invoice.read',
  'invoice.manage',
  'payment.create',
  'payment.record_offline',
  'payment.verify',
  'payment.read',
  'refund.request',
  'refund.approve',
  'reconciliation.manage',
  'ledger.read',
  // payroll (v2)
  'payroll.read',
  'payroll.prepare',
  'payroll.approve',
  'payroll.pay',
  // reports
  'report.read',
  'report.export',
  // advertisement management (docs/ad-management)
  'ad.read',
  'ad.manage',
  'ad.approve',
  'ad.publish',
  'ad.campaign.manage',
  'ad.placement.manage',
  'ad.analytics.read',
  'ad.analytics.export',
  'ad.settings.manage',
  'ad.package.manage',
  // advertiser marketplace (SRS §17, Phase 8b): staff side
  'advertiser.read',
  'advertiser.review',
  // advertiser marketplace: advertiser side
  'advertiser.manage',
  'advertiser.campaign.manage',
  'advertiser.billing',
  // geography masters and website CMS (v2, Phase 9)
  'geo.manage',
  'cms.manage',
  'cms.publish',
  // departments (v2, Phase 10)
  'department.manage',
  // DPDP data requests (Phase 11)
  'privacy.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

/**
 * Permissions that may be held through a STATE or CITY scoped grant (FR-DEP-02). Every admin route
 * that requires one of them filters its records by the holder's locations (`@GeoScoped()`); any
 * other permission in a location-scoped role is ignored, so a location-scoped admin can never reach
 * records or settings outside their area (FR-DEP-05).
 */
export const GEO_SCOPABLE_PERMISSIONS = [
  'provider.read',
  'company.read',
  'enquiry.manage',
  'job.read',
  'work_order.read',
  'report.read',
  'report.export',
] as const satisfies readonly Permission[];

export function isGeoScopable(p: string): boolean {
  return (GEO_SCOPABLE_PERMISSIONS as readonly string[]).includes(p);
}

/**
 * Sensitive permission families (FR-DEP-03). Each is a separate permission, so a role can be given
 * operational rights without money, documents or bulk data leaving the system.
 */
export const SENSITIVE_PERMISSION_GROUPS = {
  FINANCIAL: [
    'invoice.read',
    'invoice.manage',
    'payment.read',
    'payment.record_offline',
    'payment.verify',
    'refund.request',
    'refund.approve',
    'reconciliation.manage',
    'ledger.read',
    'payroll.read',
    'payroll.prepare',
    'payroll.approve',
    'payroll.pay',
  ],
  DOCUMENTS: ['document.read', 'document.verify'],
  EXPORTS: ['report.export', 'ad.analytics.export'],
} as const satisfies Record<string, readonly Permission[]>;
export type SensitiveGroup = keyof typeof SENSITIVE_PERMISSION_GROUPS;

export function sensitiveGroupOf(p: string): SensitiveGroup | undefined {
  return (Object.keys(SENSITIVE_PERMISSION_GROUPS) as SensitiveGroup[]).find((g) =>
    (SENSITIVE_PERMISSION_GROUPS[g] as readonly string[]).includes(p),
  );
}
