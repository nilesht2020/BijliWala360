import { z } from 'zod';
import { objectIdSchema } from './common';

/* ================================================================ geography masters (SRS §18.3, FR-GEO-01..03) */

export const pinCodeSchema = z.string().regex(/^[1-9]\d{5}$/, 'Must be a 6-digit PIN code');

/** Lower-case words separated by hyphens, derived from a name (city slugs, CMS city pages). */
export function slugifyName(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

const nameSchema = z.string().trim().min(2).max(100);
const latLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).strict();

export const geoStateSchema = z
  .object({
    /** Short code, e.g. MH. */
    code: z
      .string()
      .trim()
      .regex(/^[A-Z]{2,3}$/, 'Use 2–3 capital letters, e.g. MH'),
    name: nameSchema,
    /** GST state code: the first two digits of a GSTIN. */
    gstStateCode: z.string().regex(/^\d{2}$/, 'Use the 2-digit GST state code'),
    isUT: z.boolean().default(false),
    isActive: z.boolean().default(true),
  })
  .strict();
export type GeoStateInput = z.infer<typeof geoStateSchema>;

export const geoDistrictSchema = z
  .object({ stateId: objectIdSchema, name: nameSchema, isActive: z.boolean().default(true) })
  .strict();
export type GeoDistrictInput = z.infer<typeof geoDistrictSchema>;

export const geoCitySchema = z
  .object({
    stateId: objectIdSchema,
    districtId: objectIdSchema,
    name: nameSchema,
    location: latLng.optional(),
    isActive: z.boolean().default(true),
  })
  .strict();
export type GeoCityInput = z.infer<typeof geoCitySchema>;

export const geoPinCodeSchema = z
  .object({
    pinCode: pinCodeSchema,
    stateId: objectIdSchema,
    districtId: objectIdSchema,
    cityId: objectIdSchema.optional(),
    location: latLng.optional(),
  })
  .strict();
export type GeoPinCodeInput = z.infer<typeof geoPinCodeSchema>;

/** PATCH bodies: every field optional, but at least one. */
export const geoStatePatchSchema = geoStateSchema
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export const geoDistrictPatchSchema = geoDistrictSchema
  .omit({ stateId: true })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export const geoCityPatchSchema = geoCitySchema
  .omit({ stateId: true })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');

/**
 * CSV import (POST /admin/geo/import). Header row required; columns:
 * `state_gst_code,district,city,pin_code,lat,lng` (city, pin_code, lat and lng may be empty).
 * Rows are upserted: existing districts, cities and PIN codes are reused, never duplicated.
 * The request body limit is 1 MB, so split the India Post directory into files of ~15,000 rows.
 */
export const GEO_IMPORT_MAX_ROWS = 20_000;
export const geoImportSchema = z
  .object({ csv: z.string().min(1).max(950_000), dryRun: z.boolean().default(false) })
  .strict();
export type GeoImportInput = z.infer<typeof geoImportSchema>;

export interface GeoImportResult {
  dryRun: boolean;
  rows: number;
  districtsCreated: number;
  citiesCreated: number;
  pinCodesCreated: number;
  pinCodesUpdated: number;
  errors: Array<{ row: number; message: string }>;
}

export const geoListQuerySchema = z
  .object({
    stateId: objectIdSchema.optional(),
    districtId: objectIdSchema.optional(),
    /** GST state code: lets forms that only know the state code list its cities. */
    stateCode: z
      .string()
      .regex(/^\d{2}$/)
      .optional(),
    q: z.string().trim().max(60).optional(),
    includeInactive: z.enum(['true', 'false']).optional(),
  })
  .strict();
export type GeoListQuery = z.infer<typeof geoListQuerySchema>;

export interface GeoStateView {
  id: string;
  code: string;
  name: string;
  gstStateCode: string;
  isUT: boolean;
  isActive: boolean;
  version: number;
}

export interface GeoDistrictView {
  id: string;
  stateId: string;
  name: string;
  isActive: boolean;
  version: number;
}

export interface GeoCityView {
  id: string;
  stateId: string;
  districtId: string;
  name: string;
  slug: string;
  location?: { lat: number; lng: number };
  isActive: boolean;
  version: number;
}

/** PIN code lookup: everything a form needs to fill the address. */
export interface GeoPinCodeView {
  pinCode: string;
  state: { id: string; name: string; gstStateCode: string };
  district: { id: string; name: string };
  city?: { id: string; name: string };
  location?: { lat: number; lng: number };
}
