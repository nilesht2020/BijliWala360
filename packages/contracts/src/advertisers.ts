import { z } from 'zod';
import {
  AD_DEVICES,
  AD_PACKAGE_UNIT_DAYS,
  AD_PLACEMENT_IDS,
  adPackageEstimate,
  destinationUrlSchema,
  inclusiveDays,
  type AdDevice,
  type AdMetrics,
  type AdPackageSnapshot,
  type AdPlacementId,
} from './ads';
import { localDateSchema, objectIdSchema, paginationQuerySchema, paiseSchema } from './common';
import { gstAddressSchema, stateCodeSchema, type GstAddress } from './companies';
import { applyBasisPoints } from './money';
import { gstinSchema } from './providers';

/**
 * Advertiser marketplace (SRS §17.1–17.3, DEVELOPMENT_PLAN Phase 8b). Third-party advertisers
 * register, book placements on a package, go through staff review, pay online, and their campaign
 * is scheduled, served and expired automatically. Built on the Phase 8a ad engine: a paid campaign
 * becomes an `ad_campaigns` record with its ads, so the serving engine is unchanged.
 */

/* ================================================================ advertisers (FR-ADV-01..03) */

export const ADVERTISER_STATUSES = ['PENDING', 'APPROVED', 'ACTIVE', 'REJECTED', 'SUSPENDED'] as const;
export type AdvertiserStatus = (typeof ADVERTISER_STATUSES)[number];

/** Only approved or active advertisers can submit campaigns (FR-ADV-02). */
export const ADVERTISER_CAN_SUBMIT: readonly AdvertiserStatus[] = ['APPROVED', 'ACTIVE'];

const httpsUrl = z
  .string()
  .trim()
  .max(300)
  .url('Enter a full web address')
  .refine((u) => /^https?:\/\//i.test(u), 'Use an http or https address');

export const advertiserProfileSchema = z
  .object({
    companyName: z.string().trim().min(2).max(150),
    brandName: z.string().trim().min(2).max(100),
    contactPerson: z.string().trim().min(2).max(100),
    designation: z.string().trim().max(80).optional(),
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
    website: httpsUrl.optional(),
    gstin: gstinSchema.optional(),
    address: gstAddressSchema,
    categoryIds: z
      .array(objectIdSchema)
      .min(1, 'Choose at least one product category')
      .max(10)
      .refine((ids) => new Set(ids).size === ids.length, 'Categories must not repeat'),
    description: z.string().trim().min(10, 'Tell us a little about your business').max(1000),
    /** A creative upload (`/advertiser/assets`) used as the logo. */
    logoAssetId: objectIdSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.gstin && v.gstin.slice(0, 2) !== v.address.stateCode)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['gstin'],
        message: 'The GSTIN does not belong to the address state',
      });
  });
export type AdvertiserProfileInput = z.infer<typeof advertiserProfileSchema>;

export const ADVERTISER_ACTIONS = ['approve', 'reject', 'suspend', 'reactivate'] as const;
export type AdvertiserAction = (typeof ADVERTISER_ACTIONS)[number];

export const advertiserActionSchema = z
  .object({ action: z.enum(ADVERTISER_ACTIONS), reason: z.string().trim().max(500).optional() })
  .strict()
  .refine((v) => (v.action !== 'reject' && v.action !== 'suspend') || (v.reason?.length ?? 0) >= 3, {
    path: ['reason'],
    message: 'Give a reason',
  });
export type AdvertiserActionInput = z.infer<typeof advertiserActionSchema>;

export const advertiserListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(ADVERTISER_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
});
export type AdvertiserListQuery = z.infer<typeof advertiserListQuerySchema>;

export interface AdvertiserView {
  id: string;
  advertiserNo: string;
  companyName: string;
  brandName: string;
  contactPerson: string;
  designation?: string;
  mobile?: string;
  email: string;
  website?: string;
  gstin?: string;
  address: GstAddress;
  categories: Array<{ id: string; name: string }>;
  description: string;
  logoAssetId?: string;
  logoUrl: string | null;
  status: AdvertiserStatus;
  statusReason?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export const adProductCategoryInputSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    active: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
  })
  .strict();
export type AdProductCategoryInput = z.infer<typeof adProductCategoryInputSchema>;

export interface AdProductCategoryView {
  id: string;
  code: string;
  name: string;
  active: boolean;
  sortOrder: number;
}

/* ================================================================ campaigns (FR-CAMP-01..07) */

export const AD_OBJECTIVES = [
  'BRAND_AWARENESS',
  'PRODUCT_PROMOTION',
  'DEALER_PROMOTION',
  'WEBSITE_TRAFFIC',
  'LEAD_GENERATION',
  'PRODUCT_LAUNCH',
] as const;
export type AdObjective = (typeof AD_OBJECTIVES)[number];

/** FR-CAMP-04 statuses; transitions are enforced by the API state machine. */
export const ADV_CAMPAIGN_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'CHANGES_REQUIRED',
  'APPROVED',
  'PAYMENT_PENDING',
  'SCHEDULED',
  'ACTIVE',
  'PAUSED',
  'EXPIRED',
  'BUDGET_EXHAUSTED',
  'REJECTED',
] as const;
export type AdvCampaignStatus = (typeof ADV_CAMPAIGN_STATUSES)[number];

/** The advertiser can change and resubmit the campaign. */
export const ADV_CAMPAIGN_EDITABLE: readonly AdvCampaignStatus[] = ['DRAFT', 'CHANGES_REQUIRED'];
/** Placement days are reserved for the campaign. */
export const ADV_CAMPAIGN_HOLDING: readonly AdvCampaignStatus[] = [
  'APPROVED',
  'PAYMENT_PENDING',
  'SCHEDULED',
  'ACTIVE',
  'PAUSED',
];
/** Waiting for the advertiser's payment. */
export const ADV_CAMPAIGN_PAYABLE: readonly AdvCampaignStatus[] = ['APPROVED', 'PAYMENT_PENDING'];

export const advCampaignTargetingSchema = z
  .object({
    /** Empty = all India. */
    states: z
      .array(stateCodeSchema)
      .max(40)
      .refine((v) => new Set(v).size === v.length, 'States must not repeat')
      .default([]),
    /** Empty = every device. */
    devices: z
      .array(z.enum(AD_DEVICES))
      .max(AD_DEVICES.length)
      .refine((v) => new Set(v).size === v.length, 'Devices must not repeat')
      .default([]),
  })
  .strict();
export type AdvCampaignTargeting = z.infer<typeof advCampaignTargetingSchema>;

export const advCampaignCreativeSchema = z
  .object({
    headline: z.string().trim().max(90).optional(),
    altText: z.string().trim().min(3, 'Describe the image for screen readers').max(150),
    /** Banner for desktop and tablet (and mobile when no mobile image is given). */
    desktopAssetId: objectIdSchema,
    mobileAssetId: objectIdSchema.optional(),
    destinationUrl: destinationUrlSchema,
    callToAction: z.string().trim().max(30).optional(),
  })
  .strict();
export type AdvCampaignCreative = z.infer<typeof advCampaignCreativeSchema>;

export const advCampaignInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    objective: z.enum(AD_OBJECTIVES),
    placementIds: z
      .array(z.enum(AD_PLACEMENT_IDS))
      .min(1, 'Pick at least one placement')
      .max(AD_PLACEMENT_IDS.length)
      .refine((ids) => new Set(ids).size === ids.length, 'Placements must not repeat'),
    startDate: localDateSchema,
    endDate: localDateSchema,
    packageId: objectIdSchema,
    /** Prepaid budget before GST, for CPC and CPM packages. */
    budgetPaise: paiseSchema.optional(),
    targeting: advCampaignTargetingSchema.default({ states: [], devices: [] }),
    creative: advCampaignCreativeSchema,
  })
  .strict()
  .refine((c) => c.endDate >= c.startDate, { path: ['endDate'], message: 'End date is before start date' });
export type AdvCampaignInput = z.infer<typeof advCampaignInputSchema>;

/** Actions the advertiser takes on its own campaign. */
export const ADV_CAMPAIGN_OWNER_ACTIONS = ['submit', 'pause', 'resume'] as const;
export type AdvCampaignOwnerAction = (typeof ADV_CAMPAIGN_OWNER_ACTIONS)[number];
export const advCampaignOwnerActionSchema = z.object({ action: z.enum(ADV_CAMPAIGN_OWNER_ACTIONS) }).strict();

/** Staff review (`ad.approve`) and operations (`ad.publish`). */
export const ADV_CAMPAIGN_REVIEW_ACTIONS = ['start_review', 'approve', 'request_changes', 'reject'] as const;
export const ADV_CAMPAIGN_OPS_ACTIONS = ['pause', 'resume', 'stop'] as const;
export type AdvCampaignReviewAction = (typeof ADV_CAMPAIGN_REVIEW_ACTIONS)[number];
export type AdvCampaignOpsAction = (typeof ADV_CAMPAIGN_OPS_ACTIONS)[number];
export type AdvCampaignAction = AdvCampaignOwnerAction | AdvCampaignReviewAction | AdvCampaignOpsAction;

export const advCampaignAdminActionSchema = z
  .object({
    action: z.enum([...ADV_CAMPAIGN_REVIEW_ACTIONS, ...ADV_CAMPAIGN_OPS_ACTIONS]),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine(
    (v) => !['request_changes', 'reject', 'stop'].includes(v.action) || (v.note?.trim().length ?? 0) >= 3,
    { path: ['note'], message: 'Tell the advertiser why' },
  );
export type AdvCampaignAdminActionInput = z.infer<typeof advCampaignAdminActionSchema>;

export const advCampaignListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(ADV_CAMPAIGN_STATUSES).optional(),
  advertiserId: objectIdSchema.optional(),
  search: z.string().trim().max(100).optional(),
});
export type AdvCampaignListQuery = z.infer<typeof advCampaignListQuerySchema>;

export interface AdvCampaignPrice {
  /** Inclusive calendar days booked. */
  days: number;
  /** Package units charged (fixed packages), or 0 for CPC / CPM. */
  units: number;
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
}

/**
 * What the advertiser pays up front: fixed packages are priced over the dates (whole units, rounded
 * up), CPC / CPM packages are a prepaid budget (at least the package minimum). Null when a usage
 * package has no budget or the budget is below the minimum.
 */
export function advCampaignPrice(
  pkg: Pick<AdPackageSnapshot, 'pricingModel' | 'pricePaise' | 'gstRateBp' | 'minBudgetPaise'>,
  startDate: string,
  endDate: string,
  budgetPaise?: number,
): AdvCampaignPrice | null {
  if (AD_PACKAGE_UNIT_DAYS[pkg.pricingModel]) return adPackageEstimate(pkg, startDate, endDate);
  if (!budgetPaise || budgetPaise <= 0 || budgetPaise < (pkg.minBudgetPaise ?? 0)) return null;
  const gstPaise = applyBasisPoints(budgetPaise, pkg.gstRateBp);
  return {
    days: inclusiveDays(startDate, endDate),
    units: 0,
    subtotalPaise: budgetPaise,
    gstPaise,
    totalPaise: budgetPaise + gstPaise,
  };
}

/**
 * Spend so far (before GST) from counted events: CPC charges per click, CPM per 1,000 impressions,
 * capped at the budget. Fixed packages are spent in full once paid.
 */
export function advCampaignSpend(
  pkg: Pick<AdPackageSnapshot, 'pricingModel' | 'pricePaise'>,
  budgetPaise: number,
  metrics: { impressions: number; clicks: number },
): number {
  if (pkg.pricingModel === 'CPC') return Math.min(budgetPaise, metrics.clicks * pkg.pricePaise);
  if (pkg.pricingModel === 'CPM')
    return Math.min(budgetPaise, Math.floor((metrics.impressions * pkg.pricePaise) / 1000));
  return budgetPaise;
}

export interface AdvCreativeImageView {
  assetId: string;
  url: string | null;
  width: number | null;
  height: number | null;
}

export interface AdvCampaignHistoryEntry {
  status: AdvCampaignStatus;
  at: string;
  byUserId?: string;
  bySide: 'ADVERTISER' | 'STAFF' | 'SYSTEM';
  note?: string;
}

export interface AdvCampaignView {
  id: string;
  campaignNo: string;
  advertiserId: string;
  advertiserName: string;
  name: string;
  objective: AdObjective;
  placementIds: AdPlacementId[];
  startDate: string;
  endDate: string;
  targeting: AdvCampaignTargeting;
  creative: {
    headline?: string;
    altText: string;
    desktop: AdvCreativeImageView;
    mobile?: AdvCreativeImageView;
    destinationUrl: string;
    callToAction?: string;
  };
  package: AdPackageSnapshot;
  budgetPaise?: number;
  price: AdvCampaignPrice | null;
  status: AdvCampaignStatus;
  /** Latest staff note (changes requested, rejection or stop reason). */
  reviewNote?: string;
  history: AdvCampaignHistoryEntry[];
  /** Placement days stay reserved for payment until this time. */
  paymentDueAt?: string;
  paidAt?: string;
  /** The ad-engine campaign created on payment (admin Advertising → Campaigns). */
  adCampaignId?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

/* ================================================================ inventory (FR-ADS-01..03) */

export const AD_INVENTORY_MAX_DAYS = 120;

export const adInventoryQuerySchema = z
  .object({ from: localDateSchema, to: localDateSchema, exclusive: z.coerce.boolean().optional() })
  .strict()
  .superRefine((v, ctx) => {
    const days = inclusiveDays(v.from, v.to);
    if (days < 1 || days > AD_INVENTORY_MAX_DAYS)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: `Choose a range of 1 to ${AD_INVENTORY_MAX_DAYS} days`,
      });
  });
export type AdInventoryQuery = z.infer<typeof adInventoryQuerySchema>;

export interface AdInventoryDay {
  date: string;
  reserved: number;
  exclusive: boolean;
  free: number;
}

export interface AdInventoryView {
  placementId: AdPlacementId;
  name: string;
  location: string;
  recommendedSize: { width: number; height: number };
  supportedDevices: AdDevice[];
  capacity: number;
  /** Bookings still free on the most-booked day of the range (0 = cannot book the whole range). */
  minFree: number;
  /** Days with no room left for a booking of the requested kind. */
  fullDates: string[];
  days: AdInventoryDay[];
}

/* ================================================================ payments, invoices, refunds */

export const AD_PAYMENT_STATUSES = [
  'CREATED',
  'PENDING_CONFIRMATION',
  'SUCCESS',
  'FAILED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
] as const;
export type AdPaymentStatus = (typeof AD_PAYMENT_STATUSES)[number];

export interface AdPaymentView {
  id: string;
  paymentNo: string;
  advertiserId: string;
  advertiserName: string;
  campaignId: string;
  campaignNo: string;
  campaignName: string;
  amountPaise: number;
  status: AdPaymentStatus;
  method?: string;
  gatewayPaymentId?: string;
  refundedPaise: number;
  /** Paid after the reservation lapsed (or the campaign was otherwise closed): needs a refund. */
  needsRefund: boolean;
  failureReason?: string;
  paidAt?: string;
  invoiceId?: string;
  invoiceNo?: string;
  createdAt: string;
}

/**
 * Result of asking Razorpay about a payment that has not settled (staff "Check with Razorpay"):
 * SETTLED — captured at Razorpay and now settled here (invoice, ledger, campaign scheduled);
 * NOT_CAPTURED — Razorpay holds no captured payment for the order yet;
 * AMOUNT_MISMATCH — captured, but for a different amount (flagged for reconciliation, not settled);
 * ALREADY_FINAL — the payment had already settled or been refunded here.
 */
export const AD_PAYMENT_CHECK_OUTCOMES = [
  'SETTLED',
  'NOT_CAPTURED',
  'AMOUNT_MISMATCH',
  'ALREADY_FINAL',
] as const;
export type AdPaymentCheckOutcome = (typeof AD_PAYMENT_CHECK_OUTCOMES)[number];

export interface AdPaymentCheckView {
  outcome: AdPaymentCheckOutcome;
  /** Status of each attempt Razorpay holds for the order (e.g. `captured`, `failed`). */
  gatewayStatuses: string[];
  payment: AdPaymentView;
}

export const adPaymentListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(AD_PAYMENT_STATUSES).optional(),
  advertiserId: objectIdSchema.optional(),
  campaignId: objectIdSchema.optional(),
});
export type AdPaymentListQuery = z.infer<typeof adPaymentListQuerySchema>;

export interface AdInvoiceView {
  id: string;
  invoiceNo: string;
  advertiserId: string;
  campaignId: string;
  campaignNo: string;
  paymentId: string;
  issueDate: string;
  supplyType: 'INTRA' | 'INTER';
  subtotalPaise: number;
  taxPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  status: 'PAID';
}

export const AD_REFUND_STATUSES = ['REQUESTED', 'PROCESSING', 'PROCESSED', 'FAILED', 'REJECTED'] as const;
export type AdRefundStatus = (typeof AD_REFUND_STATUSES)[number];

export const adRefundRequestSchema = z
  .object({
    amountPaise: paiseSchema.refine((v) => v > 0, 'Enter an amount'),
    reason: z.string().trim().min(5, 'Give the reason for the refund').max(500),
  })
  .strict();
export type AdRefundRequestInput = z.infer<typeof adRefundRequestSchema>;

export const adRefundRejectSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export interface AdRefundView {
  id: string;
  refundNo: string;
  paymentId: string;
  paymentNo: string;
  campaignNo: string;
  advertiserName: string;
  amountPaise: number;
  reason: string;
  status: AdRefundStatus;
  requestedBy: string;
  approvedBy?: string;
  rejectionReason?: string;
  gatewayRefundId?: string;
  processedAt?: string;
  createdAt: string;
}

export const adRefundListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(AD_REFUND_STATUSES).optional(),
});

/* ================================================================ advertiser analytics (FR-ADD-05) */

export interface AdvCampaignStatsView {
  campaignId: string;
  range: { from: string; to: string };
  totals: AdMetrics & { spendPaise: number; remainingPaise: number | null };
  daily: Array<AdMetrics & { date: string }>;
  byPlacement: Array<AdMetrics & { placementId: AdPlacementId }>;
  byDevice: Array<AdMetrics & { device: AdDevice }>;
  /** False until tracking has recorded any event for the campaign. */
  hasEvents: boolean;
}

export interface AdvertiserDashboardView {
  advertiser: Pick<AdvertiserView, 'id' | 'companyName' | 'brandName' | 'status' | 'statusReason'> | null;
  campaigns: Partial<Record<AdvCampaignStatus, number>>;
  totals: AdMetrics & { spendPaise: number };
  awaitingPayment: Array<
    Pick<AdvCampaignView, 'id' | 'campaignNo' | 'name' | 'paymentDueAt'> & {
      totalPaise: number;
    }
  >;
}
