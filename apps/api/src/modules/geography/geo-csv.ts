import { GEO_IMPORT_MAX_ROWS } from '@bijliwala/contracts';

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF, an optional UTF-8 BOM. */
export function parseCsv(text: string): string[][] {
  const src = text.length > 0 && text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

export interface GeoCsvRow {
  /** 1-based line number in the file, for error messages. */
  line: number;
  gstStateCode: string;
  district: string;
  city?: string;
  pinCode?: string;
  location?: { lat: number; lng: number };
}

const COLUMNS = ['state_gst_code', 'district', 'city', 'pin_code', 'lat', 'lng'] as const;

/** Validates the geography import file. Bad rows are reported and skipped, never half-applied. */
export function parseGeoCsv(text: string): {
  rows: GeoCsvRow[];
  errors: Array<{ row: number; message: string }>;
} {
  const table = parseCsv(text);
  const errors: Array<{ row: number; message: string }> = [];
  const header = (table[0] ?? []).map((h) => h.trim().toLowerCase());
  const at = Object.fromEntries(COLUMNS.map((c) => [c, header.indexOf(c)])) as Record<
    (typeof COLUMNS)[number],
    number
  >;
  if (at.state_gst_code < 0 || at.district < 0) {
    return {
      rows: [],
      errors: [{ row: 1, message: `The header must include: ${COLUMNS.join(',')}` }],
    };
  }
  if (table.length - 1 > GEO_IMPORT_MAX_ROWS) {
    return {
      rows: [],
      errors: [{ row: 1, message: `At most ${GEO_IMPORT_MAX_ROWS} rows per file; split the file.` }],
    };
  }
  const rows: GeoCsvRow[] = [];
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  table.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const gst = cell(r, at.state_gst_code).padStart(2, '0');
    const district = cell(r, at.district);
    const city = cell(r, at.city);
    const pin = cell(r, at.pin_code);
    const lat = cell(r, at.lat);
    const lng = cell(r, at.lng);
    if (!/^\d{2}$/.test(gst)) return errors.push({ row: line, message: 'state_gst_code must be 2 digits' });
    if (district.length < 2 || district.length > 100)
      return errors.push({ row: line, message: 'district is required (2–100 characters)' });
    if (city && (city.length < 2 || city.length > 100))
      return errors.push({ row: line, message: 'city must be 2–100 characters' });
    if (pin && !/^[1-9]\d{5}$/.test(pin))
      return errors.push({ row: line, message: 'pin_code must be 6 digits' });
    let location: GeoCsvRow['location'];
    if (lat || lng) {
      const la = Number(lat);
      const ln = Number(lng);
      if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180)
        return errors.push({ row: line, message: 'lat and lng must be valid coordinates' });
      location = { lat: la, lng: ln };
    }
    rows.push({
      line,
      gstStateCode: gst,
      district,
      ...(city ? { city } : {}),
      ...(pin ? { pinCode: pin } : {}),
      ...(location ? { location } : {}),
    });
    return undefined;
  });
  return { rows, errors };
}

/** Case- and space-insensitive key for names ("  navi  MUMBAI" = "Navi Mumbai"). */
export function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}
