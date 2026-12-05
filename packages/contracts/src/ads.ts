import { z } from 'zod';
import type { Permission } from './permissions';
import {
  localDateSchema,
  minuteOfDaySchema,
  objectIdSchema,
  paginationQuerySchema,
  paiseSchema,
} from './common';
import { applyBasisPoints } from './money';

/**
 * Advertisement Management Module (docs/ad-management). Admin-managed ads shown on the public site.
 * Shared by the API (validation, persistence) and the web app (forms, rendering).
 */

/* ================================================================ enums */

export const AD_TYPES = ['IMAGE_BANNER', 'NATIVE', 'VIDEO'] as const;
export type AdType = (typeof AD_TYPES)[number];
/** Types that can be created today. VIDEO is reserved for a later release. */
export const SUPPORTED_AD_TYPES = ['IMAGE_BANNER', 'NATIVE'] as const satisfies readonly AdType[];
export type SupportedAdType = (typeof SUPPORTED_AD_TYPES)[number];

export const AD_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'ACTIVE',
  'PAUSED',
  'EXPIRED',
  'REJECTED',
] as const;
export type AdStatus = (typeof AD_STATUSES)[number];

export const AD_APPROVAL_STATUSES = ['NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED'] as const;
export type AdApprovalStatus = (typeof AD_APPROVAL_STATUSES)[number];

/** Actions accepted by PATCH /admin/ads/:id/status. */
export const AD_STATUS_ACTIONS = ['submit', 'approve', 'reject', 'activate', 'pause', 'resume'] as const;
export type AdStatusAction = (typeof AD_STATUS_ACTIONS)[number];

/**
 * Permission each status action needs (enforced by the API; the web app uses it to show buttons).
 * Approving is separate from publishing so the Advertising Admin cannot approve their own ads.
 */
export const AD_STATUS_ACTION_PERMISSIONS: Readonly<Record<AdStatusAction, Permission>> = {
  submit: 'ad.manage',
  approve: 'ad.approve',
  reject: 'ad.approve',
  activate: 'ad.publish',
  pause: 'ad.publish',
  resume: 'ad.publish',
};

/** Permissions that change advertising data. An analyst role must hold none of them. */
export const AD_WRITE_PERMISSIONS = [
  'ad.manage',
  'ad.approve',
  'ad.publish',
  'ad.campaign.manage',
  'ad.placement.manage',
  'ad.settings.manage',
  'ad.package.manage',
] as const satisfies readonly Permission[];

export const AD_DEVICES = ['MOBILE', 'TABLET', 'DESKTOP'] as const;
export type AdDevice = (typeof AD_DEVICES)[number];

export const AD_ROTATION_STRATEGIES = ['PRIORITY', 'ROUND_ROBIN', 'RANDOM'] as const;
export type AdRotationStrategy = (typeof AD_ROTATION_STRATEGIES)[number];

export const AD_PLACEMENT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type AdPlacementStatus = (typeof AD_PLACEMENT_STATUSES)[number];

export const AD_CAMPAIGN_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'ENDED'] as const;
export type AdCampaignStatus = (typeof AD_CAMPAIGN_STATUSES)[number];

export const AD_EVENT_TYPES = ['IMPRESSION', 'CLICK'] as const;
export type AdEventType = (typeof AD_EVENT_TYPES)[number];

export const AD_ASSET_STATUSES = ['PENDING_UPLOAD', 'CHECKING', 'READY', 'REJECTED', 'ORPHANED'] as const;
export type AdAssetStatus = (typeof AD_ASSET_STATUSES)[number];

/** Creative file types accepted for upload (checked again by magic bytes on the server). */
export const AD_CREATIVE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export type AdCreativeMimeType = (typeof AD_CREATIVE_MIME_TYPES)[number];

/**
 * Page identifiers the <Advertisement> component reports. Targeting rules match against these,
 * so they are a closed list rather than raw URLs (no personal data, stable over URL changes).
 */
export const AD_PAGES = ['home', 'category', 'request-a-quote', 'become-a-provider', 'other'] as const;
export type AdPage = (typeof AD_PAGES)[number];

/* ================================================================ placement registry */

/**
 * Placements are fixed by the frontend integration points (docs/ad-management/placement-integration.md).
 * Admins configure them but cannot invent new locations. Adding an ID here also needs a slot in the UI.
 */
export const AD_PLACEMENT_IDS = [
  'AD_HOME_TOP',
  'AD_HOME_MIDDLE',
  'AD_HOME_BOTTOM',
  'AD_CATEGORY_TOP',
  'AD_CATEGORY_SIDEBAR',
  'AD_FOOTER',
  'AD_MOBILE_STICKY',
] as const;
export type AdPlacementId = (typeof AD_PLACEMENT_IDS)[number];

export interface AdPlacementDefinition {
  placementId: AdPlacementId;
  name: string;
  description: string;
  /** Where the slot is rendered (shown to admins). */
  location: string;
  /** Pages on which the slot exists. */
  pages: readonly AdPage[];
  /** Recommended creative size in CSS pixels; also the reserved box (prevents layout shift). */
  recommendedSize: { width: number; height: number };
  /** Defaults applied when the placement is first seeded; admins may change them later. */
  defaults: {
    allowedFormats: readonly SupportedAdType[];
    supportedDevices: readonly AdDevice[];
    maxAds: number;
    rotationStrategy: AdRotationStrategy;
  };
}

const ALL_DEVICES = AD_DEVICES;

export const AD_PLACEMENT_REGISTRY: readonly AdPlacementDefinition[] = [
  {
    placementId: 'AD_HOME_TOP',
    name: 'Home — below hero',
    description: 'Wide banner directly under the home page hero section.',
    location: 'Home page, after the hero',
    pages: ['home'],
    recommendedSize: { width: 970, height: 250 },
    defaults: {
      allowedFormats: ['IMAGE_BANNER'],
      supportedDevices: ALL_DEVICES,
      maxAds: 1,
      rotationStrategy: 'PRIORITY',
    },
  },
  {
    placementId: 'AD_HOME_MIDDLE',
    name: 'Home — between services and projects',
    description: 'Banner or native card between the Services and Projects sections.',
    location: 'Home page, after Services',
    pages: ['home'],
    recommendedSize: { width: 970, height: 250 },
    defaults: {
      allowedFormats: ['IMAGE_BANNER', 'NATIVE'],
      supportedDevices: ALL_DEVICES,
      maxAds: 1,
      rotationStrategy: 'ROUND_ROBIN',
    },
  },
  {
    placementId: 'AD_HOME_BOTTOM',
    name: 'Home — before blog',
    description: 'Up to two native cards between the Testimonials and Blog sections.',
    location: 'Home page, after Testimonials',
    pages: ['home'],
    recommendedSize: { width: 600, height: 314 },
    defaults: {
      allowedFormats: ['NATIVE', 'IMAGE_BANNER'],
      supportedDevices: ALL_DEVICES,
      maxAds: 2,
      rotationStrategy: 'ROUND_ROBIN',
    },
  },
  {
    placementId: 'AD_CATEGORY_TOP',
    name: 'Service category — top',
    description: 'Banner under the heading of a service category page (Electrical, Plumbing, ...).',
    location: 'Service category page, under the heading',
    pages: ['category'],
    recommendedSize: { width: 728, height: 90 },
    defaults: {
      allowedFormats: ['IMAGE_BANNER'],
      supportedDevices: ALL_DEVICES,
      maxAds: 1,
      rotationStrategy: 'PRIORITY',
    },
  },
  {
    placementId: 'AD_CATEGORY_SIDEBAR',
    name: 'Service category — sidebar',
    description: 'Right-hand column on wide screens of a service category page.',
    location: 'Service category page, right column (desktop)',
    pages: ['category'],
    recommendedSize: { width: 300, height: 250 },
    defaults: {
      allowedFormats: ['IMAGE_BANNER', 'NATIVE'],
      supportedDevices: ['DESKTOP'],
      maxAds: 1,
      rotationStrategy: 'ROUND_ROBIN',
    },
  },
  {
    placementId: 'AD_FOOTER',
    name: 'Site footer',
    description: 'Banner above the footer on every public page.',
    location: 'All public pages, above the footer',
    pages: AD_PAGES,
    recommendedSize: { width: 728, height: 90 },
    defaults: {
      allowedFormats: ['IMAGE_BANNER'],
      supportedDevices: ALL_DEVICES,
      maxAds: 1,
      rotationStrategy: 'ROUND_ROBIN',
    },
  },
  {
    placementId: 'AD_MOBILE_STICKY',
    name: 'Mobile sticky bar',
    description: 'Dismissible banner fixed to the bottom of the screen on phones.',
    location: 'All public pages, bottom of the screen (mobile)',
    pages: AD_PAGES,
    recommendedSize: { width: 320, height: 50 },
    defaults: {
      allowedFormats: ['IMAGE_BANNER'],
      supportedDevices: ['MOBILE'],
      maxAds: 1,
      rotationStrategy: 'PRIORITY',
    },
  },
];

export function placementDefinition(id: string): AdPlacementDefinition | undefined {
  return AD_PLACEMENT_REGISTRY.find((p) => p.placementId === id);
}

/* ================================================================ destination URL policy */

/** WHATWG URL parser (browsers and Node). Typed locally: contracts build without DOM/Node types. */
interface ParsedUrl {
  protocol: string;
  username: string;
  password: string;
  hostname: string;
  port: string;
}
const parseUrl = (value: string): ParsedUrl =>
  new (globalThis as unknown as { URL: new (v: string) => ParsedUrl }).URL(value);

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const BLOCKED_HOST_SUFFIXES = ['.local', '.localhost', '.internal', '.lan', '.home', '.corp'];

/**
 * Destination URLs must be public https links: no credentials, no IP literals, no local or internal
 * host names. Clicks are always redirected by the server, which reads this stored URL (never the
 * request), so this is the only gate on where a visitor can be sent.
 */
export function destinationUrlProblem(value: string): string | null {
  if (value.length > 2048) return 'URL is too long';
  let url: ParsedUrl;
  try {
    url = parseUrl(value);
  } catch {
    return 'Must be a valid URL';
  }
  if (url.protocol !== 'https:') return 'Must start with https://';
  if (url.username || url.password) return 'Must not contain a user name or password';
  const host = url.hostname.toLowerCase();
  if (!host || host === 'localhost' || IPV4.test(host) || host.startsWith('['))
    return 'Must use a public domain name';
  if (!host.includes('.') || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s)))
    return 'Must use a public domain name';
  if (url.port && url.port !== '443') return 'Must not use a custom port';
  return null;
}

export const destinationUrlSchema = z
  .string()
  .trim()
  .superRefine((v, ctx) => {
    const problem = destinationUrlProblem(v);
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
  });

/* ================================================================ targeting */

/**
 * `state` is the visitor's 2-digit GST state code, known only when the page supplies it (advertiser
 * location targeting, SRS FR-CAMP-01). With no location, `state IN [...]` does not match.
 */
export const AD_TARGETING_FIELDS = [
  'page',
  'pageCategory',
  'deviceType',
  'language',
  'dayOfWeek',
  'state',
] as const;
export type AdTargetingField = (typeof AD_TARGETING_FIELDS)[number];

export const adTargetingConditionSchema = z
  .object({
    field: z.enum(AD_TARGETING_FIELDS),
    operator: z.enum(['IN', 'NOT_IN']),
    value: z.array(z.string().trim().min(1).max(64)).min(1).max(50),
  })
  .strict()
  .superRefine((c, ctx) => {
    const allowed: Partial<Record<AdTargetingField, readonly string[]>> = {
      page: AD_PAGES,
      deviceType: AD_DEVICES,
      dayOfWeek: ['0', '1', '2', '3', '4', '5', '6'],
    };
    const list = allowed[c.field];
    if (!list) return;
    const bad = c.value.filter((v) => !list.includes(v));
    if (bad.length > 0)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: `Unknown ${c.field} value(s): ${bad.join(', ')}`,
      });
  });
export type AdTargetingCondition = z.infer<typeof adTargetingConditionSchema>;

const logicalOperator = z.enum(['AND', 'OR']);

/** Inner group: conditions only. */
export const adTargetingGroupSchema = z
  .object({
    operator: logicalOperator,
    conditions: z.array(adTargetingConditionSchema).min(1).max(20),
  })
  .strict();
export type AdTargetingGroup = z.infer<typeof adTargetingGroupSchema>;

/**
 * Root rule: `operator` combines `conditions` and nested `groups` (one level deep), e.g.
 * page IN [home] AND (deviceType IN [MOBILE] OR language IN [hi]).
 */
export const adTargetingSchema = z
  .object({
    operator: logicalOperator,
    conditions: z.array(adTargetingConditionSchema).max(20).default([]),
    groups: z.array(adTargetingGroupSchema).max(10).default([]),
  })
  .strict();
export type AdTargeting = z.infer<typeof adTargetingSchema>;

/* ================================================================ schedule */

export const adScheduleSchema = z
  .object({
    startAt: z.coerce.date(),
    endAt: z.coerce.date().nullable().optional(),
    /** 0 = Sunday ... 6 = Saturday, in the site timezone. Empty or missing = every day. */
    daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    /** Optional daily window in site-local minutes; may wrap past midnight (e.g. 1320 → 360). */
    dailyStartMin: minuteOfDaySchema.optional(),
    dailyEndMin: minuteOfDaySchema.optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.endAt && s.endAt.getTime() <= s.startAt.getTime())
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endAt'], message: 'End must be after start' });
    if ((s.dailyStartMin === undefined) !== (s.dailyEndMin === undefined))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dailyEndMin'],
        message: 'Set both daily start and end, or neither',
      });
    if (s.dailyStartMin !== undefined && s.dailyStartMin === s.dailyEndMin)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dailyEndMin'],
        message: 'Daily start and end must differ',
      });
  });
export type AdSchedule = z.infer<typeof adScheduleSchema>;

/* ================================================================ advertisements */

export const adCreativeInputSchema = z
  .object({
    assetId: objectIdSchema,
    altText: z.string().trim().min(1).max(200),
  })
  .strict();

export const adNativeContentSchema = z
  .object({
    headline: z.string().trim().min(1).max(90),
    body: z.string().trim().min(1).max(300),
    ctaLabel: z.string().trim().min(1).max(30),
  })
  .strict();
export type AdNativeContent = z.infer<typeof adNativeContentSchema>;

export const advertisementInputSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000).optional(),
    advertiserName: z.string().trim().max(120).optional(),
    adType: z.enum(SUPPORTED_AD_TYPES),
    creative: adCreativeInputSchema,
    native: adNativeContentSchema.optional(),
    destinationUrl: destinationUrlSchema,
    callToAction: z.string().trim().max(30).optional(),
    placementIds: z.array(z.enum(AD_PLACEMENT_IDS)).min(1).max(AD_PLACEMENT_IDS.length),
    campaignId: objectIdSchema.nullable().optional(),
    targeting: adTargetingSchema.nullable().optional(),
    schedule: adScheduleSchema,
    priority: z.number().int().min(0).max(100).default(50),
    rotationWeight: z.number().int().min(1).max(100).default(1),
  })
  .strict()
  .superRefine((a, ctx) => {
    if (a.adType === 'NATIVE' && !a.native)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['native'],
        message: 'Native ads need a headline, body and button label',
      });
    if (new Set(a.placementIds).size !== a.placementIds.length)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['placementIds'], message: 'Duplicate placement' });
  });
export type AdvertisementInput = z.infer<typeof advertisementInputSchema>;

export const adStatusChangeSchema = z
  .object({
    action: z.enum(AD_STATUS_ACTIONS),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.action === 'reject' && !v.reason)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'Give a reason for rejecting' });
  });
export type AdStatusChangeInput = z.infer<typeof adStatusChangeSchema>;

export const adBulkStatusSchema = z
  .object({
    ids: z.array(objectIdSchema).min(1).max(100),
    action: z.enum(['activate', 'pause']),
  })
  .strict();
export type AdBulkStatusInput = z.infer<typeof adBulkStatusSchema>;

export const AD_SORT_FIELDS = ['createdAt', 'updatedAt', 'title', 'priority', 'schedule.startAt'] as const;

export const adListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(AD_STATUSES).optional(),
  adType: z.enum(AD_TYPES).optional(),
  placementId: z.enum(AD_PLACEMENT_IDS).optional(),
  campaignId: objectIdSchema.optional(),
});
export type AdListQuery = z.infer<typeof adListQuerySchema>;

export interface AdCreativeView {
  assetId: string;
  imageUrl: string;
  altText: string;
  width: number;
  height: number;
  fileSize: number;
  mimeType: AdCreativeMimeType;
}

export interface AdvertisementView {
  id: string;
  adNo: string;
  title: string;
  description?: string;
  advertiserName?: string;
  adType: AdType;
  creative: AdCreativeView;
  native?: AdNativeContent;
  destinationUrl: string;
  callToAction?: string;
  placementIds: AdPlacementId[];
  campaignId: string | null;
  targeting: AdTargeting | null;
  schedule: {
    startAt: string;
    endAt: string | null;
    daysOfWeek?: number[];
    dailyStartMin?: number;
    dailyEndMin?: number;
  };
  priority: number;
  rotationWeight: number;
  status: AdStatus;
  approvalStatus: AdApprovalStatus;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  createdBy: string;
  updatedBy?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

/* ================================================================ creative assets */

export const adAssetUploadIntentSchema = z
  .object({
    fileName: z.string().trim().min(1).max(200),
    mimeType: z.enum(AD_CREATIVE_MIME_TYPES),
    sizeBytes: z.number().int().positive(),
  })
  .strict();
export type AdAssetUploadIntentInput = z.infer<typeof adAssetUploadIntentSchema>;

export interface AdAssetView {
  id: string;
  status: AdAssetStatus;
  url: string | null;
  mimeType: AdCreativeMimeType;
  fileSize: number;
  width: number | null;
  height: number | null;
  rejectionReason?: string;
}

export interface AdAssetUploadIntentView {
  asset: AdAssetView;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: string;
}

/** Same-origin public URL of a creative image (served by the API, cacheable). */
export function adCreativeUrl(assetId: string): string {
  return `/api/v1/public/ads/creatives/${assetId}`;
}

/* ================================================================ preview and bulk results */

export interface AdPlacementFit {
  placementId: AdPlacementId;
  name: string;
  status: AdPlacementStatus;
  recommendedSize: { width: number; height: number };
  supportedDevices: AdDevice[];
  /** False when the placement is inactive or does not accept this ad type. */
  canServe: boolean;
  warnings: string[];
}

export interface AdPreviewView {
  ad: AdvertisementView;
  placements: AdPlacementFit[];
  /** Ad-level reasons it would not be served right now (status, approval, schedule). */
  warnings: string[];
}

export interface AdBulkStatusResult {
  updated: string[];
  failed: Array<{ id: string; code: string; message: string }>;
}

/* ================================================================ placements */

export const adPlacementUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(500).optional(),
    allowedFormats: z.array(z.enum(SUPPORTED_AD_TYPES)).min(1),
    supportedDevices: z.array(z.enum(AD_DEVICES)).min(1),
    maxAds: z.number().int().min(1).max(5),
    rotationStrategy: z.enum(AD_ROTATION_STRATEGIES),
    /**
     * Advertiser bookings the placement can take per day (marketplace inventory). Null uses
     * `ads.marketplace.defaultDailyCapacity`; left out keeps the current value.
     */
    dailyCapacity: z.number().int().min(0).max(50).nullable().optional(),
  })
  .strict();
export type AdPlacementUpdateInput = z.infer<typeof adPlacementUpdateSchema>;

export const adPlacementStatusSchema = z.object({ status: z.enum(AD_PLACEMENT_STATUSES) }).strict();

export interface AdPlacementView {
  id: string;
  placementId: AdPlacementId;
  name: string;
  description?: string;
  location: string;
  pages: AdPage[];
  recommendedSize: { width: number; height: number };
  allowedFormats: SupportedAdType[];
  supportedDevices: AdDevice[];
  maxAds: number;
  rotationStrategy: AdRotationStrategy;
  /** Advertiser bookings sold per day (0 = not sold to advertisers); null = the configured default. */
  dailyCapacity: number | null;
  status: AdPlacementStatus;
  /** Non-deleted ads assigned to the placement, and how many of them are ACTIVE. */
  adCounts: { total: number; active: number };
  createdAt: string;
  updatedAt: string;
  version: number;
}

/* ================================================================ packages (subscription plans) */

/**
 * Ad packages: the price list for advertising (requirement document "Select campaign package").
 * Prices live only in `ad_packages` and are set by staff, never hardcoded. A campaign keeps a
 * snapshot of the package it was sold on, so later price edits never change existing campaigns.
 */
export const AD_PACKAGE_PRICING_MODELS = [
  'FIXED_DAILY',
  'FIXED_WEEKLY',
  'FIXED_MONTHLY',
  'CPC',
  'CPM',
] as const;
export type AdPackagePricingModel = (typeof AD_PACKAGE_PRICING_MODELS)[number];

export const AD_PACKAGE_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type AdPackageStatus = (typeof AD_PACKAGE_STATUSES)[number];

/** Days covered by one unit of a fixed-price package. A "month" is 30 days. */
export const AD_PACKAGE_UNIT_DAYS: Readonly<Partial<Record<AdPackagePricingModel, number>>> = {
  FIXED_DAILY: 1,
  FIXED_WEEKLY: 7,
  FIXED_MONTHLY: 30,
};

/** What the price is charged per, for labels ("per day", "per 1,000 impressions"). */
export const AD_PACKAGE_PRICE_UNITS: Readonly<Record<AdPackagePricingModel, string>> = {
  FIXED_DAILY: 'day',
  FIXED_WEEKLY: 'week',
  FIXED_MONTHLY: 'month (30 days)',
  CPC: 'click',
  CPM: '1,000 impressions',
};

export const adPackageInputSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(1000).optional(),
    pricingModel: z.enum(AD_PACKAGE_PRICING_MODELS),
    placementIds: z
      .array(z.enum(AD_PLACEMENT_IDS))
      .min(1, 'Pick at least one placement')
      .max(AD_PLACEMENT_IDS.length)
      .refine((ids) => new Set(ids).size === ids.length, 'Placements must not repeat'),
    /** Price per unit of the pricing model, before GST. */
    pricePaise: paiseSchema.refine((v) => v > 0, 'Price must be more than zero'),
    /** GST in basis points (1800 = 18%). Defaults to `tax.defaultGstRateBp` when left out. */
    gstRateBp: z.number().int().min(0).max(2800).optional(),
    /** Smallest budget a campaign on this package may have (mainly CPC / CPM). */
    minBudgetPaise: paiseSchema.optional(),
    /** A booking on this package takes the whole placement for each day (no other advertiser). */
    exclusive: z.boolean().optional(),
    effectiveFrom: localDateSchema,
    effectiveTo: localDateSchema.optional(),
  })
  .strict()
  .refine((p) => !p.effectiveTo || p.effectiveTo >= p.effectiveFrom, {
    path: ['effectiveTo'],
    message: 'End date is before start date',
  });
export type AdPackageInput = z.infer<typeof adPackageInputSchema>;

export const adPackageStatusSchema = z.object({ status: z.enum(AD_PACKAGE_STATUSES) }).strict();
export type AdPackageStatusInput = z.infer<typeof adPackageStatusSchema>;

export const AD_PACKAGE_SORT_FIELDS = ['createdAt', 'name', 'pricePaise', 'effectiveFrom'] as const;

export const adPackageListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(AD_PACKAGE_STATUSES).optional(),
  pricingModel: z.enum(AD_PACKAGE_PRICING_MODELS).optional(),
  placementId: z.enum(AD_PLACEMENT_IDS).optional(),
});
export type AdPackageListQuery = z.infer<typeof adPackageListQuerySchema>;

export interface AdPackageView {
  id: string;
  code: string;
  name: string;
  description?: string;
  pricingModel: AdPackagePricingModel;
  placementIds: AdPlacementId[];
  pricePaise: number;
  gstRateBp: number;
  minBudgetPaise?: number;
  exclusive: boolean;
  effectiveFrom: string;
  effectiveTo?: string;
  status: AdPackageStatus;
  /** Campaigns (not deleted) sold on this package. */
  campaignCount: number;
  createdAt: string;
  updatedAt: string;
  version: number;
}

/** The package terms a campaign was sold on, frozen when the package was attached. */
export interface AdPackageSnapshot {
  packageId: string;
  code: string;
  name: string;
  pricingModel: AdPackagePricingModel;
  placementIds: AdPlacementId[];
  pricePaise: number;
  gstRateBp: number;
  minBudgetPaise?: number;
  exclusive?: boolean;
}

export interface AdPackageEstimate {
  /** Inclusive calendar days in the campaign. */
  days: number;
  /** Package units charged (days, weeks or 30-day months, rounded up). */
  units: number;
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
}

/** Inclusive number of calendar days between two `YYYY-MM-DD` dates (0 if the range is reversed). */
export function inclusiveDays(startDate: string, endDate: string): number {
  const ms = Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`);
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.round(ms / 86_400_000) + 1;
}

/**
 * Price of a fixed-price package over a campaign's dates: whole units rounded up, then GST.
 * Usage-priced packages (CPC, CPM) depend on delivery, so they have no up-front estimate (null).
 */
export function adPackageEstimate(
  pkg: Pick<AdPackageSnapshot, 'pricingModel' | 'pricePaise' | 'gstRateBp'>,
  startDate: string,
  endDate: string,
): AdPackageEstimate | null {
  const unitDays = AD_PACKAGE_UNIT_DAYS[pkg.pricingModel];
  if (!unitDays) return null;
  const days = inclusiveDays(startDate, endDate);
  const units = Math.ceil(days / unitDays);
  const subtotalPaise = units * pkg.pricePaise;
  const gstPaise = applyBasisPoints(subtotalPaise, pkg.gstRateBp);
  return { days, units, subtotalPaise, gstPaise, totalPaise: subtotalPaise + gstPaise };
}

/* ================================================================ campaigns */

export const adCampaignInputSchema = z
  .object({
    campaignName: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000).optional(),
    startDate: localDateSchema,
    endDate: localDateSchema,
    /** Package the campaign is sold on. Left out keeps the current one; null removes it. */
    packageId: objectIdSchema.nullable().optional(),
  })
  .strict()
  .refine((c) => c.endDate >= c.startDate, { path: ['endDate'], message: 'End date is before start date' });
export type AdCampaignInput = z.infer<typeof adCampaignInputSchema>;

export const AD_CAMPAIGN_ACTIONS = ['activate', 'pause', 'end'] as const;
export type AdCampaignAction = (typeof AD_CAMPAIGN_ACTIONS)[number];

export const adCampaignStatusSchema = z.object({ action: z.enum(AD_CAMPAIGN_ACTIONS) }).strict();
export type AdCampaignStatusInput = z.infer<typeof adCampaignStatusSchema>;

export const AD_CAMPAIGN_SORT_FIELDS = ['createdAt', 'campaignName', 'startDate', 'endDate'] as const;

export const adCampaignListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(AD_CAMPAIGN_STATUSES).optional(),
});
export type AdCampaignListQuery = z.infer<typeof adCampaignListQuerySchema>;

/** Add or remove ads from a campaign (an ad belongs to at most one campaign). */
export const adCampaignAdsSchema = z.object({ adIds: z.array(objectIdSchema).min(1).max(100) }).strict();
export type AdCampaignAdsInput = z.infer<typeof adCampaignAdsSchema>;

export interface AdCampaignView {
  id: string;
  campaignNo: string;
  campaignName: string;
  description?: string;
  startDate: string;
  endDate: string;
  status: AdCampaignStatus;
  /** Non-deleted ads in the campaign, and how many are ACTIVE. */
  adCounts: { total: number; active: number };
  /** Package terms frozen when the package was attached, or null when the campaign has none. */
  package: AdPackageSnapshot | null;
  /** Cost of a fixed-price package over the campaign dates; null for CPC / CPM or no package. */
  estimate: AdPackageEstimate | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

/* ================================================================ public serving */

export const adServeQuerySchema = z.object({
  page: z.enum(AD_PAGES).default('other'),
  pageCategory: z
    .string()
    .trim()
    .max(64)
    .regex(/^[a-z0-9-]*$/)
    .optional(),
  device: z.enum(AD_DEVICES).default('DESKTOP'),
  /** Visitor's state (2-digit GST code) when the page knows it; used by location targeting. */
  state: z
    .string()
    .regex(/^\d{2}$/)
    .optional(),
  lang: z
    .string()
    .trim()
    .max(10)
    .regex(/^[a-zA-Z-]*$/)
    .optional(),
  /**
   * Ads this browser has already seen `frequencyCapPerDay` times today (comma separated ids).
   * Counted in the browser only; nothing identifying is sent.
   */
  exclude: z
    .string()
    .max(24 * 50 + 49)
    .regex(/^([a-f0-9]{24})(,[a-f0-9]{24})*$/)
    .optional(),
});
export type AdServeQuery = z.infer<typeof adServeQuerySchema>;

/** What the public serve endpoint returns per ad: render data only, plus signed tracking tokens. */
export interface ServedAdView {
  adId: string;
  adType: SupportedAdType;
  image: { url: string; altText: string; width: number; height: number };
  native?: AdNativeContent;
  callToAction?: string;
  impressionToken: string;
  /** Same-origin redirect URL; the real destination is never exposed in the link target. */
  clickUrl: string;
}

export interface ServedPlacementView {
  placementId: AdPlacementId;
  recommendedSize: { width: number; height: number };
  ads: ServedAdView[];
  /** Per-browser daily cap the client applies (0 = none). */
  frequencyCapPerDay: number;
}

/* ================================================================ settings */

/** Business-config keys owned by this module (edited on the Advertisement Settings screen). */
export const AD_SETTING_KEY_PREFIX = 'ads.';

export function isAdSettingKey(key: string): boolean {
  return key.startsWith(AD_SETTING_KEY_PREFIX);
}

export const adImpressionSchema = z.object({ token: z.string().min(20).max(1024) }).strict();

/* ================================================================ analytics */

/** CTR = clicks / impressions × 100, rounded to 2 decimals; 0 when there are no impressions. */
export function ctrPercent(clicks: number, impressions: number): number {
  if (impressions <= 0) return 0;
  return Math.round((clicks / impressions) * 10_000) / 100;
}

export const AD_ANALYTICS_MAX_RANGE_DAYS = 366;

const analyticsFilters = {
  from: localDateSchema,
  to: localDateSchema,
  adId: objectIdSchema.optional(),
  campaignId: objectIdSchema.optional(),
  placementId: z.enum(AD_PLACEMENT_IDS).optional(),
  device: z.enum(AD_DEVICES).optional(),
};

function checkRange(v: { from: string; to: string }, ctx: z.RefinementCtx): void {
  if (v.to < v.from) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: 'End date is before start date' });
    return;
  }
  const days = (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > AD_ANALYTICS_MAX_RANGE_DAYS)
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['from'],
      message: `Choose at most ${AD_ANALYTICS_MAX_RANGE_DAYS} days`,
    });
}

/** Dates are inclusive IST calendar days. */
export const adAnalyticsQuerySchema = z.object(analyticsFilters).strict().superRefine(checkRange);
export type AdAnalyticsQuery = z.infer<typeof adAnalyticsQuerySchema>;

export const AD_REPORT_TYPES = ['daily', 'ads', 'placements', 'campaigns'] as const;
export type AdReportType = (typeof AD_REPORT_TYPES)[number];
export const AD_EXPORT_FORMATS = ['csv', 'xlsx'] as const;
export type AdExportFormat = (typeof AD_EXPORT_FORMATS)[number];

export const adAnalyticsExportQuerySchema = z
  .object({
    ...analyticsFilters,
    report: z.enum(AD_REPORT_TYPES).default('ads'),
    format: z.enum(AD_EXPORT_FORMATS).default('csv'),
  })
  .strict()
  .superRefine(checkRange);
export type AdAnalyticsExportQuery = z.infer<typeof adAnalyticsExportQuerySchema>;

export interface AdMetrics {
  impressions: number;
  clicks: number;
  ctr: number;
}

export interface AdAnalyticsOverview {
  range: { from: string; to: string };
  /** Non-deleted ads by state, as of now (not filtered by the date range). */
  ads: {
    total: number;
    active: number;
    paused: number;
    scheduled: number;
    expired: number;
    pendingApproval: number;
    draft: number;
  };
  totals: AdMetrics;
  /** False until any impression or click has ever been recorded. */
  hasEvents: boolean;
}

export interface AdTrendPoint extends AdMetrics {
  date: string;
}

export interface AdPerformanceRow extends AdMetrics {
  adId: string;
  adNo: string;
  title: string;
  status: AdStatus | 'DELETED';
  adType: AdType;
}

export interface PlacementPerformanceRow extends AdMetrics {
  placementId: AdPlacementId;
  name: string;
}

export interface CampaignPerformanceRow extends AdMetrics {
  campaignId: string;
  campaignNo: string;
  campaignName: string;
  status: AdCampaignStatus | 'DELETED';
}
