import { Schema, type Types } from 'mongoose';
import {
  AD_APPROVAL_STATUSES,
  AD_ASSET_STATUSES,
  AD_CAMPAIGN_STATUSES,
  AD_CREATIVE_MIME_TYPES,
  AD_DEVICES,
  AD_EVENT_TYPES,
  AD_PACKAGE_PRICING_MODELS,
  AD_PACKAGE_STATUSES,
  AD_PAGES,
  AD_PLACEMENT_IDS,
  AD_PLACEMENT_STATUSES,
  AD_ROTATION_STRATEGIES,
  AD_STATUSES,
  AD_TYPES,
  SUPPORTED_AD_TYPES,
  type AdApprovalStatus,
  type AdAssetStatus,
  type AdCampaignStatus,
  type AdCreativeMimeType,
  type AdDevice,
  type AdEventType,
  type AdNativeContent,
  type AdPackagePricingModel,
  type AdPackageStatus,
  type AdPage,
  type AdPlacementId,
  type AdPlacementStatus,
  type AdRotationStrategy,
  type AdStatus,
  type AdTargeting,
  type AdType,
  type SupportedAdType,
} from '@bijliwala/contracts';

/**
 * Advertisement Management Module collections (docs/ad-management/database-schema.md).
 * Image bytes never live in MongoDB: `ad_assets` points at an object in StorageService.
 */

export const AD_MODEL = 'Advertisement';
export const AD_ASSET_MODEL = 'AdAsset';
export const AD_PLACEMENT_MODEL = 'AdPlacement';
export const AD_CAMPAIGN_MODEL = 'AdCampaign';
export const AD_PACKAGE_MODEL = 'AdPackage';
export const AD_EVENT_MODEL = 'AdEvent';
export const AD_DAILY_STATS_MODEL = 'AdDailyStats';

const base = { timestamps: true, versionKey: false } as const;

/* ================================================================ advertisements */

export interface AdCreativeDoc {
  assetId: Types.ObjectId;
  altText: string;
  width: number;
  height: number;
  fileSize: number;
  mimeType: AdCreativeMimeType;
}

export interface AdScheduleDoc {
  startAt: Date;
  endAt: Date | null;
  daysOfWeek?: number[];
  dailyStartMin?: number;
  dailyEndMin?: number;
}

export interface AdDoc {
  _id: Types.ObjectId;
  adNo: string;
  title: string;
  description?: string;
  advertiserName?: string;
  adType: AdType;
  creative: AdCreativeDoc;
  native?: AdNativeContent;
  destinationUrl: string;
  callToAction?: string;
  placementIds: AdPlacementId[];
  campaignId: Types.ObjectId | null;
  targeting: AdTargeting | null;
  schedule: AdScheduleDoc;
  priority: number;
  rotationWeight: number;
  status: AdStatus;
  approvalStatus: AdApprovalStatus;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  rejectionReason?: string;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  deletedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const creativeSchema = new Schema<AdCreativeDoc>(
  {
    assetId: { type: Schema.Types.ObjectId, required: true },
    altText: { type: String, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    fileSize: { type: Number, required: true },
    mimeType: { type: String, enum: AD_CREATIVE_MIME_TYPES, required: true },
  },
  { _id: false },
);

const nativeSchema = new Schema<AdNativeContent>(
  { headline: String, body: String, ctaLabel: String },
  { _id: false },
);

const scheduleSchema = new Schema<AdScheduleDoc>(
  {
    startAt: { type: Date, required: true },
    endAt: { type: Date, default: null },
    daysOfWeek: { type: [Number], default: undefined },
    dailyStartMin: Number,
    dailyEndMin: Number,
  },
  { _id: false },
);

export const adSchema = new Schema<AdDoc>(
  {
    adNo: { type: String, required: true },
    title: { type: String, required: true },
    description: String,
    advertiserName: String,
    adType: { type: String, enum: AD_TYPES, required: true },
    creative: { type: creativeSchema, required: true },
    native: { type: nativeSchema, default: undefined },
    destinationUrl: { type: String, required: true },
    callToAction: String,
    placementIds: { type: [String], enum: AD_PLACEMENT_IDS, default: [] },
    campaignId: { type: Schema.Types.ObjectId, default: null },
    // Validated by the contracts schema; stored as plain data (bounded depth and size).
    targeting: { type: Schema.Types.Mixed, default: null },
    schedule: { type: scheduleSchema, required: true },
    priority: { type: Number, default: 50, min: 0, max: 100 },
    rotationWeight: { type: Number, default: 1, min: 1, max: 100 },
    status: { type: String, enum: AD_STATUSES, default: 'DRAFT' },
    approvalStatus: { type: String, enum: AD_APPROVAL_STATUSES, default: 'PENDING' },
    approvedBy: Schema.Types.ObjectId,
    approvedAt: Date,
    rejectionReason: String,
    createdBy: { type: Schema.Types.ObjectId, required: true },
    updatedBy: Schema.Types.ObjectId,
    deletedAt: { type: Date, default: null },
    version: { type: Number, default: 0 },
  },
  { ...base, collection: 'ad_advertisements' },
);
adSchema.index({ adNo: 1 }, { unique: true });
// Serving: live ads for a placement, best first.
adSchema.index({ status: 1, placementIds: 1, priority: -1 });
adSchema.index({ 'schedule.startAt': 1 });
adSchema.index({ 'schedule.endAt': 1 });
adSchema.index({ campaignId: 1 }, { partialFilterExpression: { campaignId: { $type: 'objectId' } } });
adSchema.index({ deletedAt: 1, createdAt: -1 });
adSchema.index({ 'creative.assetId': 1 });
adSchema.index({ title: 'text', advertiserName: 'text', adNo: 'text' });

/* ================================================================ creative assets */

export interface AdAssetDoc {
  _id: Types.ObjectId;
  storageKey: string;
  status: AdAssetStatus;
  fileName: string;
  mimeType: AdCreativeMimeType;
  fileSize: number;
  width: number | null;
  height: number | null;
  sha256?: string;
  rejectionReason?: string;
  uploadedBy: Types.ObjectId;
  /** Set when no ad references the asset any more; the cleanup job deletes it after a grace period. */
  orphanedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const adAssetSchema = new Schema<AdAssetDoc>(
  {
    storageKey: { type: String, required: true },
    status: { type: String, enum: AD_ASSET_STATUSES, default: 'PENDING_UPLOAD' },
    fileName: { type: String, required: true },
    mimeType: { type: String, enum: AD_CREATIVE_MIME_TYPES, required: true },
    fileSize: { type: Number, required: true },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    sha256: String,
    rejectionReason: String,
    uploadedBy: { type: Schema.Types.ObjectId, required: true },
    orphanedAt: { type: Date, default: null },
  },
  { ...base, collection: 'ad_assets' },
);
adAssetSchema.index({ status: 1, orphanedAt: 1 });
adAssetSchema.index({ status: 1, createdAt: 1 });

/* ================================================================ placements */

export interface AdPlacementDoc {
  _id: Types.ObjectId;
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
  /** Advertiser bookings per day; null = `ads.marketplace.defaultDailyCapacity`. */
  dailyCapacity: number | null;
  status: AdPlacementStatus;
  /** Fallback round-robin cursor when Redis is unavailable. */
  rrCursor: number;
  updatedBy?: Types.ObjectId;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export const adPlacementSchema = new Schema<AdPlacementDoc>(
  {
    placementId: { type: String, enum: AD_PLACEMENT_IDS, required: true },
    name: { type: String, required: true },
    description: String,
    location: { type: String, required: true },
    pages: { type: [String], enum: AD_PAGES, default: [] },
    recommendedSize: {
      type: new Schema({ width: Number, height: Number }, { _id: false }),
      required: true,
    },
    allowedFormats: { type: [String], enum: SUPPORTED_AD_TYPES, default: [] },
    supportedDevices: { type: [String], enum: AD_DEVICES, default: [] },
    maxAds: { type: Number, default: 1, min: 1, max: 5 },
    rotationStrategy: { type: String, enum: AD_ROTATION_STRATEGIES, default: 'PRIORITY' },
    dailyCapacity: { type: Number, default: null, min: 0, max: 50 },
    status: { type: String, enum: AD_PLACEMENT_STATUSES, default: 'ACTIVE' },
    rrCursor: { type: Number, default: 0 },
    updatedBy: Schema.Types.ObjectId,
    version: { type: Number, default: 0 },
  },
  { ...base, collection: 'ad_placements' },
);
adPlacementSchema.index({ placementId: 1 }, { unique: true });

/* ================================================================ packages */

/** Price list entry (subscription plan). Prices live only here; campaigns keep a snapshot. */
export interface AdPackageDoc {
  _id: Types.ObjectId;
  code: string;
  name: string;
  description?: string;
  pricingModel: AdPackagePricingModel;
  placementIds: AdPlacementId[];
  pricePaise: number;
  gstRateBp: number;
  minBudgetPaise?: number;
  /** One booking takes the whole placement for each day. */
  exclusive?: boolean;
  effectiveFrom: string;
  effectiveTo?: string;
  status: AdPackageStatus;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export const adPackageSchema = new Schema<AdPackageDoc>(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    description: String,
    pricingModel: { type: String, enum: AD_PACKAGE_PRICING_MODELS, required: true },
    placementIds: { type: [String], enum: AD_PLACEMENT_IDS, required: true },
    pricePaise: { type: Number, required: true, min: 1 },
    gstRateBp: { type: Number, required: true, min: 0 },
    minBudgetPaise: Number,
    exclusive: { type: Boolean, default: false },
    effectiveFrom: { type: String, required: true },
    effectiveTo: String,
    status: { type: String, enum: AD_PACKAGE_STATUSES, default: 'ACTIVE' },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    updatedBy: Schema.Types.ObjectId,
    version: { type: Number, default: 0 },
  },
  { ...base, collection: 'ad_packages' },
);
adPackageSchema.index({ code: 1 }, { unique: true });
adPackageSchema.index({ status: 1, pricingModel: 1 });
adPackageSchema.index({ placementIds: 1 });

/** The package terms frozen onto a campaign when the package is attached. */
export interface AdPackageSnapshotDoc {
  packageId: Types.ObjectId;
  code: string;
  name: string;
  pricingModel: AdPackagePricingModel;
  placementIds: AdPlacementId[];
  pricePaise: number;
  gstRateBp: number;
  minBudgetPaise?: number;
  exclusive?: boolean;
}

const packageSnapshotSchema = new Schema<AdPackageSnapshotDoc>(
  {
    packageId: { type: Schema.Types.ObjectId, required: true },
    code: { type: String, required: true },
    name: { type: String, required: true },
    pricingModel: { type: String, enum: AD_PACKAGE_PRICING_MODELS, required: true },
    placementIds: { type: [String], enum: AD_PLACEMENT_IDS, required: true },
    pricePaise: { type: Number, required: true },
    gstRateBp: { type: Number, required: true },
    minBudgetPaise: Number,
    exclusive: Boolean,
  },
  { _id: false },
);

/* ================================================================ campaigns */

export interface AdCampaignDoc {
  _id: Types.ObjectId;
  campaignNo: string;
  campaignName: string;
  description?: string;
  startDate: string;
  endDate: string;
  status: AdCampaignStatus;
  /** Reserved for the advertiser marketplace (DEVELOPMENT_PLAN Phase 8b). Always null for now. */
  advertiserId: Types.ObjectId | null;
  /** Package the campaign is sold on (terms frozen at attach time), or null. */
  packageSnapshot?: AdPackageSnapshotDoc | null;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  deletedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export const adCampaignSchema = new Schema<AdCampaignDoc>(
  {
    campaignNo: { type: String, required: true },
    campaignName: { type: String, required: true },
    description: String,
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    status: { type: String, enum: AD_CAMPAIGN_STATUSES, default: 'DRAFT' },
    advertiserId: { type: Schema.Types.ObjectId, default: null },
    packageSnapshot: { type: packageSnapshotSchema, default: null },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    updatedBy: Schema.Types.ObjectId,
    deletedAt: { type: Date, default: null },
    version: { type: Number, default: 0 },
  },
  { ...base, collection: 'ad_campaigns' },
);
adCampaignSchema.index({ campaignNo: 1 }, { unique: true });
adCampaignSchema.index({ deletedAt: 1, status: 1, startDate: 1 });
adCampaignSchema.index({ 'packageSnapshot.packageId': 1 }, { sparse: true });

/* ================================================================ raw events (TTL) */

/**
 * One row per counted impression or click. Deliberately holds no IP address, user agent,
 * fingerprint or user id. Rows expire at `expiresAt` (retention from `ads.eventRetentionDays`).
 */
export interface AdEventDoc {
  _id: Types.ObjectId;
  /** Hash of the counted view or click. `_id` is derived from it, so an event is stored once. */
  eventId: string;
  type: AdEventType;
  adId: Types.ObjectId;
  placementId: AdPlacementId;
  campaignId: Types.ObjectId | null;
  page: AdPage;
  pageCategory?: string;
  device: AdDevice;
  at: Date;
  /** Site-local calendar date (Asia/Kolkata), YYYY-MM-DD. */
  eventDate: string;
  /** False until the roll-up job has added this event to `ad_daily_stats`. */
  aggregated: boolean;
  expiresAt: Date;
}

export const adEventSchema = new Schema<AdEventDoc>(
  {
    eventId: { type: String, required: true },
    type: { type: String, enum: AD_EVENT_TYPES, required: true },
    adId: { type: Schema.Types.ObjectId, required: true },
    placementId: { type: String, enum: AD_PLACEMENT_IDS, required: true },
    campaignId: { type: Schema.Types.ObjectId, default: null },
    page: { type: String, enum: AD_PAGES, required: true },
    pageCategory: String,
    device: { type: String, enum: AD_DEVICES, required: true },
    at: { type: Date, required: true },
    eventDate: { type: String, required: true },
    aggregated: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
  },
  { collection: 'ad_events', versionKey: false },
);
adEventSchema.index({ eventId: 1 }, { unique: true });
adEventSchema.index({ adId: 1, eventDate: 1 });
adEventSchema.index({ placementId: 1, eventDate: 1 });
adEventSchema.index({ aggregated: 1, at: 1 }, { partialFilterExpression: { aggregated: false } });
adEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/* ================================================================ daily aggregates (kept) */

export interface AdDailyStatsDoc {
  _id: Types.ObjectId;
  date: string;
  adId: Types.ObjectId;
  placementId: AdPlacementId;
  device: AdDevice;
  campaignId: Types.ObjectId | null;
  impressions: number;
  clicks: number;
  updatedAt: Date;
}

export const adDailyStatsSchema = new Schema<AdDailyStatsDoc>(
  {
    date: { type: String, required: true },
    adId: { type: Schema.Types.ObjectId, required: true },
    placementId: { type: String, enum: AD_PLACEMENT_IDS, required: true },
    device: { type: String, enum: AD_DEVICES, required: true },
    campaignId: { type: Schema.Types.ObjectId, default: null },
    impressions: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
  },
  { collection: 'ad_daily_stats', versionKey: false, timestamps: { createdAt: false, updatedAt: true } },
);
adDailyStatsSchema.index({ date: 1, adId: 1, placementId: 1, device: 1 }, { unique: true });
adDailyStatsSchema.index({ adId: 1, date: 1 });
adDailyStatsSchema.index({ placementId: 1, date: 1 });
adDailyStatsSchema.index(
  { campaignId: 1, date: 1 },
  { partialFilterExpression: { campaignId: { $type: 'objectId' } } },
);

export const AD_MODELS = [
  { name: AD_MODEL, schema: adSchema },
  { name: AD_ASSET_MODEL, schema: adAssetSchema },
  { name: AD_PLACEMENT_MODEL, schema: adPlacementSchema },
  { name: AD_CAMPAIGN_MODEL, schema: adCampaignSchema },
  { name: AD_PACKAGE_MODEL, schema: adPackageSchema },
  { name: AD_EVENT_MODEL, schema: adEventSchema },
  { name: AD_DAILY_STATS_MODEL, schema: adDailyStatsSchema },
];
