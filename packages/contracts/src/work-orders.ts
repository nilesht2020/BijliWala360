import { z } from 'zod';
import { localDateSchema, objectIdSchema, paginationQuerySchema, paiseSchema } from './common';
import { BILL_UNITS, type BillUnit } from './demand';

/* ================================================================ state machine (FR-WO-02) */

export const WORK_ORDER_STATUSES = [
  'DRAFT',
  'ISSUED',
  'CLIENT_SIGNED',
  'ACTIVE',
  'COMPLETED',
  'CANCELLED',
  'AMENDED',
] as const;
export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

/**
 * Allowed work order transitions. AMENDED is reached only by issuing an amendment (the new version
 * supersedes this one); ACTIVE by the first approved allocation; COMPLETED when the job completes.
 */
export const WORK_ORDER_TRANSITIONS: Record<WorkOrderStatus, readonly WorkOrderStatus[]> = {
  DRAFT: ['ISSUED', 'CANCELLED'],
  ISSUED: ['CLIENT_SIGNED', 'AMENDED', 'CANCELLED'],
  CLIENT_SIGNED: ['ACTIVE', 'AMENDED', 'CANCELLED', 'COMPLETED'],
  ACTIVE: ['AMENDED', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
  AMENDED: [],
};

export function canTransitionWorkOrder(from: WorkOrderStatus, to: WorkOrderStatus): boolean {
  return WORK_ORDER_TRANSITIONS[from].includes(to);
}

/** Statuses that allow deployment (BR-WO-01): the client has signed. */
export const DEPLOYABLE_WORK_ORDER_STATUSES: readonly WorkOrderStatus[] = ['CLIENT_SIGNED', 'ACTIVE'];

/* ================================================================ inputs */

export const workOrderLineSchema = z
  .object({
    skillId: objectIdSchema,
    description: z.string().trim().min(2).max(300),
    headcount: z.number().int().min(1).max(1000),
    billRatePaise: paiseSchema,
    unit: z.enum(BILL_UNITS),
    /** Daily duty hours (FR-WO-01). */
    dutyHours: z.number().min(1).max(24),
  })
  .strict();
export type WorkOrderLineInput = z.infer<typeof workOrderLineSchema>;

export const signatorySchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    designation: z.string().trim().min(2).max(100),
    side: z.enum(['SUPPLIER', 'CLIENT']),
  })
  .strict();
export type Signatory = z.infer<typeof signatorySchema>;

export const workOrderTermsSchema = z
  .object({
    lines: z.array(workOrderLineSchema).min(1).max(30),
    contractStart: localDateSchema,
    contractEnd: localDateSchema,
    paymentTerms: z.string().trim().max(3000),
    overtimeTerms: z.string().trim().max(3000),
    replacementTerms: z.string().trim().max(3000),
    responsibilities: z.string().trim().max(5000),
    taxes: z.string().trim().max(1000),
    signatories: z.array(signatorySchema).max(6),
  })
  .strict()
  .refine((t) => t.contractEnd >= t.contractStart, {
    path: ['contractEnd'],
    message: 'The contract end must be on or after its start',
  });
export type WorkOrderTerms = z.infer<typeof workOrderTermsSchema>;

/** PATCH while DRAFT: any part of the terms. */
export const workOrderUpdateSchema = z
  .object({
    lines: z.array(workOrderLineSchema).min(1).max(30),
    contractStart: localDateSchema,
    contractEnd: localDateSchema,
    paymentTerms: z.string().trim().max(3000),
    overtimeTerms: z.string().trim().max(3000),
    replacementTerms: z.string().trim().max(3000),
    responsibilities: z.string().trim().max(5000),
    taxes: z.string().trim().max(1000),
    signatories: z.array(signatorySchema).max(6),
  })
  .partial()
  .strict();
export type WorkOrderUpdateInput = z.infer<typeof workOrderUpdateSchema>;

export const workOrderReasonSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const workOrderSignSchema = z
  .object({
    /** The signer types their name as the e-signature. */
    signerName: z.string().trim().min(2).max(100),
    designation: z.string().trim().min(2).max(100),
    accept: z.literal(true, { errorMap: () => ({ message: 'Accept the work order terms to sign' }) }),
  })
  .strict();
export type WorkOrderSignInput = z.infer<typeof workOrderSignSchema>;

export const workOrderListQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(WORK_ORDER_STATUSES).optional(),
    companyId: objectIdSchema.optional(),
    jobId: objectIdSchema.optional(),
  })
  .strict();

export const companyWorkOrderListQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(WORK_ORDER_STATUSES).optional(), jobId: objectIdSchema.optional() })
  .strict();

/* ================================================================ views */

export interface WorkOrderLineView {
  skillId: string;
  skillName?: string;
  description: string;
  headcount: number;
  billRatePaise: number;
  unit: BillUnit;
  dutyHours: number;
}

export interface WorkOrderView {
  id: string;
  workOrderNo: string;
  /** Amendment number: 1 for the original, n+1 for each amendment. */
  version: number;
  isLatest: boolean;
  supersedesId?: string;
  companyId: string;
  companyName?: string;
  jobId: string;
  jobNo?: string;
  quotationId?: string;
  enquiryId?: string;
  status: WorkOrderStatus;
  terms: Omit<WorkOrderTerms, 'lines'> & { lines: WorkOrderLineView[] };
  totalHeadcount: number;
  issuedAt?: string;
  clientSignature?: { name: string; designation: string; at: string; ip?: string };
  cancellation?: { at: string; reason: string };
  hasPdf: boolean;
  createdAt: string;
  /** Concurrency token for If-Match. */
  rev: number;
}
