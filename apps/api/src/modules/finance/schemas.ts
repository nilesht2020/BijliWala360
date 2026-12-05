import { Schema, Types } from 'mongoose';
import {
  INVOICE_STATUSES,
  PAYMENT_STATUSES,
  REFUND_STATUSES,
  type ChequeStatus,
  type InvoiceBasis,
  type InvoiceStatus,
  type OfflineMethod,
  type PaymentStatus,
  type ReconResult,
  type ReconSource,
  type RefundStatus,
  type SupplyType,
} from '@bijliwala/contracts';

/* Business finance collections (DATABASE §11). Registration payments stay in their own module and
   book (BR-FIN-01). */

export const INVOICE_MODEL = 'Invoice';
export const CREDIT_NOTE_MODEL = 'CreditNote';
export const BUSINESS_PAYMENT_MODEL = 'BusinessPayment';
export const ALLOCATION_MODEL = 'PaymentAllocation';
export const BUSINESS_REFUND_MODEL = 'BusinessRefund';
export const RECON_RUN_MODEL = 'ReconciliationRun';
export const RECON_ITEM_MODEL = 'ReconciliationItem';
export const BANK_LINE_MODEL = 'BankStatementLine';

/* ================================================================ invoices */

export interface InvoiceLineDoc {
  description: string;
  sacCode: string;
  quantity: number;
  unit: string;
  ratePaise: number;
  amountPaise: number;
  gstRateBp: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
}

export interface InvoiceDoc {
  _id: Types.ObjectId;
  invoiceNo?: string;
  financialYear?: string;
  companyId: Types.ObjectId;
  siteId?: Types.ObjectId;
  jobId: Types.ObjectId;
  quotationId?: Types.ObjectId;
  basis: InvoiceBasis;
  milestoneRef?: string;
  period?: { from: string; to: string };
  seller: { legalName: string; gstin: string; stateCode: string; address: string };
  buyer: { legalName: string; gstin?: string; stateCode: string; address: string };
  placeOfSupply: string;
  supplyType: SupplyType;
  lines: InvoiceLineDoc[];
  subtotalPaise: number;
  taxPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  creditedPaise: number;
  paidPaise: number;
  balancePaise: number;
  attendanceDays?: number;
  issueDate?: string;
  dueDate?: string;
  notes?: string;
  status: InvoiceStatus;
  issuedBy?: Types.ObjectId;
  cancelledReason?: string;
  lastReminderAt?: Date;
  pdf?: { key: string; rev: number };
  createdBy?: Types.ObjectId;
  version: number;
  createdAt: Date;
}

const lineSchema = new Schema<InvoiceLineDoc>(
  {
    description: String,
    sacCode: String,
    quantity: Number,
    unit: String,
    ratePaise: Number,
    amountPaise: Number,
    gstRateBp: Number,
    cgstPaise: Number,
    sgstPaise: Number,
    igstPaise: Number,
  },
  { _id: false },
);

export const invoiceSchema = new Schema<InvoiceDoc>(
  {
    invoiceNo: String,
    financialYear: String,
    companyId: { type: Schema.Types.ObjectId, required: true },
    siteId: Schema.Types.ObjectId,
    jobId: { type: Schema.Types.ObjectId, required: true },
    quotationId: Schema.Types.ObjectId,
    basis: { type: String, required: true },
    milestoneRef: String,
    period: { type: new Schema({ from: String, to: String }, { _id: false }) },
    seller: { type: Schema.Types.Mixed, required: true },
    buyer: { type: Schema.Types.Mixed, required: true },
    placeOfSupply: { type: String, required: true },
    supplyType: { type: String, required: true },
    lines: { type: [lineSchema], required: true },
    subtotalPaise: { type: Number, required: true },
    taxPaise: { type: Number, required: true },
    roundOffPaise: { type: Number, default: 0 },
    totalPaise: { type: Number, required: true },
    creditedPaise: { type: Number, default: 0 },
    paidPaise: { type: Number, default: 0 },
    balancePaise: { type: Number, required: true, min: 0 },
    attendanceDays: Number,
    issueDate: String,
    dueDate: String,
    notes: String,
    status: { type: String, enum: INVOICE_STATUSES, required: true },
    issuedBy: Schema.Types.ObjectId,
    cancelledReason: String,
    lastReminderAt: Date,
    pdf: { type: new Schema({ key: String, rev: Number }, { _id: false }) },
    createdBy: Schema.Types.ObjectId,
    version: { type: Number, default: 0 },
  },
  { collection: 'invoices', timestamps: true, versionKey: false },
);
invoiceSchema.index(
  { invoiceNo: 1 },
  { unique: true, partialFilterExpression: { invoiceNo: { $type: 'string' } } },
);
invoiceSchema.index({ companyId: 1, status: 1, dueDate: 1 });
invoiceSchema.index({ jobId: 1 });
invoiceSchema.index({ status: 1, dueDate: 1 });
// A milestone is invoiced once per job (cancelled or void invoices free it again).
invoiceSchema.index(
  { jobId: 1, milestoneRef: 1 },
  {
    unique: true,
    partialFilterExpression: {
      milestoneRef: { $type: 'string' },
      status: { $in: ['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE'] },
    },
    name: 'one_invoice_per_milestone',
  },
);

/* ================================================================ credit notes */

export interface CreditNoteDoc {
  _id: Types.ObjectId;
  creditNoteNo: string;
  financialYear: string;
  invoiceId: Types.ObjectId;
  companyId: Types.ObjectId;
  reason: string;
  taxablePaise: number;
  taxPaise: number;
  totalPaise: number;
  status: 'ISSUED';
  issuedBy: Types.ObjectId;
  createdAt: Date;
}

export const creditNoteSchema = new Schema<CreditNoteDoc>(
  {
    creditNoteNo: { type: String, required: true },
    financialYear: { type: String, required: true },
    invoiceId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    reason: { type: String, required: true },
    taxablePaise: { type: Number, required: true },
    taxPaise: { type: Number, required: true },
    totalPaise: { type: Number, required: true },
    status: { type: String, default: 'ISSUED' },
    issuedBy: { type: Schema.Types.ObjectId, required: true },
  },
  { collection: 'credit_notes', timestamps: true, versionKey: false },
);
creditNoteSchema.index({ creditNoteNo: 1 }, { unique: true });
creditNoteSchema.index({ invoiceId: 1 });

/* ================================================================ business payments */

export interface BusinessPaymentDoc {
  _id: Types.ObjectId;
  paymentNo: string;
  companyId: Types.ObjectId;
  mode: 'ONLINE' | 'OFFLINE';
  method?: OfflineMethod;
  intendedInvoiceIds: Types.ObjectId[];
  amountPaise: number;
  currency: 'INR';
  gateway?: { orderId: string; paymentId?: string; signatureVerifiedAt?: Date; method?: string };
  offline?: {
    reference: string;
    referenceKey: string;
    bank?: string;
    paidOn: string;
    proofDocId: Types.ObjectId;
    cheque?: {
      date: string;
      status: ChequeStatus;
      history: Array<{ status: string; at: Date; by: Types.ObjectId; note?: string }>;
    };
  };
  status: PaymentStatus;
  capturedPaise: number;
  allocatedPaise: number;
  unappliedPaise: number;
  refundedPaise: number;
  recordedBy: Types.ObjectId;
  recordedSide: 'COMPANY' | 'ADMIN';
  verifiedBy?: Types.ObjectId;
  verifiedAt?: Date;
  rejectionReason?: string;
  failureReason?: string;
  reconciliation?: { status: 'UNRECONCILED' | 'MATCHED' | 'EXCEPTION'; itemId?: Types.ObjectId };
  version: number;
  createdAt: Date;
}

export const businessPaymentSchema = new Schema<BusinessPaymentDoc>(
  {
    paymentNo: { type: String, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    mode: { type: String, enum: ['ONLINE', 'OFFLINE'], required: true },
    method: String,
    intendedInvoiceIds: { type: [Schema.Types.ObjectId], default: [] },
    amountPaise: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'INR' },
    gateway: {
      type: new Schema(
        { orderId: String, paymentId: String, signatureVerifiedAt: Date, method: String },
        { _id: false },
      ),
    },
    offline: { type: Schema.Types.Mixed },
    status: { type: String, enum: PAYMENT_STATUSES, required: true },
    capturedPaise: { type: Number, default: 0 },
    allocatedPaise: { type: Number, default: 0 },
    unappliedPaise: { type: Number, default: 0, min: 0 },
    refundedPaise: { type: Number, default: 0, min: 0 },
    recordedBy: { type: Schema.Types.ObjectId, required: true },
    recordedSide: { type: String, required: true },
    verifiedBy: Schema.Types.ObjectId,
    verifiedAt: Date,
    rejectionReason: String,
    failureReason: String,
    reconciliation: { type: new Schema({ status: String, itemId: Schema.Types.ObjectId }, { _id: false }) },
    version: { type: Number, default: 0 },
  },
  { collection: 'business_payments', timestamps: true, versionKey: false },
);
businessPaymentSchema.index({ paymentNo: 1 }, { unique: true });
businessPaymentSchema.index(
  { 'gateway.orderId': 1 },
  { unique: true, partialFilterExpression: { 'gateway.orderId': { $type: 'string' } } },
);
businessPaymentSchema.index(
  { 'gateway.paymentId': 1 },
  { unique: true, partialFilterExpression: { 'gateway.paymentId': { $type: 'string' } } },
);
// FR-BPAY-07: the same UTR or cheque number and bank cannot be recorded twice.
businessPaymentSchema.index(
  { 'offline.referenceKey': 1 },
  {
    unique: true,
    partialFilterExpression: {
      'offline.referenceKey': { $type: 'string' },
      status: { $in: ['PENDING_VERIFICATION', 'SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
    },
    name: 'unique_offline_reference',
  },
);
businessPaymentSchema.index({ companyId: 1, createdAt: -1 });
businessPaymentSchema.index({ status: 1, mode: 1, createdAt: 1 });
businessPaymentSchema.index({ 'reconciliation.status': 1 }, { sparse: true });
businessPaymentSchema.index(
  { unappliedPaise: 1 },
  { partialFilterExpression: { unappliedPaise: { $gt: 0 } } },
);

/* ================================================================ allocations */

export interface AllocationDoc {
  _id: Types.ObjectId;
  paymentId: Types.ObjectId;
  invoiceId: Types.ObjectId;
  companyId: Types.ObjectId;
  amountPaise: number;
  allocatedBy: string;
  allocatedAt: Date;
  reversedAt?: Date;
  reversedBy?: Types.ObjectId;
  reversalReason?: string;
}

export const allocationSchema = new Schema<AllocationDoc>(
  {
    paymentId: { type: Schema.Types.ObjectId, required: true },
    invoiceId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    allocatedBy: { type: String, required: true },
    allocatedAt: { type: Date, required: true },
    reversedAt: Date,
    reversedBy: Schema.Types.ObjectId,
    reversalReason: String,
  },
  { collection: 'payment_allocations', versionKey: false },
);
allocationSchema.index({ paymentId: 1 });
allocationSchema.index({ invoiceId: 1 });

/* ================================================================ business refunds */

export interface BusinessRefundDoc {
  _id: Types.ObjectId;
  paymentId: Types.ObjectId;
  companyId: Types.ObjectId;
  amountPaise: number;
  reason: string;
  mode: 'ONLINE' | 'OFFLINE';
  status: RefundStatus;
  gatewayRefundId?: string;
  offlineReference?: string;
  requestedBy: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  processedAt?: Date;
  failureReason?: string;
  version: number;
  createdAt: Date;
}

export const businessRefundSchema = new Schema<BusinessRefundDoc>(
  {
    paymentId: { type: Schema.Types.ObjectId, required: true },
    companyId: { type: Schema.Types.ObjectId, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true },
    mode: { type: String, enum: ['ONLINE', 'OFFLINE'], required: true },
    status: { type: String, enum: REFUND_STATUSES, required: true },
    gatewayRefundId: String,
    offlineReference: String,
    requestedBy: { type: Schema.Types.ObjectId, required: true },
    approvedBy: Schema.Types.ObjectId,
    processedAt: Date,
    failureReason: String,
    version: { type: Number, default: 0 },
  },
  { collection: 'business_refunds', timestamps: true, versionKey: false },
);
businessRefundSchema.index({ paymentId: 1 });
businessRefundSchema.index(
  { gatewayRefundId: 1 },
  { unique: true, partialFilterExpression: { gatewayRefundId: { $type: 'string' } } },
);
businessRefundSchema.index({ status: 1, createdAt: 1 });

/* ================================================================ reconciliation */

export interface ReconRunDoc {
  _id: Types.ObjectId;
  runNo: string;
  source: ReconSource;
  period: { from: string; to: string };
  statementDocId?: Types.ObjectId;
  columnMapping?: Record<string, string>;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  counts: { total: number; matched: number; unmatched: number; exceptions: number; resolved: number };
  startedBy?: Types.ObjectId;
  startedAt: Date;
  completedAt?: Date;
  error?: string;
}

export const reconRunSchema = new Schema<ReconRunDoc>(
  {
    runNo: { type: String, required: true },
    source: { type: String, required: true },
    period: { type: new Schema({ from: String, to: String }, { _id: false }), required: true },
    statementDocId: Schema.Types.ObjectId,
    columnMapping: Schema.Types.Mixed,
    status: { type: String, required: true },
    counts: { type: Schema.Types.Mixed, required: true },
    startedBy: Schema.Types.ObjectId,
    startedAt: { type: Date, required: true },
    completedAt: Date,
    error: String,
  },
  { collection: 'reconciliation_runs', versionKey: false },
);
reconRunSchema.index({ runNo: 1 }, { unique: true });
reconRunSchema.index({ source: 1, 'period.from': -1 });

export interface ReconItemDoc {
  _id: Types.ObjectId;
  runId: Types.ObjectId;
  externalRef?: string;
  externalAmountPaise?: number;
  externalDate?: string;
  externalStatus?: string;
  description?: string;
  local?: {
    domain: 'REGISTRATION' | 'BUSINESS';
    paymentId: Types.ObjectId;
    amountPaise: number;
    status: string;
  };
  bankLineId?: Types.ObjectId;
  result: ReconResult;
  matchMethod?: 'AUTO_REF' | 'AUTO_AMOUNT_DATE' | 'MANUAL';
  resolution?: { status: 'RESOLVED'; note: string; by: Types.ObjectId; at: Date };
}

export const reconItemSchema = new Schema<ReconItemDoc>(
  {
    runId: { type: Schema.Types.ObjectId, required: true },
    externalRef: String,
    externalAmountPaise: Number,
    externalDate: String,
    externalStatus: String,
    description: String,
    local: { type: Schema.Types.Mixed },
    bankLineId: Schema.Types.ObjectId,
    result: { type: String, required: true },
    matchMethod: String,
    resolution: { type: Schema.Types.Mixed },
  },
  { collection: 'reconciliation_items', versionKey: false },
);
reconItemSchema.index({ runId: 1, result: 1 });
reconItemSchema.index({ 'local.paymentId': 1 }, { sparse: true });
reconItemSchema.index({ externalRef: 1 }, { sparse: true });

export interface BankLineDoc {
  _id: Types.ObjectId;
  runId: Types.ObjectId;
  lineNo: number;
  txnDate: string;
  description: string;
  reference?: string;
  debitPaise: number;
  creditPaise: number;
  balancePaise?: number;
  status: 'UNMATCHED' | 'MATCHED' | 'IGNORED';
  hash: string;
}

export const bankLineSchema = new Schema<BankLineDoc>(
  {
    runId: { type: Schema.Types.ObjectId, required: true },
    lineNo: { type: Number, required: true },
    txnDate: { type: String, required: true },
    description: { type: String, default: '' },
    reference: String,
    debitPaise: { type: Number, default: 0 },
    creditPaise: { type: Number, default: 0 },
    balancePaise: Number,
    status: { type: String, required: true },
    hash: { type: String, required: true },
  },
  { collection: 'bank_statement_lines', versionKey: false },
);
bankLineSchema.index({ runId: 1, status: 1 });
// The same statement line is never imported twice.
bankLineSchema.index({ hash: 1 }, { unique: true });

export const FINANCE_OPS_SCHEMAS = [
  { name: INVOICE_MODEL, schema: invoiceSchema },
  { name: CREDIT_NOTE_MODEL, schema: creditNoteSchema },
  { name: BUSINESS_PAYMENT_MODEL, schema: businessPaymentSchema },
  { name: ALLOCATION_MODEL, schema: allocationSchema },
  { name: BUSINESS_REFUND_MODEL, schema: businessRefundSchema },
  { name: RECON_RUN_MODEL, schema: reconRunSchema },
  { name: RECON_ITEM_MODEL, schema: reconItemSchema },
  { name: BANK_LINE_MODEL, schema: bankLineSchema },
];
