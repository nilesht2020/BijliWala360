import { z } from 'zod';
import { localDateSchema, objectIdSchema } from './common';
import { PROVIDER_TYPES } from './enums';
import type { Permission } from './permissions';

/* ================================================================ report catalogue (FR-RPT-01..14) */

export const REPORT_KEYS = [
  'registration-funnel',
  'registration-revenue',
  'job-fulfilment',
  'provider-utilisation',
  'attendance-summary',
  'receivables',
  'reconciliation-exceptions',
  'complaints',
  'employees',
  'clients',
  'deployment',
  'revenue-payouts',
  'advertising',
  'by-location',
] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

export const REPORT_FILTERS = [
  'dateRange',
  'company',
  'category',
  'location',
  'providerType',
  'groupBy',
] as const;
export type ReportFilterName = (typeof REPORT_FILTERS)[number];

export interface ReportDefinition {
  key: ReportKey;
  /** Requirement IDs the report covers. */
  requirements: string[];
  title: string;
  description: string;
  group: 'Providers' | 'Clients and projects' | 'Operations' | 'Finance' | 'Advertising' | 'Locations';
  filters: ReportFilterName[];
  /**
   * Permission needed on top of `report.read` (FR-DEP-03): money, reconciliation and advertising
   * figures stay hidden from roles without financial or advertising access.
   */
  extraPermission?: Permission;
}

export const REPORT_DEFINITIONS: readonly ReportDefinition[] = [
  {
    key: 'registration-funnel',
    requirements: ['FR-RPT-01'],
    title: 'Registration funnel',
    description: 'Sign-ups, completed profiles, paid, submitted and approved, by provider type.',
    group: 'Providers',
    filters: ['dateRange', 'category', 'location', 'providerType'],
  },
  {
    key: 'registration-revenue',
    requirements: ['FR-RPT-02'],
    title: 'Registration revenue',
    description: 'Registration fees collected and refunded, by plan and month.',
    group: 'Finance',
    filters: ['dateRange', 'providerType'],
    extraPermission: 'payment.read',
  },
  {
    key: 'job-fulfilment',
    requirements: ['FR-RPT-03'],
    title: 'Job fulfilment',
    description: 'Positions required against confirmed, time to staff and invitation response rate.',
    group: 'Clients and projects',
    filters: ['dateRange', 'company', 'category', 'location'],
  },
  {
    key: 'provider-utilisation',
    requirements: ['FR-RPT-04'],
    title: 'Provider utilisation and performance',
    description: 'Assignments, days worked, no-shows, rating and performance score per provider.',
    group: 'Providers',
    filters: ['dateRange', 'category', 'location', 'providerType'],
  },
  {
    key: 'attendance-summary',
    requirements: ['FR-RPT-05'],
    title: 'Attendance summary',
    description: 'Present, late, no-show and hours worked by job, site and company.',
    group: 'Operations',
    filters: ['dateRange', 'company', 'location'],
  },
  {
    key: 'receivables',
    requirements: ['FR-RPT-06'],
    title: 'Receivables and collections',
    description: 'Outstanding invoices by age, collections online and offline, and refunds, per client.',
    group: 'Finance',
    filters: ['dateRange', 'company', 'location'],
    extraPermission: 'invoice.read',
  },
  {
    key: 'reconciliation-exceptions',
    requirements: ['FR-RPT-07'],
    title: 'Reconciliation exceptions',
    description: 'Unresolved gateway and bank reconciliation differences.',
    group: 'Finance',
    filters: ['dateRange'],
    extraPermission: 'reconciliation.manage',
  },
  {
    key: 'complaints',
    requirements: ['FR-RPT-08'],
    title: 'Complaints and SLA',
    description: 'Complaints by category, open and resolved, and resolution within the SLA.',
    group: 'Operations',
    filters: ['dateRange', 'company', 'location'],
  },
  {
    key: 'employees',
    requirements: ['FR-RPT-09'],
    title: 'Employees and manpower',
    description: 'Registrations, approved employees and active manpower, by provider type.',
    group: 'Providers',
    filters: ['dateRange', 'category', 'location', 'providerType'],
  },
  {
    key: 'clients',
    requirements: ['FR-RPT-10'],
    title: 'Clients and requirements',
    description:
      'Client registrations, requirements received, quotations sent and accepted, and projects started, by month.',
    group: 'Clients and projects',
    filters: ['dateRange', 'company', 'location'],
  },
  {
    key: 'deployment',
    requirements: ['FR-RPT-11'],
    title: 'Deployment and attendance',
    description: 'People deployed, person-days present, late arrivals and no-shows, by month.',
    group: 'Operations',
    filters: ['dateRange', 'company', 'location'],
  },
  {
    key: 'revenue-payouts',
    requirements: ['FR-RPT-12'],
    title: 'Revenue and payouts',
    description: 'Invoiced, collected and outstanding, employee payouts and vendor payments, by month.',
    group: 'Finance',
    filters: ['dateRange', 'company', 'location'],
    extraPermission: 'ledger.read',
  },
  {
    key: 'advertising',
    requirements: ['FR-RPT-13'],
    title: 'Advertising revenue and campaigns',
    description: 'Advertiser campaigns with amount paid, impressions, clicks and click-through rate.',
    group: 'Advertising',
    filters: ['dateRange'],
    extraPermission: 'ad.analytics.read',
  },
  {
    key: 'by-location',
    requirements: ['FR-RPT-14'],
    title: 'Performance by state and city',
    description:
      'Technicians, vendors, clients, requirements, active projects and deployment per state, or per city within a state.',
    group: 'Locations',
    filters: ['dateRange', 'location', 'groupBy'],
  },
];

export function reportDefinition(key: string): ReportDefinition | undefined {
  return REPORT_DEFINITIONS.find((d) => d.key === key);
}

/** Common filter set (SRS §8.4: date, company, category and location). */
export const reportFilterSchema = z
  .object({
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
    companyId: objectIdSchema.optional(),
    categoryId: objectIdSchema.optional(),
    stateId: objectIdSchema.optional(),
    cityId: objectIdSchema.optional(),
    providerType: z.enum(PROVIDER_TYPES).optional(),
    groupBy: z.enum(['state', 'city']).optional(),
  })
  .strict()
  .refine((v) => !v.from || !v.to || v.to >= v.from, {
    path: ['to'],
    message: 'The end must be on or after the start',
  });
export type ReportFilter = z.infer<typeof reportFilterSchema>;

export type ReportColumnKind = 'text' | 'number' | 'money' | 'percent' | 'date';

export interface ReportColumnView {
  key: string;
  label: string;
  kind: ReportColumnKind;
}

export type ReportCell = string | number | null;

export interface ReportResult {
  key: ReportKey;
  title: string;
  generatedAt: string;
  filters: ReportFilter;
  columns: ReportColumnView[];
  rows: Array<Record<string, ReportCell>>;
  /** Sums of the number and money columns (percent columns are recalculated or left out). */
  totals?: Record<string, ReportCell>;
  /** true when the on-screen row limit cut the result; export it for every row. */
  truncated: boolean;
  /** Suggested chart: the category column and the numeric columns to plot. */
  chart?: { labelKey: string; valueKeys: string[] };
  /** Set when the result is limited to the viewer's assigned states or cities. */
  locationLimited?: boolean;
}

/* ================================================================ exports */

export const REPORT_EXPORT_FORMATS = ['CSV', 'XLSX'] as const;
export type ReportExportFormat = (typeof REPORT_EXPORT_FORMATS)[number];

export const REPORT_EXPORT_STATUSES = ['QUEUED', 'RUNNING', 'READY', 'FAILED', 'EXPIRED'] as const;
export type ReportExportStatus = (typeof REPORT_EXPORT_STATUSES)[number];

export const reportExportCreateSchema = z
  .object({
    reportKey: z.enum(REPORT_KEYS),
    format: z.enum(REPORT_EXPORT_FORMATS),
    filters: reportFilterSchema.default({}),
  })
  .strict();
export type ReportExportCreateInput = z.infer<typeof reportExportCreateSchema>;

export interface ReportExportView {
  id: string;
  reportKey: ReportKey;
  title: string;
  format: ReportExportFormat;
  filters: ReportFilter;
  status: ReportExportStatus;
  rowCount?: number;
  fileName?: string;
  error?: string;
  createdAt: string;
  completedAt?: string;
  expiresAt?: string;
}

/* ================================================================ dashboard KPI tiles */

export interface AdminKpisView {
  generatedAt: string;
  locationLimited: boolean;
  approvedTechnicians: number;
  approvedVendors: number;
  activeClients: number;
  openEnquiries: number;
  activeProjects: number;
  /** Distinct people on a confirmed or active assignment today. */
  activeManpower: number;
  /** Present today, from attendance check-ins. */
  presentToday: number;
  /** Money tiles: only with `invoice.read`. */
  outstandingPaise?: number;
  collectedThisMonthPaise?: number;
}
