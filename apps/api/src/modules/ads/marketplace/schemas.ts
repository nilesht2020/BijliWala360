import { Schema, type Types } from 'mongoose';
import {
  AD_DEVICES,
  AD_OBJECTIVES,
  AD_PAYMENT_STATUSES,
  AD_PLACEMENT_IDS,
  AD_REFUND_STATUSES,
  ADV_CAMPAIGN_STATUSES,
  ADVERTISER_STATUSES,
  type AdDevice,
  type AdObjective,
  type AdPaymentStatus,
  type AdPlacementId,
  type AdRefundStatus,
  type AdvCampaignStatus,
  type AdvertiserStatus,
  type GstAddress,
} from '@bijliwala/contracts';
import type { AdPackageSnapshotDoc } from '../schemas';

/**
 * Advertiser marketplace collections (DATABASE §15.12, DEVELOPMENT_PLAN Phase 8b). A paid campaign
 * is copied into the Phase 8a `ad_campaigns` and `ad_advertisements` collections for serving.
 */

export const ADVERTISER_MODEL = 'Advertiser';
export const AD_PRODUCT_CATEGORY_MODEL = 'AdProductCategory';
export const ADV_CAMPAIGN_MODEL = 'AdvertiserCampaign';
export const AD_INVENTORY_MODEL = 'AdSlotInventory';
export const AD_PAYMENT_MODEL = 'AdPayment';
export const AD_INVOICE_MODEL = 'AdInvoice';
export const AD_REFUND_MODEL = 'AdRefund';

const base = { timestamps: true, versionKey: false } as const;

const gstAddressSchema = new Schema<GstAddress>(
  {
    line1: { type: String, required: true },
    line2: String,
    city: { type: String, required: true },
    state: { type: String, required: true },
    stateCode: { type: String, required: true },
    pincode: { type: String, required: true },
    country: { type: String, default: 'IN' },
    stateId: String,
    districtId: String,
    cityId: String,
  },
  { _id: false },
);

/* ================================================================ advertisers */

export interface AdvertiserDoc {
  _id: Types.ObjectId;
  advertiserNo: string;
  companyName: string;
  brandName: string;
  contactPerson: string;
  designation?: string;
  email: string;
  website?: string;
  gstin?: string;
  address: GstAddress;
  categoryIds: Types.ObjectId[];
  description: string;
  logoAssetId?: Types.ObjectId;
  /** The account that registered (gets ADVERTISER_ADMIN). */
  primaryUserId: Types.ObjectId;
  status: AdvertiserStatus;
  statusReason?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export const advertiserSchema = new Schema<AdvertiserDoc>(
  {
    advertiserNo: { type: String, required: true },
    companyName: { type: String, required: true },
    brandName: { type: String, required: true },
    contactPerson: { type: String, required: true },
    designation: String,
    email: { type: String, required: true },
    website: String,
    gstin: String,
    address: { type: gstAddressSchema, required: true },
    categoryIds: { type: [Schema.Types.ObjectId], default: [] },
    description: { type: String, required: true },
    logoAssetId: Schema.Types.ObjectId,
    primaryUserId: { type: Schema.Types.ObjectId, required: true },
    status: { type: String, enum: ADVERTISER_STATUSES, default: 'PENDING' },
    statusReason: String,
    reviewedBy: Schema.Types.ObjectId,
    reviewedAt: Date,
    version: { type: Number, default: 0 },
  },
  { ...base, collection: 'advertisers' },
);
advertiserSchema.index({ advertiserNo: 1 }, { unique: true });
advertiserSchema.index({ primaryUserId: 1 }, { unique: true });
advertiserSchema.index(
  { gstin: 1 },
  { unique: true, partialFilterExpression: { gstin: { $type: 'string' } } },
);
advertiserSchema.index({ status: 1, createdAt: -1 });
advertiserSchema.index({ logoAssetId: 1 }, { sparse: true });

/* ================================================================ product categories (FR-ADV-03) */

export interface AdProductCategoryDoc {
  _id: Types.ObjectId;
  code: string;
  name: string;
  active: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

export const adProductCategorySchema = new Schema<AdProductCategoryDoc>(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 100 },
  },
  { ...base, collection: 'ad_product_categories' },
);
adProductCategorySchema.index({ code: 1 }, { unique: true });

/* ================================================================ advertiser campaigns (FR-CAMP-*) */

export interface AdvCreativeDoc {
  headline?: string;
  altText: string;
  desktopAssetId: Types.ObjectId;
  mobileAssetId?: Types.ObjectId;
  destinationUrl: string;
  callToAction?: string;
}

export interface AdvHistoryDoc {
  status: AdvCampaignStatus;
  at: Date;
  byUserId?: Types.ObjectId;
  bySide: 'ADVERTISER' | 'STAFF' | 'SYSTEM';
  note?: string;
}

export interface AdvCampaignDoc {
  _id: Types.ObjectId;
  campaignNo: string;
  advertiserId: Types.ObjectId;
  name: string;
  objective: AdObjective;
  placementIds: AdPlacementId[];
  startDate: string;
  endDate: string;
  targeting: { states: string[]; devices: AdDevice[] };
  creative: AdvCreativeDoc;
  packageSnapshot: AdPackageSnapshotDoc;
  budgetPaise?: number;
  /** Price frozen at submission; paid in full before the campaign is scheduled. */
  price: { days: number; units: number; subtotalPaise: number; gstPaise: number; totalPaise: number } | null;
  status: AdvCampaignStatus;
  reviewNote?: string;
  history: AdvHistoryDoc[];
  /** Inventory days currently held: placement × date pairs (released on expiry, stop or lapse). */
  reserved: Array<{ placementId: AdPlacementId; date: string }>;
  reservedExclusive: boolean;
  paymentDueAt?: Date;
  paidAt?: Date;
  /** Ad-engine campaign and ads created on payment. */
  adCampaignId?: Types.ObjectId;
  adIds: Types.ObjectId[];
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  deletedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const advCreativeSchema = new Schema<AdvCreativeDoc>(
  {
    headline: String,
    altText: { type: String, required: true },
    desktopAssetId: { type: Schema.Types.ObjectId, required: true },
    mobileAssetId: Schema.Types.ObjectId,
    destinationUrl: { type: String, required: true },
    callToAction: String,
  },
  { _id: false },
);

const advHistorySchema = new Schema<AdvHistoryDoc>(
  {
    status: { type: String, enum: ADV_CAMPAIGN_STATUSES, required: true },
    at: { type: Date, required: true },
    byUserId: Schema.Types.ObjectId,
    bySide: { type: String, enum: ['ADVERTISER', 'STAFF', 'SYSTEM'], required: true },
    note: String,
  },
  { _id: false },
);

const priceSchema = new Schema(
  {
    days: Number,
    units: Number,
    subtotalPaise: Number,
    gstPaise: Number,
    totalPaise: Number,
  },
  { _id: false },
);

export const advCampaignSchema = new Schema<AdvCampaignDoc>(
  {
    campaignNo: { type: String, required: true },
    advertiserId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    objective: { type: String, enum: AD_OBJECTIVES, required: true },
    placementIds: { type: [String], enum: AD_PLACEMENT_IDS, required: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    targeting: {
      type: new Schema(
        {
          states: { type: [String], default: [] },
          devices: { type: [String], enum: AD_DEVICES, default: [] },
        },
        { _id: false },
      ),
      default: () => ({ states: [], devices: [] }),
    },
    creative: { type: advCreativeSchema, required: true },
    // Same shape as `ad_campaigns.packageSnapshot`; stored as plain data.
    packageSnapshot: { type: Schema.Types.Mixed, required: true },
    budgetPaise: Number,
    price: { type: priceSchema, default: null },
    status: { type: String, enum: ADV_CAMPAIGN_STATUSES, default: 'DRAFT' },
    reviewNote: String,
    history: { type: [advHistorySchema], default: [] },
    reserved: {
      type: [
        new Schema({ placementId: { type: String, enum: AD_PLACEMENT_IDS }, date: String }, { _id: false }),
      ],
      default: [],
    },
    reservedExclusive: { type: Boolean, default: false },
    paymentDueAt: Date,
    paidAt: Date,
    adCampaignId: Schema.Types.ObjectId,
    adIds: { type: [Schema.Types.ObjectId], default: [] },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    updatedBy: Schema.Types.ObjectId,
    deletedAt: { type: Date, default: null },
    version: { type: Number, default: 0 },
  },
  { ...base, collection: 'advertiser_campaigns' },
);
advCampaignSchema.index({ campaignNo: 1 }, { unique: true });
advCampaignSchema.index({ advertiserId: 1, deletedAt: 1, createdAt: -1 });
advCampaignSchema.index({ status: 1, deletedAt: 1, createdAt: -1 });
advCampaignSchema.index({ status: 1, paymentDueAt: 1 });
advCampaignSchema.index({ status: 1, startDate: 1 });
advCampaignSchema.index({ status: 1, endDate: 1 });
advCampaignSchema.index({ 'creative.desktopAssetId': 1 });
advCampaignSchema.index({ 'creative.mobileAssetId': 1 }, { sparse: true });

/* ================================================================ inventory (per placement per day) */

/**
 * One row per placement per IST day that has ever been booked. `reserved` only moves through
 * conditional increments (`reserved < capacity`, and `exclusive: false`), so two approvals can never
 * oversell a day (AC-13).
 */
export interface AdInventoryDoc {
  _id: Types.ObjectId;
  placementId: AdPlacementId;
  date: string;
  reserved: number;
  exclusive: boolean;
  updatedAt: Date;
}

export const adInventorySchema = new Schema<AdInventoryDoc>(
  {
    placementId: { type: String, enum: AD_PLACEMENT_IDS, required: true },
    date: { type: String, required: true },
    reserved: { type: Number, default: 0, min: 0 },
    exclusive: { type: Boolean, default: false },
  },
  { collection: 'ad_slot_inventory', versionKey: false, timestamps: { createdAt: false, updatedAt: true } },
);
adInventorySchema.index({ placementId: 1, date: 1 }, { unique: true });

/* ================================================================ payments (ADVERTISING domain) */

export interface AdPaymentDoc {
  _id: Types.ObjectId;
  paymentNo: string;
  advertiserId: Types.ObjectId;
  campaignId: Types.ObjectId;
  amountPaise: number;
  subtotalPaise: number;
  gstPaise: number;
  status: AdPaymentStatus;
  gateway: {
    orderId: string;
    paymentId?: string;
    method?: string;
    signatureVerifiedAt?: Date;
  };
  refundedPaise: number;
  needsRefund: boolean;
  failureReason?: string;
  paidAt?: Date;
  invoiceId?: Types.ObjectId;
  createdBy: Types.ObjectId;
  reconciliation: { status: 'UNRECONCILED' | 'MATCHED' | 'EXCEPTION' };
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export const adPaymentSchema = new Schema<AdPaymentDoc>(
  {
    paymentNo: { type: String, required: true },
    advertiserId: { type: Schema.Types.ObjectId, required: true },
    campaignId: { type: Schema.Types.ObjectId, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    subtotalPaise: { type: Number, required: true },
    gstPaise: { type: Number, required: true },
    status: { type: String, enum: AD_PAYMENT_STATUSES, default: 'CREATED' },
    gateway: {
      type: new Schema(
        { orderId: String, paymentId: String, method: String, signatureVerifiedAt: Date },
        { _id: false },
      ),
      required: true,
    },
    refundedPaise: { type: Number, default: 0, min: 0 },
    needsRefund: { type: Boolean, default: false },
    failureReason: String,
    paidAt: Date,
    invoiceId: Schema.Types.ObjectId,
    createdBy: { type: Schema.Types.ObjectId, required: true },
    reconciliation: {
      type: new Schema({ status: { type: String, default: 'UNRECONCILED' } }, { _id: false }),
      default: () => ({ status: 'UNRECONCILED' }),
    },
    version: { type: Number, default: 0 },
  },
  { ...base, collection: 'ad_payments' },
);
adPaymentSchema.index({ paymentNo: 1 }, { unique: true });
adPaymentSchema.index({ 'gateway.orderId': 1 }, { unique: true });
adPaymentSchema.index(
  { 'gateway.paymentId': 1 },
  { unique: true, partialFilterExpression: { 'gateway.paymentId': { $type: 'string' } } },
);
adPaymentSchema.index({ advertiserId: 1, createdAt: -1 });
adPaymentSchema.index({ campaignId: 1, createdAt: -1 });
adPaymentSchema.index({ status: 1, createdAt: -1 });
// At most one successful payment per campaign (a second capture is flagged for refund instead).
adPaymentSchema.index(
  { campaignId: 1 },
  { unique: true, partialFilterExpression: { status: 'SUCCESS', needsRefund: false } },
);

/* ================================================================ invoices (separate GST series) */

export interface AdInvoiceDoc {
  _id: Types.ObjectId;
  invoiceNo: string;
  financialYear: string;
  advertiserId: Types.ObjectId;
  campaignId: Types.ObjectId;
  paymentId: Types.ObjectId;
  issueDate: string;
  seller: { legalName: string; gstin: string; stateCode: string; address: string };
  buyer: { legalName: string; gstin?: string; address: string; stateCode: string };
  placeOfSupply: string;
  supplyType: 'INTRA' | 'INTER';
  lines: Array<{
    description: string;
    sacCode: string;
    quantity: number;
    unit: string;
    amountPaise: number;
    gstRateBp: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
  }>;
  subtotalPaise: number;
  taxPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  pdf?: { key: string };
  createdAt: Date;
  updatedAt: Date;
}

export const adInvoiceSchema = new Schema<AdInvoiceDoc>(
  {
    invoiceNo: { type: String, required: true },
    financialYear: { type: String, required: true },
    advertiserId: { type: Schema.Types.ObjectId, required: true },
    campaignId: { type: Schema.Types.ObjectId, required: true },
    paymentId: { type: Schema.Types.ObjectId, required: true },
    issueDate: { type: String, required: true },
    seller: { type: Schema.Types.Mixed, required: true },
    buyer: { type: Schema.Types.Mixed, required: true },
    placeOfSupply: { type: String, required: true },
    supplyType: { type: String, enum: ['INTRA', 'INTER'], required: true },
    lines: { type: Schema.Types.Mixed, default: [] },
    subtotalPaise: { type: Number, required: true },
    taxPaise: { type: Number, required: true },
    roundOffPaise: { type: Number, default: 0 },
    totalPaise: { type: Number, required: true },
    pdf: { type: new Schema({ key: String }, { _id: false }), default: undefined },
  },
  { ...base, collection: 'ad_invoices' },
);
adInvoiceSchema.index({ invoiceNo: 1 }, { unique: true });
adInvoiceSchema.index({ paymentId: 1 }, { unique: true });
adInvoiceSchema.index({ advertiserId: 1, createdAt: -1 });

/* ================================================================ refunds (FR-CAMP-07) */

export interface AdRefundDoc {
  _id: Types.ObjectId;
  refundNo: string;
  paymentId: Types.ObjectId;
  campaignId: Types.ObjectId;
  advertiserId: Types.ObjectId;
  amountPaise: number;
  reason: string;
  status: AdRefundStatus;
  requestedBy: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  rejectionReason?: string;
  gatewayRefundId?: string;
  processedAt?: Date;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export const adRefundSchema = new Schema<AdRefundDoc>(
  {
    refundNo: { type: String, required: true },
    paymentId: { type: Schema.Types.ObjectId, required: true },
    campaignId: { type: Schema.Types.ObjectId, required: true },
    advertiserId: { type: Schema.Types.ObjectId, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true },
    status: { type: String, enum: AD_REFUND_STATUSES, default: 'REQUESTED' },
    requestedBy: { type: Schema.Types.ObjectId, required: true },
    approvedBy: Schema.Types.ObjectId,
    rejectionReason: String,
    gatewayRefundId: String,
    processedAt: Date,
    version: { type: Number, default: 0 },
  },
  { ...base, collection: 'ad_refunds' },
);
adRefundSchema.index({ refundNo: 1 }, { unique: true });
adRefundSchema.index({ paymentId: 1, status: 1 });
adRefundSchema.index({ status: 1, createdAt: -1 });
adRefundSchema.index(
  { gatewayRefundId: 1 },
  { unique: true, partialFilterExpression: { gatewayRefundId: { $type: 'string' } } },
);

export const MARKETPLACE_MODELS = [
  { name: ADVERTISER_MODEL, schema: advertiserSchema },
  { name: AD_PRODUCT_CATEGORY_MODEL, schema: adProductCategorySchema },
  { name: ADV_CAMPAIGN_MODEL, schema: advCampaignSchema },
  { name: AD_INVENTORY_MODEL, schema: adInventorySchema },
  { name: AD_PAYMENT_MODEL, schema: adPaymentSchema },
  { name: AD_INVOICE_MODEL, schema: adInvoiceSchema },
  { name: AD_REFUND_MODEL, schema: adRefundSchema },
];
