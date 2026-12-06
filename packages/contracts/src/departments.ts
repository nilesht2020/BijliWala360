import { z } from 'zod';
import { objectIdSchema } from './common';

/* ================================================================ departments (FR-DEP-01) */

export const departmentCodeSchema = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]{1,39}$/, 'Use UPPER_SNAKE_CASE, 2-40 characters');

const roleCodesSchema = z.array(z.string().max(50)).max(20);

export const departmentCreateSchema = z
  .object({
    code: departmentCodeSchema,
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(500).optional(),
    /** Role template: the PLATFORM roles a member of this department normally needs. */
    roleCodes: roleCodesSchema.default([]),
  })
  .strict();
export type DepartmentCreateInput = z.infer<typeof departmentCreateSchema>;

export const departmentUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(500).optional(),
    roleCodes: roleCodesSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type DepartmentUpdateInput = z.infer<typeof departmentUpdateSchema>;

export const setUserDepartmentsSchema = z.object({ departmentIds: z.array(objectIdSchema).max(10) }).strict();
export type SetUserDepartmentsInput = z.infer<typeof setUserDepartmentsSchema>;

/** Grants every role of a department's template, in one scope (platform-wide, a state or a city). */
export const applyDepartmentTemplateSchema = z
  .object({
    departmentId: objectIdSchema,
    scope: z.discriminatedUnion('type', [
      z.object({ type: z.literal('PLATFORM') }).strict(),
      z.object({ type: z.literal('STATE'), stateId: objectIdSchema }).strict(),
      z.object({ type: z.literal('CITY'), cityId: objectIdSchema }).strict(),
    ]),
  })
  .strict();
export type ApplyDepartmentTemplateInput = z.infer<typeof applyDepartmentTemplateSchema>;

export interface DepartmentView {
  id: string;
  code: string;
  name: string;
  description?: string;
  roleCodes: string[];
  isActive: boolean;
  isSystem: boolean;
  memberCount: number;
  version: number;
}

/** The ten departments of the requirement document §4, with starting role templates. */
export const DEPARTMENT_SEEDS: ReadonlyArray<{
  code: string;
  name: string;
  description: string;
  roleCodes: string[];
}> = [
  {
    code: 'RECRUITMENT',
    name: 'Recruitment',
    description: 'Sources and verifies technicians and vendors.',
    roleCodes: ['VERIFICATION_OFFICER'],
  },
  {
    code: 'HR',
    name: 'HR',
    description: 'Employee records, documents and payroll preparation.',
    roleCodes: ['VERIFICATION_OFFICER', 'PAYROLL_ADMIN'],
  },
  {
    code: 'OPERATIONS',
    name: 'Operations',
    description: 'Staffing, deployment and attendance.',
    roleCodes: ['OPS_ADMIN'],
  },
  {
    code: 'SALES',
    name: 'Sales',
    description: 'Enquiries, quotations and work orders.',
    roleCodes: ['SALES_EXECUTIVE'],
  },
  {
    code: 'CLIENT_RELATIONS',
    name: 'Client Relations',
    description: 'Client accounts and service issues.',
    roleCodes: ['SALES_EXECUTIVE', 'SUPPORT_AGENT'],
  },
  {
    code: 'FINANCE',
    name: 'Finance',
    description: 'Invoices, payments, refunds and reconciliation.',
    roleCodes: ['FINANCE_ADMIN'],
  },
  {
    code: 'ADVERTISING',
    name: 'Advertising',
    description: 'Ads, campaigns and advertisers.',
    roleCodes: ['AD_ADMIN'],
  },
  {
    code: 'CUSTOMER_SUPPORT',
    name: 'Customer Support',
    description: 'Complaints and help requests.',
    roleCodes: ['SUPPORT_AGENT'],
  },
  {
    code: 'LEGAL_COMPLIANCE',
    name: 'Legal/Compliance',
    description: 'Document checks and compliance reviews.',
    roleCodes: ['VERIFICATION_OFFICER'],
  },
  {
    code: 'IT_ADMIN',
    name: 'IT/System Administration',
    description: 'Users, roles, settings and the website.',
    roleCodes: ['CMS_EDITOR'],
  },
];
