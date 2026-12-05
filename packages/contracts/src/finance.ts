import { z } from 'zod';
import { localDateSchema, objectIdSchema, paginationQuerySchema, paiseSchema } from './common';
import {
  INVOICE_STATUSES,
  OFFLINE_METHODS,
  PAYMENT_STATUSES,
  REFUND_STATUSES,
  type ChequeStatus,
  type InvoiceStatus,
  type OfflineMethod,
  type PaymentStatus,
  type RefundStatus,
} from './enums';
import type { SupplyType } from './tax';

/* ================================================================ invoices (FR-INVC-01..05, FR-BIL-01..03) */

export const INVOICE_BASES = ['MILESTONE', 'ATTENDANCE'] as const;
export type InvoiceBasis = (typeof INVOICE_BASES)[number];

/** Invoices that can still receive money. */
export const PAYABLE_INVOICE_STATUSES: readonly InvoiceStatus[] = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'];

export const invoiceGenerateSchema = z
  .object({
    basis: z.enum(INVOICE_BASES),
    /** MILESTONE: `ADVANCE` or the milestone label from the accepted quotation's payment terms. */
    milestoneRef: z.string().trim().min(1).max(100).optional(),
    /** ATTENDANCE: the billing period. */
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
  })
  .strict()
  .refine((v) => v.basis !== 'MILESTONE' || !!v.milestoneRef, {
    path: ['milestoneRef'],
    message: 'Choose the milestone',
  })
  .refine((v) => v.basis !== 'ATTENDANCE' || (!!v.from && !!v.to && v.to >= v.from), {
    path: ['to'],
    message: 'Choose a period whose end is on or after its start',
  });
export type InvoiceGenerateInput = z.infer<typeof invoiceGenerateSchema>;

export const invoiceUpdateSchema = z
  .object({ dueDate: localDateSchema, notes: z.string().trim().max(2000) })
  .partial()
  .strict();

export const invoiceReasonSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const creditNoteCreateSchema = z
  .object({
    /** Taxable amount to credit; GST is added in the invoice's proportions. */
    taxablePaise: paiseSchema.refine((v) => v > 0, 'Enter an amount'),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
export type CreditNoteCreateInput = z.infer<typeof creditNoteCreateSchema>;

export const billingRunSchema = z
  .object({ from: localDateSchema, to: localDateSchema, companyId: objectIdSchema.optional() })
  .strict()
  .refine((v) => v.to >= v.from, { path: ['to'], message: 'The end must be on or after the start' });

export const invoiceListQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(INVOICE_STATUSES).optional(),
    companyId: objectIdSchema.optional(),
    jobId: objectIdSchema.optional(),
    overdue: z.enum(['true', 'false']).optional(),
  })
  .strict();

export const companyInvoiceListQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(INVOICE_STATUSES).optional(), payable: z.enum(['true', 'false']).optional() })
  .strict();

export interface InvoiceLineView {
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

export interface InvoiceView {
  id: string;
  invoiceNo?: string;
  financialYear?: string;
  companyId: string;
  companyName?: string;
  jobId: string;
  jobNo?: string;
  basis: InvoiceBasis;
  milestoneRef?: string;
  period?: { from: string; to: string };
  seller: { legalName: string; gstin: string; stateCode: string; address: string };
  buyer: { legalName: string; gstin?: string; stateCode: string; address: string };
  placeOfSupply: string;
  supplyType: SupplyType;
  lines: InvoiceLineView[];
  subtotalPaise: number;
  taxPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  creditedPaise: number;
  paidPaise: number;
  balancePaise: number;
  issueDate?: string;
  dueDate?: string;
  notes?: string;
  status: InvoiceStatus;
  cancelledReason?: string;
  attendanceDays?: number;
  creditNotes: Array<{
    id: string;
    creditNoteNo: string;
    totalPaise: number;
    reason: string;
    issuedAt: string;
  }>;
  payments: Array<{ paymentId: string; paymentNo: string; amountPaise: number; at: string }>;
  createdAt: string;
  version: number;
}

/* ================================================================ business payments (FR-BPAY-01..09) */

export const onlinePaymentSchema = z
  .object({
    invoiceIds: z.array(objectIdSchema).min(1, 'Choose at least one invoice').max(50),
    /** Pay less than the full balance; never more. */
    amountPaise: paiseSchema.optional(),
  })
  .strict();
export type OnlinePaymentInput = z.infer<typeof onlinePaymentSchema>;

export const businessOfflinePaymentSchema = z
  .object({
    method: z.enum(OFFLINE_METHODS),
    amountPaise: paiseSchema.refine((v) => v > 0, 'Enter the amount'),
    reference: z.string().trim().min(4, 'Enter the UTR, cheque or transaction number').max(40),
    bank: z.string().trim().max(80).optional(),
    paidOn: localDateSchema,
    proofDocId: objectIdSchema,
    invoiceIds: z.array(objectIdSchema).max(50).default([]),
    chequeDate: localDateSchema.optional(),
  })
  .strict()
  .refine((v) => v.method !== 'CHEQUE' || !!v.chequeDate, {
    path: ['chequeDate'],
    message: 'Enter the cheque date',
  });
export type BusinessOfflinePaymentInput = z.input<typeof businessOfflinePaymentSchema>;

export const adminOfflinePaymentSchema = z
  .object({
    companyId: objectIdSchema,
    method: z.enum(OFFLINE_METHODS),
    amountPaise: paiseSchema.refine((v) => v > 0, 'Enter the amount'),
    reference: z.string().trim().min(4).max(40),
    bank: z.string().trim().max(80).optional(),
    paidOn: localDateSchema,
    proofDocId: objectIdSchema,
    invoiceIds: z.array(objectIdSchema).max(50).default([]),
    chequeDate: localDateSchema.optional(),
  })
  .strict();

export const allocationsSchema = z
  .object({
    allocations: z
      .array(z.object({ invoiceId: objectIdSchema, amountPaise: paiseSchema.refine((v) => v > 0) }).strict())
      .min(1)
      .max(50),
  })
  .strict();
export type AllocationsInput = z.infer<typeof allocationsSchema>;

export const paymentVerifySchema = z
  .object({ allocations: allocationsSchema.shape.allocations.optional() })
  .strict();

export const chequeStatusSchema = z
  .object({
    status: z.enum(['DEPOSITED', 'CLEARED', 'BOUNCED']),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const paymentReasonSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const businessPaymentListQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(PAYMENT_STATUSES).optional(),
    mode: z.enum(['ONLINE', 'OFFLINE']).optional(),
    method: z.enum(OFFLINE_METHODS).optional(),
    companyId: objectIdSchema.optional(),
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
  })
  .strict();

export interface PaymentAllocationView {
  id: string;
  invoiceId: string;
  invoiceNo?: string;
  amountPaise: number;
  allocatedAt: string;
  reversedAt?: string;
}

export interface BusinessPaymentView {
  id: string;
  paymentNo: string;
  companyId: string;
  companyName?: string;
  mode: 'ONLINE' | 'OFFLINE';
  method?: OfflineMethod;
  amountPaise: number;
  currency: 'INR';
  status: PaymentStatus;
  /** FR-PMT-02 label: PENDING, INITIATED, SUCCESSFUL, FAILED, REFUNDED, PARTIALLY_REFUNDED. */
  displayStatus: string;
  gateway?: { orderId: string; paymentId?: string; method?: string };
  offline?: {
    reference: string;
    bank?: string;
    paidOn: string;
    proofDocId: string;
    cheque?: {
      date: string;
      status: ChequeStatus;
      history: Array<{ status: string; at: string; note?: string }>;
    };
  };
  capturedPaise: number;
  allocatedPaise: number;
  unappliedPaise: number;
  refundedPaise: number;
  intendedInvoiceIds: string[];
  allocations: PaymentAllocationView[];
  recordedBy: string;
  verifiedBy?: string;
  verifiedAt?: string;
  rejectionReason?: string;
  reconciliation?: { status: 'UNRECONCILED' | 'MATCHED' | 'EXCEPTION' };
  createdAt: string;
  version: number;
}

export const businessRefundSchema = z
  .object({
    amountPaise: paiseSchema.refine((v) => v > 0, 'Enter the amount'),
    reason: z.string().trim().min(3).max(500),
    mode: z.enum(['ONLINE', 'OFFLINE']).optional(),
  })
  .strict();
export type BusinessRefundInput = z.infer<typeof businessRefundSchema>;

export const businessOfflineRefundCompleteSchema = z
  .object({ reference: z.string().trim().min(4).max(60), proofDocId: objectIdSchema.optional() })
  .strict();

export const businessRefundListQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(REFUND_STATUSES).optional() })
  .strict();

export interface BusinessRefundView {
  id: string;
  paymentId: string;
  paymentNo?: string;
  companyId: string;
  companyName?: string;
  amountPaise: number;
  reason: string;
  mode: 'ONLINE' | 'OFFLINE';
  status: RefundStatus;
  gatewayRefundId?: string;
  offlineReference?: string;
  requestedBy: string;
  approvedBy?: string;
  processedAt?: string;
  failureReason?: string;
  createdAt: string;
}

/* ================================================================ reconciliation (FR-REC-01..05) */

export const RECON_SOURCES = ['RAZORPAY_PAYMENTS', 'BANK_STATEMENT'] as const;
export type ReconSource = (typeof RECON_SOURCES)[number];
export const RECON_RESULTS = [
  'MATCHED',
  'MISSING_LOCAL',
  'MISSING_EXTERNAL',
  'AMOUNT_MISMATCH',
  'STATUS_MISMATCH',
  'UNMATCHED',
] as const;
export type ReconResult = (typeof RECON_RESULTS)[number];

export const gatewayReconSchema = z
  .object({ from: localDateSchema, to: localDateSchema })
  .strict()
  .refine((v) => v.to >= v.from, { path: ['to'], message: 'The end must be on or after the start' });

export const STATEMENT_FIELDS = [
  'date',
  'description',
  'reference',
  'credit',
  'debit',
  'amount',
  'balance',
] as const;
export type StatementField = (typeof STATEMENT_FIELDS)[number];

export const bankStatementSchema = z
  .object({
    /** An uploaded CSV or XLSX (document type BANK_STATEMENT). */
    statementDocId: objectIdSchema,
    /** Statement column header for each field. `date` and either `credit` or `amount` are required. */
    columnMapping: z.record(z.enum(STATEMENT_FIELDS), z.string().trim().min(1).max(80)),
    dateFormat: z.enum(['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'DD-MM-YYYY']).default('DD/MM/YYYY'),
    from: localDateSchema,
    to: localDateSchema,
  })
  .strict()
  .refine((v) => !!v.columnMapping.date && (!!v.columnMapping.credit || !!v.columnMapping.amount), {
    path: ['columnMapping'],
    message: 'Map at least the date and the credit (or amount) column',
  });
export type BankStatementInput = z.input<typeof bankStatementSchema>;

export const reconMatchSchema = z
  .object({ domain: z.enum(['REGISTRATION', 'BUSINESS']), paymentId: objectIdSchema })
  .strict();
export const reconResolveSchema = z.object({ note: z.string().trim().min(3).max(1000) }).strict();

export const reconItemListQuerySchema = paginationQuerySchema
  .extend({ result: z.enum(RECON_RESULTS).optional(), open: z.enum(['true', 'false']).optional() })
  .strict();

export interface ReconRunView {
  id: string;
  runNo: string;
  source: ReconSource;
  period: { from: string; to: string };
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  counts: { total: number; matched: number; unmatched: number; exceptions: number; resolved: number };
  startedBy?: string;
  startedAt: string;
  completedAt?: string;
  error?: string;
}

export interface ReconItemView {
  id: string;
  runId: string;
  externalRef?: string;
  externalAmountPaise?: number;
  externalDate?: string;
  externalStatus?: string;
  description?: string;
  local?: {
    domain: 'REGISTRATION' | 'BUSINESS';
    paymentId: string;
    paymentNo?: string;
    amountPaise: number;
    status: string;
  };
  result: ReconResult;
  matchMethod?: 'AUTO_REF' | 'AUTO_AMOUNT_DATE' | 'MANUAL';
  resolution?: { note: string; at: string };
}

export interface AgeingRow {
  companyId: string;
  companyName: string;
  current: number;
  d1to30: number;
  d31to60: number;
  d61to90: number;
  over90: number;
  totalPaise: number;
}

export interface UnappliedPaymentView {
  paymentId: string;
  paymentNo: string;
  companyId: string;
  companyName: string;
  unappliedPaise: number;
  receivedAt: string;
}

/* ================================================================ payroll (FR-PAY-01..06) */

export const PAYROLL_RUN_STATUSES = [
  'CALCULATED',
  'APPROVED',
  'PARTIALLY_PAID',
  'PAID',
  'CANCELLED',
] as const;
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];
export const PAYROLL_LINE_STATUSES = ['PENDING', 'PAID', 'ON_HOLD'] as const;
export type PayrollLineStatus = (typeof PAYROLL_LINE_STATUSES)[number];

export const payrollRunCreateSchema = z
  .object({
    periodFrom: localDateSchema,
    periodTo: localDateSchema,
    companyId: objectIdSchema.optional(),
    jobId: objectIdSchema.optional(),
  })
  .strict()
  .refine((v) => v.periodTo >= v.periodFrom, {
    path: ['periodTo'],
    message: 'The end must be on or after the start',
  });
export type PayrollRunCreateInput = z.infer<typeof payrollRunCreateSchema>;

export const payrollMarkPaidSchema = z
  .object({ paidOn: localDateSchema, transactionRef: z.string().trim().min(3).max(60) })
  .strict();

export const payrollHoldSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const payrollRunListQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(PAYROLL_RUN_STATUSES).optional() })
  .strict();

export interface PayrollComponentView {
  code: string;
  name: string;
  amountPaise: number;
}

export interface PayrollLineView {
  id: string;
  runId: string;
  runNo?: string;
  periodFrom?: string;
  periodTo?: string;
  payeeType: 'PROFESSIONAL' | 'VENDOR';
  payeeId: string;
  payeeName: string;
  personName: string;
  assignmentIds: string[];
  days: number;
  workedMinutes: number;
  overtimeMinutes: number;
  wagePaise: number;
  overtimePaise: number;
  allowances: PayrollComponentView[];
  deductions: PayrollComponentView[];
  grossPaise: number;
  netPaise: number;
  status: PayrollLineStatus;
  paidOn?: string;
  transactionRef?: string;
  holdReason?: string;
}

export interface PayrollRunView {
  id: string;
  runNo: string;
  periodFrom: string;
  periodTo: string;
  scope: { companyId?: string; jobId?: string };
  status: PayrollRunStatus;
  totals: {
    grossPaise: number;
    deductionsPaise: number;
    netPaise: number;
    lines: number;
    attendanceDays: number;
  };
  preparedBy: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  version: number;
}

/** Vendor statement: payroll owed to the vendor, broken down per worker (FR-PAY-04). */
export interface VendorPayrollStatement {
  runs: Array<{
    runId: string;
    runNo: string;
    periodFrom: string;
    periodTo: string;
    netPaise: number;
    paidPaise: number;
    lines: PayrollLineView[];
  }>;
}

/* ================================================================ display helpers */

/** FR-PMT-02 user-facing payment status. */
export function displayPaymentStatus(s: PaymentStatus): string {
  switch (s) {
    case 'CREATED':
      return 'INITIATED';
    case 'PENDING_CONFIRMATION':
    case 'PENDING_VERIFICATION':
      return 'PENDING';
    case 'SUCCESS':
      return 'SUCCESSFUL';
    case 'REJECTED':
      return 'FAILED';
    default:
      return s;
  }
}
