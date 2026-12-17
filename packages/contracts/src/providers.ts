import { z } from 'zod';
import {
  addressSchema,
  adultDobSchema,
  localDateSchema,
  minuteOfDaySchema,
  mobileSchema,
  objectIdSchema,
  paginationQuerySchema,
} from './common';
import { PROVIDER_STATUSES, WORKER_STATUSES, type ProviderStatus, type WorkerStatus } from './enums';

/* ================================================================ identity (FR-VWK-04, FR-DOC-05) */

export const ID_TYPES = ['PAN', 'AADHAAR', 'VOTER_ID', 'DRIVING_LICENCE', 'PASSPORT'] as const;
export type IdType = (typeof ID_TYPES)[number];

const ID_PATTERNS: Record<IdType, RegExp> = {
  PAN: /^[A-Z]{5}\d{4}[A-Z]$/,
  AADHAAR: /^\d{12}$/,
  VOTER_ID: /^[A-Z]{3}\d{7}$/,
  DRIVING_LICENCE: /^[A-Z]{2}\d{2}[ -]?\d{4}\d{7}$/,
  PASSPORT: /^[A-Z]\d{7}$/,
};

export function normaliseIdNumber(value: string): string {
  return value.replace(/[\s-]+/g, '').toUpperCase();
}

export const identitySchema = z
  .object({ idType: z.enum(ID_TYPES), idNumber: z.string().trim().min(5).max(20) })
  .strict()
  .refine((v) => ID_PATTERNS[v.idType].test(normaliseIdNumber(v.idNumber)), {
    path: ['idNumber'],
    message: 'This number does not match the format of the selected ID',
  });
export type IdentityInput = z.infer<typeof identitySchema>;

export const latLngSchema = z
  .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
  .strict();
export type LatLng = z.infer<typeof latLngSchema>;

export const PROFICIENCIES = ['BEGINNER', 'INTERMEDIATE', 'EXPERT'] as const;
export type Proficiency = (typeof PROFICIENCIES)[number];

export const providerSkillSchema = z
  .object({
    skillId: objectIdSchema,
    proficiency: z.enum(PROFICIENCIES),
    years: z.number().int().min(0).max(60),
  })
  .strict();

export const weeklySlotSchema = z
  .object({ dow: z.number().int().min(0).max(6), startMin: minuteOfDaySchema, endMin: minuteOfDaySchema })
  .strict();

export const availabilitySchema = z
  .object({ weekly: z.array(weeklySlotSchema).max(21), blockedDates: z.array(localDateSchema).max(366) })
  .strict();
export type AvailabilityInput = z.infer<typeof availabilitySchema>;

export const BANK_ACCOUNT_TYPES = ['SAVINGS', 'CURRENT'] as const;
export type BankAccountType = (typeof BANK_ACCOUNT_TYPES)[number];

export const bankDetailsSchema = z
  .object({
    accountNumber: z.string().regex(/^\d{9,18}$/, 'Account numbers have 9-18 digits'),
    ifsc: z
      .string()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC code'),
    holderName: z.string().trim().min(2).max(100),
  })
  .strict();
export type BankDetailsInput = z.infer<typeof bankDetailsSchema>;

/* ================================================================ employee wizard parts (SRS §14, FR-TEC-01..08) */

export const QUALIFICATION_LEVELS = [
  'NONE',
  'SCHOOL',
  'ITI',
  'DIPLOMA',
  'DEGREE',
  'POSTGRADUATE',
  'OTHER',
] as const;
export type QualificationLevel = (typeof QUALIFICATION_LEVELS)[number];

export const qualificationSchema = z
  .object({
    level: z.enum(QUALIFICATION_LEVELS),
    /** Trade or stream, e.g. "Electrician" for ITI, "Electrical Engineering" for a diploma. */
    field: z.string().trim().max(100).optional(),
    institute: z.string().trim().max(150).optional(),
    passingYear: z.number().int().min(1960).max(2100).optional(),
  })
  .strict();
export type QualificationInput = z.infer<typeof qualificationSchema>;

export const workExperienceSchema = z
  .object({
    specialisation: z.string().trim().max(100).optional(),
    previousCompany: z.string().trim().max(150).optional(),
    /** Last designation or role held, e.g. "Senior Technician". */
    lastDesignation: z.string().trim().max(100).optional(),
    previousProjects: z.string().trim().max(1000).optional(),
    tradeLicenceNo: z.string().trim().max(50).optional(),
    /** Tools and transport the professional brings, e.g. "Full tool kit, two-wheeler". */
    toolKit: z.string().trim().max(200).optional(),
    certifications: z.array(z.string().trim().min(2).max(100)).max(20).default([]),
    portfolioUrl: z.string().trim().url().max(300).optional(),
  })
  .strict();
export type WorkExperienceInput = z.infer<typeof workExperienceSchema>;

export const EMPLOYMENT_STATUSES = ['EMPLOYED', 'UNEMPLOYED', 'SELF_EMPLOYED', 'STUDENT'] as const;
/** FULL_TIME is kept for profiles saved before WEEKLY and MONTHLY were added. */
export const EMPLOYMENT_TYPES = ['FULL_TIME', 'CONTRACT', 'DAILY_WAGE', 'WEEKLY', 'MONTHLY', 'ANY'] as const;
export const SHIFT_PREFERENCES = ['DAY', 'NIGHT', 'ROTATIONAL', 'ANY'] as const;

export const workPreferencesSchema = z
  .object({
    employmentStatus: z.enum(EMPLOYMENT_STATUSES),
    availableForWork: z.boolean(),
    availableFrom: localDateSchema.optional(),
    preferredStates: z.array(z.string().trim().min(2).max(100)).max(36).default([]),
    preferredCities: z.array(z.string().trim().min(2).max(100)).max(30).default([]),
    willingToRelocate: z.boolean(),
    willingToTravel: z.boolean(),
    employmentType: z.enum(EMPLOYMENT_TYPES),
    expectedDailyWagePaise: z.number().int().min(0).max(10_000_000).optional(),
    expectedMonthlySalaryPaise: z.number().int().min(0).max(1_000_000_000).optional(),
    shiftPreference: z.enum(SHIFT_PREFERENCES),
  })
  .strict();
export type WorkPreferencesInput = z.infer<typeof workPreferencesSchema>;

export const emergencyContactSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    relation: z.string().trim().min(2).max(40),
    mobile: mobileSchema,
  })
  .strict();
export type EmergencyContactInput = z.infer<typeof emergencyContactSchema>;

/* ---------------------------------------------------------------- declaration (FR-TEC-05) */

export const POLICY_CODES = [
  'TERMS',
  'PRIVACY',
  'VERIFICATION_CONSENT',
  'INFORMATION_ACCURACY',
  'EMPLOYMENT_POLICY',
] as const;
export type PolicyCode = (typeof POLICY_CODES)[number];

export const POLICY_TITLES: Record<PolicyCode, string> = {
  TERMS: 'I accept the terms and conditions',
  PRIVACY: 'I accept the privacy policy',
  VERIFICATION_CONSENT: 'I consent to verification of my identity, documents and background',
  INFORMATION_ACCURACY: 'I confirm that the information I have submitted is accurate',
  EMPLOYMENT_POLICY: 'I accept the employment and deployment policies',
};

export interface PolicyView {
  code: PolicyCode;
  title: string;
  version: string;
  url?: string;
}

export const declarationSchema = z
  .object({
    accepted: z
      .array(z.object({ code: z.enum(POLICY_CODES), version: z.string().trim().min(1).max(20) }).strict())
      .min(1)
      .max(POLICY_CODES.length),
  })
  .strict();
export type DeclarationInput = z.infer<typeof declarationSchema>;

export interface DeclarationView {
  code: PolicyCode;
  version: string;
  acceptedAt: string;
}

/**
 * Codes whose current version is not yet accepted. An empty result means the declaration is
 * complete for the given policy versions.
 */
export function missingDeclarations(
  accepted: ReadonlyArray<{ code: string; version: string }>,
  current: Readonly<Record<PolicyCode, string>>,
): PolicyCode[] {
  return POLICY_CODES.filter((code) => !accepted.some((a) => a.code === code && a.version === current[code]));
}

/* ---------------------------------------------------------------- employee statuses (FR-TEC-07) */

export const EMPLOYEE_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'PENDING_VERIFICATION',
  'DOCUMENTS_REQUIRED',
  'UNDER_REVIEW',
  'APPROVED',
  'ACTIVE',
  'TEMPORARILY_UNAVAILABLE',
  'ON_ASSIGNMENT',
  'SUSPENDED',
  'REJECTED',
  'INACTIVE',
] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

/**
 * Maps the provider lifecycle onto the requirement document's employee statuses. `UNDER_REVIEW`
 * means a verification officer has started the checklist; `ON_ASSIGNMENT` is derived from active
 * assignments (Phase 5) and `TEMPORARILY_UNAVAILABLE` from the work-availability flag.
 */
export function employeeStatusOf(input: {
  status: ProviderStatus;
  reviewStarted?: boolean;
  availableForWork?: boolean;
  onAssignment?: boolean;
}): EmployeeStatus {
  switch (input.status) {
    case 'DRAFT':
      return 'DRAFT';
    case 'PENDING_PAYMENT':
      return 'SUBMITTED';
    case 'PENDING_VERIFICATION':
      return input.reviewStarted ? 'UNDER_REVIEW' : 'PENDING_VERIFICATION';
    case 'CHANGES_REQUESTED':
      return 'DOCUMENTS_REQUIRED';
    case 'APPROVED':
      if (input.onAssignment) return 'ON_ASSIGNMENT';
      if (input.availableForWork === false) return 'TEMPORARILY_UNAVAILABLE';
      return 'ACTIVE';
    case 'SUSPENDED':
      return 'SUSPENDED';
    case 'REJECTED':
      return 'REJECTED';
    case 'DEACTIVATED':
      return 'INACTIVE';
  }
}

/* ================================================================ professionals (§4.1) */

/** Whether the professional works alone or brings a crew (approved registration design). */
export const ENGAGEMENT_MODES = ['INDIVIDUAL', 'CONTRACTOR'] as const;
export type EngagementMode = (typeof ENGAGEMENT_MODES)[number];

export const professionalProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100),
    dob: adultDobSchema,
    gender: z.enum(['FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED']).optional(),
    address: addressSchema,
    /** Current address when it differs from the permanent address above. */
    currentAddress: addressSchema,
    serviceLocation: latLngSchema,
    radiusKm: z.number().min(1).max(200),
    languages: z.array(z.string().trim().min(2).max(30)).max(10),
    preferredLanguage: z.string().trim().min(2).max(30).optional(),
    engagementMode: z.enum(ENGAGEMENT_MODES).optional(),
    bankAccountType: z.enum(BANK_ACCOUNT_TYPES).optional(),
    experienceYears: z.number().int().min(0).max(60),
    categoryIds: z.array(objectIdSchema).max(10),
    identity: identitySchema,
    qualifications: z.array(qualificationSchema).min(1).max(10),
    experience: workExperienceSchema,
    workPreferences: workPreferencesSchema,
    emergencyContact: emergencyContactSchema,
  })
  .strict();
export const professionalUpdateSchema = professionalProfileSchema.partial().strict();
export type ProfessionalUpdateInput = z.infer<typeof professionalUpdateSchema>;

export const professionalSkillsSchema = z
  .object({ skills: z.array(providerSkillSchema).min(1).max(15) })
  .strict();

export interface ProviderSkillView {
  skillId: string;
  skillName?: string;
  proficiency: Proficiency;
  years: number;
  verification: 'PENDING' | 'VERIFIED' | 'REJECTED';
}

export interface ProfessionalView {
  id: string;
  userId: string;
  fullName: string;
  dob?: string;
  gender?: string;
  address?: z.infer<typeof addressSchema>;
  currentAddress?: z.infer<typeof addressSchema>;
  serviceLocation?: LatLng;
  radiusKm?: number;
  languages: string[];
  preferredLanguage?: string;
  engagementMode?: EngagementMode;
  bankAccountType?: BankAccountType;
  experienceYears?: number;
  categoryIds: string[];
  identity?: { idType: IdType; idLast4: string };
  qualifications: QualificationInput[];
  experience?: WorkExperienceInput;
  workPreferences?: WorkPreferencesInput;
  emergencyContact?: EmergencyContactInput;
  declarations: DeclarationView[];
  /** Employee ID issued on first submission (FR-TEC-06). */
  employeeNo?: string;
  skills: ProviderSkillView[];
  availability: AvailabilityInput;
  bank?: { accountLast4: string; ifsc: string; holderName: string };
  status: ProviderStatus;
  employeeStatus: EmployeeStatus;
  completion: { percent: number; missing: string[] };
  isMatchable: boolean;
  createdAt: string;
}

/* ================================================================ vendors (§4.2) */

export const ENTITY_TYPES = [
  'PROPRIETORSHIP',
  'PARTNERSHIP',
  'LLP',
  'PVT_LTD',
  'PUBLIC_LTD',
  'OTHER',
] as const;
export const gstinSchema = z
  .string()
  .toUpperCase()
  .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid 15-character GSTIN');
export const panSchema = z
  .string()
  .toUpperCase()
  .regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Enter a valid PAN');

export const operatingLocationSchema = z
  .object({
    label: z.string().trim().min(2).max(60),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    radiusKm: z.number().min(1).max(500),
  })
  .strict();

export const vendorContactSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    mobile: mobileSchema,
    email: z.string().email().optional(),
    designation: z.string().max(60).optional(),
  })
  .strict();

export const vendorCreateSchema = z
  .object({
    legalName: z.string().trim().min(2).max(150),
    tradeName: z.string().trim().max(150).optional(),
    entityType: z.enum(ENTITY_TYPES),
    pan: panSchema,
    gstin: gstinSchema.optional(),
    registeredAddress: addressSchema,
  })
  .strict();
export type VendorCreateInput = z.infer<typeof vendorCreateSchema>;

export const vendorUpdateSchema = z
  .object({
    legalName: z.string().trim().min(2).max(150),
    tradeName: z.string().trim().max(150),
    entityType: z.enum(ENTITY_TYPES),
    gstin: gstinSchema,
    registeredAddress: addressSchema,
    categoryIds: z.array(objectIdSchema).max(20),
    operatingLocations: z.array(operatingLocationSchema).min(1).max(20),
    contacts: z.array(vendorContactSchema).min(1).max(10),
  })
  .partial()
  .strict();
export type VendorUpdateInput = z.infer<typeof vendorUpdateSchema>;

export interface VendorView {
  id: string;
  legalName: string;
  tradeName?: string;
  entityType: (typeof ENTITY_TYPES)[number];
  panLast4: string;
  gstin?: string;
  registeredAddress: z.infer<typeof addressSchema>;
  categoryIds: string[];
  operatingLocations: Array<z.infer<typeof operatingLocationSchema>>;
  contacts: Array<z.infer<typeof vendorContactSchema>>;
  bank?: { accountLast4: string; ifsc: string; holderName: string };
  status: ProviderStatus;
  workerCap: number | null;
  activeWorkerCount: number;
  completion: { percent: number; missing: string[] };
  isMatchable: boolean;
  createdAt: string;
}

export const addVendorAdminSchema = z.object({ mobile: mobileSchema }).strict();

/* ================================================================ vendor workers (§4.3) */

export const workerCreateSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100),
    mobile: mobileSchema.optional(),
    identity: identitySchema,
    experienceYears: z.number().int().min(0).max(60),
    qualifications: z.array(qualificationSchema).max(10).optional(),
    skills: z.array(providerSkillSchema).min(1).max(10),
    baseLocation: latLngSchema,
  })
  .strict();
export type WorkerCreateInput = z.infer<typeof workerCreateSchema>;

export const workerUpdateSchema = workerCreateSchema
  .omit({ identity: true })
  .partial()
  .extend({ availability: availabilitySchema.optional() })
  .strict();
export type WorkerUpdateInput = z.infer<typeof workerUpdateSchema>;

export const workerVerifySchema = z
  .object({ decision: z.enum(['APPROVED', 'REJECTED']), comment: z.string().trim().max(500).optional() })
  .strict()
  .refine((v) => v.decision === 'APPROVED' || (v.comment?.length ?? 0) >= 3, {
    path: ['comment'],
    message: 'Give a reason',
  });

export interface WorkerView {
  id: string;
  vendorId: string;
  fullName: string;
  mobile?: string;
  identity: { idType: IdType; idLast4: string };
  experienceYears: number;
  qualifications: QualificationInput[];
  skills: ProviderSkillView[];
  baseLocation: LatLng;
  status: WorkerStatus;
  isMatchable: boolean;
  review?: { decision: string; comment?: string; at: string };
  createdAt: string;
}

export const workerListQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(WORKER_STATUSES).optional() })
  .strict();

export const providerListQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(PROVIDER_STATUSES).optional(),
    q: z.string().trim().max(100).optional(),
    skillId: objectIdSchema.optional(),
  })
  .strict();

export const providerStatusChangeSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const identityConflictResolveSchema = z.object({ note: z.string().trim().min(3).max(500) }).strict();

export interface IdentityConflictView {
  id: string;
  attemptedRole: { type: 'PROFESSIONAL' | 'VENDOR_WORKER'; vendorId?: string; refId?: string; name: string };
  existingRole?: { type: 'PROFESSIONAL' | 'VENDOR_WORKER'; vendorId?: string; refId?: string };
  matchedOn: Array<'ID' | 'MOBILE'>;
  status: 'OPEN' | 'RESOLVED';
  note?: string;
  createdAt: string;
}
