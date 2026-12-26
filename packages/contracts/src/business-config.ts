import { z } from 'zod';
import { COMPLAINT_SEVERITIES, NOTIFICATION_CHANNELS, OFFLINE_METHODS } from './enums';

/**
 * Typed registry of business configuration (SRS FR-CFG-01, ARCHITECTURE §6.9).
 * Every key has a schema, a default and a group used to render the admin settings page.
 * Nothing in this list may be hard-coded elsewhere in the code base.
 */
const def = <S extends z.ZodTypeAny>(
  group: string,
  description: string,
  schema: S,
  defaultValue: z.infer<S>,
) => ({
  group,
  description,
  schema,
  defaultValue,
});

const matchingWeightsSchema = z
  .object({
    skill: z.number().min(0).max(1),
    distance: z.number().min(0).max(1),
    experience: z.number().min(0).max(1),
    rating: z.number().min(0).max(1),
    reliability: z.number().min(0).max(1),
    companyHistory: z.number().min(0).max(1),
    workload: z.number().min(0).max(1),
  })
  .refine((w) => Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 1) < 1e-6, 'Weights must sum to 1');

export const BUSINESS_CONFIG = {
  'otp.ttlSeconds': def('Authentication', 'OTP validity in seconds', z.number().int().min(60).max(900), 300),
  'otp.maxAttempts': def(
    'Authentication',
    'Maximum verification attempts per OTP',
    z.number().int().min(1).max(10),
    5,
  ),
  'otp.resendCooldownSeconds': def(
    'Authentication',
    'Minimum seconds between OTP sends',
    z.number().int().min(10).max(300),
    30,
  ),
  'otp.maxSendsPerWindow': def(
    'Authentication',
    'OTP sends allowed per number per window',
    z.number().int().min(1).max(20),
    3,
  ),
  'otp.sendWindowMinutes': def(
    'Authentication',
    'Window for OTP send limit (minutes)',
    z.number().int().min(1).max(1440),
    15,
  ),
  'auth.maxFailedLogins': def(
    'Authentication',
    'Failed logins before temporary lockout',
    z.number().int().min(3).max(20),
    5,
  ),
  'auth.lockoutMinutes': def(
    'Authentication',
    'Lockout duration (minutes)',
    z.number().int().min(1).max(1440),
    15,
  ),

  'invitation.responseWindowHours': def(
    'Allocation',
    'Default invitation response deadline (hours)',
    z.number().int().min(1).max(168),
    24,
  ),
  'allocation.requireSeparateApprover': def(
    'Allocation',
    'Proposal creator may not approve own proposal',
    z.boolean(),
    true,
  ),
  'matching.weights': def('Allocation', 'Matching score weights (must sum to 1)', matchingWeightsSchema, {
    skill: 0.25,
    distance: 0.2,
    experience: 0.15,
    rating: 0.15,
    reliability: 0.15,
    companyHistory: 0.05,
    workload: 0.05,
  }),
  'matching.maxRadiusKm': def(
    'Allocation',
    'Hard upper bound for matching radius (km)',
    z.number().min(1).max(500),
    50,
  ),
  'matching.overridableRules': def(
    'Allocation',
    'Hard-filter rules that may be overridden with justification',
    z.array(z.enum(['DISTANCE', 'EXPERIENCE', 'CATEGORY'])),
    ['DISTANCE'],
  ),

  'workOrder.prefix': def(
    'Allocation',
    'Work order number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'WO',
  ),
  'proposal.prefix': def(
    'Allocation',
    'Allocation proposal number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'AP',
  ),
  'assignment.prefix': def(
    'Allocation',
    'Assignment number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'ASG',
  ),
  'matching.maxCandidates': def(
    'Allocation',
    'Most candidates scanned per match run (nearest first)',
    z.number().int().min(10).max(2000),
    300,
  ),
  'allocation.lowRatingThreshold': def(
    'Allocation',
    'Ratings below this (out of 5) raise a LOW_RATING warning on proposal lines',
    z.number().min(0).max(5),
    3.5,
  ),
  'assignment.revealMobileToCompany': def(
    'Allocation',
    "Show the assigned person's mobile number to the company after confirmation (FR-ASG-03)",
    z.boolean(),
    false,
  ),
  'assignment.revealSiteContactToProvider': def(
    'Allocation',
    "Show the site contact's mobile number to the assigned provider (FR-ASG-03)",
    z.boolean(),
    true,
  ),

  'payment.prefix': def(
    'Finance',
    'Business payment number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'PAY',
  ),
  'reconciliation.prefix': def(
    'Finance',
    'Reconciliation run number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'REC',
  ),
  'payroll.prefix': def(
    'Payroll',
    'Payroll run number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'PR',
  ),
  'invoice.reminderDaysBeforeDue': def(
    'Finance',
    'Days before the due date on which a payment reminder is sent (FR-BIL-03)',
    z.array(z.number().int().min(0).max(60)).max(5),
    [3],
  ),
  'invoice.reminderEveryDaysOverdue': def(
    'Finance',
    'Repeat the reminder this many days apart once an invoice is overdue (0 = never)',
    z.number().int().min(0).max(60),
    7,
  ),
  'billing.monthDays': def(
    'Finance',
    'Billable days in a month, to bill monthly rates per attended day',
    z.number().int().min(20).max(31),
    26,
  ),
  'billing.overtimeMultiplierBp': def(
    'Finance',
    'Overtime billing rate as basis points of the hourly rate (10000 = 1x, 0 = overtime not billed)',
    z.number().int().min(0).max(30000),
    10000,
  ),
  'reconciliation.dateToleranceDays': def(
    'Finance',
    'Days a bank line may differ from the payment date and still auto-match',
    z.number().int().min(0).max(15),
    3,
  ),
  'payroll.monthDays': def(
    'Payroll',
    'Working days in a month, to pay monthly wages per attended day',
    z.number().int().min(20).max(31),
    26,
  ),
  'payroll.overtimeMultiplierBp': def(
    'Payroll',
    'Overtime pay as basis points of the hourly wage (15000 = 1.5x)',
    z.number().int().min(0).max(30000),
    15000,
  ),
  'payroll.components': def(
    'Payroll',
    'Allowances and deductions applied to every payroll line',
    z
      .array(
        z
          .object({
            code: z.string().regex(/^[A-Z][A-Z0-9_]{1,19}$/),
            name: z.string().min(2).max(60),
            kind: z.enum(['ALLOWANCE', 'DEDUCTION']),
            basis: z.enum(['PER_DAY_PAISE', 'PERCENT_OF_WAGE_BP']),
            value: z.number().int().min(0).max(10_000_000),
          })
          .strict(),
      )
      .max(20),
    [],
  ),
  'tax.supplier': def(
    'Tax & billing',
    'Supplier details printed on quotations and invoices; the state code decides CGST+SGST or IGST',
    z.object({
      legalName: z.string().min(2).max(150),
      gstin: z
        .string()
        .regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])?$/, 'Enter a valid GSTIN or leave it empty'),
      stateCode: z.string().regex(/^\d{2}$/),
      address: z.string().min(2).max(300),
    }),
    { legalName: 'Bijli Wala Services Pvt Ltd', gstin: '', stateCode: '27', address: 'Pune, Maharashtra' },
  ),
  'tax.defaultGstRateBp': def(
    'Tax & billing',
    'Default GST rate for service lines (basis points, 1800 = 18%)',
    z.number().int().min(0).max(2800),
    1800,
  ),
  'tax.defaultSacCode': def(
    'Tax & billing',
    'Default SAC code for manpower services',
    z.string().regex(/^\d{4,8}$/),
    '998519',
  ),
  'quotation.defaultValidityDays': def(
    'Demand',
    'Days a new quotation stays valid',
    z.number().int().min(1).max(90),
    15,
  ),
  'quotation.prefix': def(
    'Demand',
    'Quotation number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'QT',
  ),
  'enquiry.prefix': def(
    'Demand',
    'Enquiry number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'ENQ',
  ),
  'job.prefix': def(
    'Demand',
    'Job number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'JOB',
  ),

  'employee.prefix': def(
    'Registration',
    'Employee ID prefix, issued when a technician first submits (FR-TEC-06)',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'BWE',
  ),
  'policy.versions': def(
    'Registration',
    'Current version of each policy the employee declaration accepts (FR-TEC-05). Raising a version asks for a fresh acceptance.',
    z
      .object({
        TERMS: z.string().min(1).max(20),
        PRIVACY: z.string().min(1).max(20),
        VERIFICATION_CONSENT: z.string().min(1).max(20),
        INFORMATION_ACCURACY: z.string().min(1).max(20),
        EMPLOYMENT_POLICY: z.string().min(1).max(20),
      })
      .strict(),
    {
      TERMS: '1.0',
      PRIVACY: '1.0',
      VERIFICATION_CONSENT: '1.0',
      INFORMATION_ACCURACY: '1.0',
      EMPLOYMENT_POLICY: '1.0',
    },
  ),

  'attendance.geofenceMeters': def(
    'Attendance',
    'Default geofence radius around a site (m)',
    z.number().int().min(25).max(5000),
    200,
  ),
  'attendance.noShowGraceMinutes': def(
    'Attendance',
    'Minutes after shift start before a no-show alert',
    z.number().int().min(5).max(240),
    30,
  ),

  'attendance.lateAfterMinutes': def(
    'Attendance',
    'Minutes after shift start after which a check-in counts as late',
    z.number().int().min(0).max(240),
    15,
  ),
  'attendance.siteCodeRotateSeconds': def(
    'Attendance',
    'How often the QR site code changes (seconds)',
    z.number().int().min(30).max(3600),
    120,
  ),
  'attendance.checkOutWindowHours': def(
    'Attendance',
    'Hours after check-in during which check-out is accepted',
    z.number().int().min(1).max(36),
    20,
  ),
  'complaint.prefix': def(
    'Complaints',
    'Complaint number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'CMP',
  ),
  'performance.weights': def(
    'Complaints',
    'Performance score weights (rating, attendance, no-shows, valid complaints, cancellations; must sum to 1)',
    z
      .object({
        rating: z.number().min(0).max(1),
        attendance: z.number().min(0).max(1),
        noShows: z.number().min(0).max(1),
        complaints: z.number().min(0).max(1),
        cancellations: z.number().min(0).max(1),
      })
      .refine(
        (w) => Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 1) < 1e-6,
        'Weights must sum to 1',
      ),
    { rating: 0.35, attendance: 0.3, noShows: 0.15, complaints: 0.1, cancellations: 0.1 },
  ),
  'complaint.slaHours': def(
    'Complaints',
    'Resolution SLA per severity (hours)',
    z.record(z.enum(COMPLAINT_SEVERITIES), z.number().int().min(1).max(720)),
    { LOW: 120, MEDIUM: 72, HIGH: 24, CRITICAL: 4 },
  ),

  'payment.offlineMethodsEnabled': def(
    'Finance',
    'Offline payment methods accepted',
    z.array(z.enum(OFFLINE_METHODS)).min(1),
    ['BANK_TRANSFER', 'NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'UPI_DIRECT', 'OTHER'],
  ),
  'payment.stuckAfterMinutes': def(
    'Finance',
    'Minutes before an unconfirmed online payment is polled',
    z.number().int().min(5).max(1440),
    20,
  ),
  'refund.secondApprovalThresholdPaise': def(
    'Finance',
    'Refunds above this amount need a second approver (paise)',
    z.number().int().min(0),
    1_000_000,
  ),
  'invoice.prefix': def(
    'Finance',
    'Invoice number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'SC',
  ),
  'creditNote.prefix': def(
    'Finance',
    'Credit-note number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'SCCN',
  ),

  'notification.channelPriority': def(
    'Notifications',
    'Channel fallback order for transactional messages',
    z.array(z.enum(NOTIFICATION_CHANNELS)).min(1),
    ['WHATSAPP', 'SMS', 'IN_APP'],
  ),
  'notification.quietHours': def(
    'Notifications',
    'Quiet hours (site-local minutes) for non-urgent messages',
    z.object({
      enabled: z.boolean(),
      startMin: z.number().int().min(0).max(1439),
      endMin: z.number().int().min(0).max(1439),
    }),
    { enabled: true, startMin: 21 * 60, endMin: 8 * 60 },
  ),
  'notification.dutyReminderHour': def(
    'Notifications',
    'Hour (IST, 0–23) from which technicians are reminded of the next day duty; set it before quiet hours',
    z.number().int().min(0).max(23),
    18,
  ),
  'notification.webPushEnabled': def(
    'Notifications',
    'Send browser push notifications to users who allowed them (needs VAPID keys in the environment)',
    z.boolean(),
    true,
  ),

  'documents.downloadUrlTtlSeconds': def(
    'Documents',
    'Presigned download URL validity (s)',
    z.number().int().min(15).max(600),
    60,
  ),
  'documents.uploadUrlTtlSeconds': def(
    'Documents',
    'Presigned upload URL validity (s)',
    z.number().int().min(60).max(3600),
    300,
  ),

  'ads.approvalRequired': def(
    'Advertising',
    'New and materially edited ads need approval before they can go live',
    z.boolean(),
    true,
  ),
  'ads.maxCreativeBytes': def(
    'Advertising',
    'Largest creative image accepted (bytes)',
    z
      .number()
      .int()
      .min(50 * 1024)
      .max(10 * 1024 * 1024),
    2 * 1024 * 1024,
  ),
  'ads.maxCreativeDimension': def(
    'Advertising',
    'Largest creative width or height accepted (pixels)',
    z.number().int().min(200).max(8000),
    4000,
  ),
  'ads.eventRetentionDays': def(
    'Advertising',
    'Days raw impression and click events are kept (daily totals are kept permanently)',
    z.number().int().min(7).max(730),
    90,
  ),
  'ads.clickDedupeSeconds': def(
    'Advertising',
    'Repeat clicks on the same served ad within this window count once',
    z.number().int().min(0).max(3600),
    30,
  ),
  'ads.repeatClickMinutes': def(
    'Advertising',
    'Repeat clicks on the same ad from one internet connection within this many minutes count once (0 = no limit)',
    z.number().int().min(0).max(1440),
    30,
  ),
  'ads.maxViewsPerVisitorPerHour': def(
    'Advertising',
    'Most views counted per hour in one placement from one internet connection (0 = no limit)',
    z.number().int().min(0).max(10000),
    20,
  ),
  'ads.frequencyCapPerDay': def(
    'Advertising',
    'Maximum times one browser sees the same ad per day (0 = no cap)',
    z.number().int().min(0).max(100),
    0,
  ),
  'ads.tokenTtlSeconds': def(
    'Advertising',
    'How long impression and click tokens stay valid (s)',
    z.number().int().min(60).max(86400),
    1800,
  ),
  'ads.adPrefix': def(
    'Advertising',
    'Advertisement number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'AD',
  ),
  'ads.campaignPrefix': def(
    'Advertising',
    'Ad campaign number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'CMP',
  ),
  'ads.packagePrefix': def(
    'Advertising',
    'Ad package code prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'PKG',
  ),
  'ads.marketplace.paymentHoldHours': def(
    'Advertising',
    'Hours an approved advertiser campaign keeps its placement days reserved while waiting for payment',
    z.number().int().min(1).max(720),
    72,
  ),
  'ads.marketplace.minLeadDays': def(
    'Advertising',
    'Earliest start for an advertiser campaign, in days from submission (0 = today)',
    z.number().int().min(0).max(60),
    1,
  ),
  'ads.marketplace.maxDurationDays': def(
    'Advertising',
    'Longest advertiser campaign, in days',
    z.number().int().min(1).max(366),
    180,
  ),
  'ads.marketplace.defaultDailyCapacity': def(
    'Advertising',
    'Advertiser bookings per placement per day for placements whose capacity has not been set',
    z.number().int().min(0).max(50),
    3,
  ),
  'ads.marketplace.sacCode': def(
    'Advertising',
    'SAC code printed on advertising invoices',
    z.string().regex(/^\d{4,8}$/),
    '998363',
  ),
  'ads.marketplace.advertiserPrefix': def(
    'Advertising',
    'Advertiser number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'ADV',
  ),
  'ads.marketplace.campaignPrefix': def(
    'Advertising',
    'Advertiser campaign number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'ACM',
  ),
  'ads.marketplace.paymentPrefix': def(
    'Advertising',
    'Advertiser payment number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'ADP',
  ),
  'ads.marketplace.invoicePrefix': def(
    'Advertising',
    'Advertising invoice number prefix (a separate GST series)',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'ADI',
  ),

  // website and CMS (Phase 9, SRS §18.4)
  'site.contact': def(
    'Website',
    'Contact details shown on the public site (header, footer, Contact Us)',
    z
      .object({
        phone: z.string().max(30),
        email: z.string().max(120),
        whatsapp: z.string().max(30),
        address: z.string().max(300),
        hours: z.string().max(120),
      })
      .strict(),
    {
      phone: '+91 20 0000 0000',
      email: 'support@bijliwala.in',
      whatsapp: '+91 90000 00000',
      address: 'Pune, Maharashtra, India',
      hours: 'Mon–Sat, 9:00–19:00 IST',
    },
  ),
  'site.appLinks': def(
    'Website',
    'Mobile app download links in the footer (empty: the button shows without a store page)',
    z
      .object({
        appStore: z.union([
          z.literal(''),
          z
            .string()
            .url()
            .regex(/^https:\/\//),
        ]),
        playStore: z.union([
          z.literal(''),
          z
            .string()
            .url()
            .regex(/^https:\/\//),
        ]),
      })
      .strict(),
    { appStore: '', playStore: '' },
  ),
  'site.social': def(
    'Website',
    'Social media links in the footer',
    z
      .array(
        z
          .object({
            label: z.string().min(1).max(40),
            href: z
              .string()
              .url()
              .regex(/^https:\/\//),
          })
          .strict(),
      )
      .max(10),
    [],
  ),
  'site.seo': def(
    'Website',
    'SEO defaults: title suffix and the description used when a page has none',
    z.object({ titleSuffix: z.string().max(60), description: z.string().max(170) }).strict(),
    {
      titleSuffix: ' | BijliWala360',
      description:
        'Verified electricians, plumbers, HVAC and civil technicians for businesses across India, on demand.',
    },
  ),
  'site.publicBaseUrl': def(
    'Website',
    'Public site address used in the sitemap, canonical links and share images (https, no trailing slash)',
    z
      .string()
      .url()
      .regex(/^https?:\/\/[^/]+$/, 'Use the site origin only, e.g. https://www.bijliwala.in'),
    'https://www.bijliwala.in',
  ),
  'cms.maxMediaBytes': def(
    'Website',
    'Largest image the CMS accepts, in bytes',
    z
      .number()
      .int()
      .min(50 * 1024)
      .max(20 * 1024 * 1024),
    3 * 1024 * 1024,
  ),
  'cms.maxMediaDimension': def(
    'Website',
    'Largest CMS image width or height, in pixels',
    z.number().int().min(200).max(10000),
    4000,
  ),
  'report.maxRows': def(
    'Reports',
    'Most rows a report shows on screen; larger results must be exported',
    z.number().int().min(100).max(10000),
    2000,
  ),
  'report.exportMaxRows': def(
    'Reports',
    'Most rows in one CSV or XLSX export',
    z.number().int().min(1000).max(500000),
    100000,
  ),
  'report.exportRetentionDays': def(
    'Reports',
    'Days a finished export file can be downloaded before it is deleted',
    z.number().int().min(1).max(90),
    7,
  ),
  'report.receivablesAgeingBucketsDays': def(
    'Reports',
    'Upper bounds (days past due) of the receivables ageing buckets',
    z.array(z.number().int().min(1).max(3650)).min(1).max(8),
    [30, 60, 90],
  ),

  // privacy (DPDP Act 2023, SRS §10.4, Phase 11)
  'privacy.requestPrefix': def(
    'Privacy',
    'Data request number prefix',
    z
      .string()
      .min(1)
      .max(10)
      .regex(/^[A-Z0-9-]+$/),
    'DPR',
  ),
  'privacy.responseDays': def(
    'Privacy',
    'Days staff have to act on an erasure request (shown as its due date)',
    z.number().int().min(1).max(90),
    30,
  ),
  'privacy.grievanceEmail': def(
    'Privacy',
    'Grievance officer email shown on the privacy page (DPDP Act section 13)',
    z.string().email().max(120),
    'grievance@bijliwala.in',
  ),
} as const;

export type BusinessConfigKey = keyof typeof BUSINESS_CONFIG;
export type BusinessConfigValue<K extends BusinessConfigKey> = z.infer<(typeof BUSINESS_CONFIG)[K]['schema']>;
export type MatchingWeights = BusinessConfigValue<'matching.weights'>;

export const BUSINESS_CONFIG_KEYS = Object.keys(BUSINESS_CONFIG) as BusinessConfigKey[];

export function isBusinessConfigKey(key: string): key is BusinessConfigKey {
  return Object.prototype.hasOwnProperty.call(BUSINESS_CONFIG, key);
}

export function parseBusinessConfigValue<K extends BusinessConfigKey>(
  key: K,
  value: unknown,
): BusinessConfigValue<K> {
  return BUSINESS_CONFIG[key].schema.parse(value) as BusinessConfigValue<K>;
}
