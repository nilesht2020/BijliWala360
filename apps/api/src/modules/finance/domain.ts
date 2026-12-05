import { computeTaxTotals, type SupplyType } from '@bijliwala/contracts';
import type { InvoiceLineDoc } from './schemas';

/* ================================================================ GST and totals (FR-INVC-03) */

export interface DraftLine {
  description: string;
  sacCode: string;
  quantity: number;
  unit: string;
  ratePaise: number;
  amountPaise: number;
  gstRateBp: number;
}

export interface Totals {
  lines: InvoiceLineDoc[];
  supplyType: SupplyType;
  subtotalPaise: number;
  taxPaise: number;
  roundOffPaise: number;
  totalPaise: number;
}

/** Rounds an invoice total to the nearest rupee, half up (BR-FIN-05). */
export function roundOffOf(paise: number): number {
  return Math.floor((paise + 50) / 100) * 100 - paise;
}

/** Adds the CGST+SGST or IGST split to each line and totals the invoice. */
export function withTax(lines: DraftLine[], supplierStateCode: string, placeOfSupply: string): Totals {
  const t = computeTaxTotals({
    lines: lines.map((l) => ({
      ratePaise: l.amountPaise,
      headcount: 1,
      quantity: 1,
      gstRateBp: l.gstRateBp,
    })),
    discountPaise: 0,
    supplierStateCode,
    placeOfSupplyStateCode: placeOfSupply,
  });
  const out = lines.map((l, i) => {
    const r = t.lines[i];
    return { ...l, cgstPaise: r?.cgstPaise ?? 0, sgstPaise: r?.sgstPaise ?? 0, igstPaise: r?.igstPaise ?? 0 };
  });
  const subtotalPaise = lines.reduce((a, l) => a + l.amountPaise, 0);
  const taxPaise = out.reduce((a, l) => a + l.cgstPaise + l.sgstPaise + l.igstPaise, 0);
  const roundOffPaise = roundOffOf(subtotalPaise + taxPaise);
  return {
    lines: out,
    supplyType: t.type,
    subtotalPaise,
    taxPaise,
    roundOffPaise,
    totalPaise: subtotalPaise + taxPaise + roundOffPaise,
  };
}

/** GST on a credit note follows the invoice's own tax proportion. */
export function creditNoteTax(taxablePaise: number, invoiceSubtotal: number, invoiceTax: number): number {
  if (invoiceSubtotal <= 0) return 0;
  return Math.round((taxablePaise * invoiceTax) / invoiceSubtotal);
}

/* ================================================================ attendance billing (FR-BIL-01) */

export interface PositionAttendance {
  title: string;
  unit: 'HOUR' | 'DAY' | 'MONTH' | 'FIXED';
  billRatePaise: number;
  days: number;
  workedMinutes: number;
  overtimeMinutes: number;
  shiftMinutes: number;
}

/**
 * Billing lines from client-approved attendance: the contracted rate × attended days (or hours),
 * plus overtime at `overtimeBp` of the hourly rate. Monthly rates are billed per attended day as
 * rate / monthDays. Fixed-price positions are billed by milestone, not attendance.
 */
export function attendanceBillingLines(
  groups: PositionAttendance[],
  opts: { monthDays: number; overtimeBp: number; sacCode: string; gstRateBp: number; periodLabel: string },
): DraftLine[] {
  const lines: DraftLine[] = [];
  for (const g of groups) {
    if (g.unit === 'FIXED' || g.days === 0) continue;
    const base = { sacCode: opts.sacCode, gstRateBp: opts.gstRateBp };
    let hourly: number;
    if (g.unit === 'HOUR') {
      const hours = Math.round((g.workedMinutes / 60) * 100) / 100;
      lines.push({
        ...base,
        description: `${g.title}: ${hours} hour(s), ${opts.periodLabel}`,
        quantity: hours,
        unit: 'hour',
        ratePaise: g.billRatePaise,
        amountPaise: Math.round((g.workedMinutes * g.billRatePaise) / 60),
      });
      hourly = g.billRatePaise;
    } else {
      const perDay = g.unit === 'MONTH' ? Math.round(g.billRatePaise / opts.monthDays) : g.billRatePaise;
      lines.push({
        ...base,
        description: `${g.title}: ${g.days} day(s), ${opts.periodLabel}`,
        quantity: g.days,
        unit: 'day',
        ratePaise: perDay,
        amountPaise:
          g.unit === 'MONTH'
            ? Math.round((g.days * g.billRatePaise) / opts.monthDays)
            : g.days * g.billRatePaise,
      });
      hourly = g.shiftMinutes > 0 ? (perDay * 60) / g.shiftMinutes : 0;
    }
    if (opts.overtimeBp > 0 && g.overtimeMinutes > 0 && hourly > 0) {
      const hours = Math.round((g.overtimeMinutes / 60) * 100) / 100;
      const rate = Math.round((hourly * opts.overtimeBp) / 10_000);
      lines.push({
        ...base,
        description: `${g.title}: overtime ${hours} hour(s)`,
        quantity: hours,
        unit: 'hour',
        ratePaise: rate,
        amountPaise: Math.round((g.overtimeMinutes * hourly * opts.overtimeBp) / 10_000 / 60),
      });
    }
  }
  return lines.filter((l) => l.amountPaise > 0);
}

/* ================================================================ allocation and ageing */

/** Oldest-first allocation of `amount` across invoice balances; the rest is unapplied. */
export function fifoAllocate(
  amount: number,
  invoices: Array<{ id: string; balancePaise: number }>,
): { allocations: Array<{ invoiceId: string; amountPaise: number }>; unappliedPaise: number } {
  let left = amount;
  const allocations: Array<{ invoiceId: string; amountPaise: number }> = [];
  for (const inv of invoices) {
    if (left <= 0) break;
    const take = Math.min(left, inv.balancePaise);
    if (take > 0) {
      allocations.push({ invoiceId: inv.id, amountPaise: take });
      left -= take;
    }
  }
  return { allocations, unappliedPaise: left };
}

export type AgeingBucket = 'current' | 'd1to30' | 'd31to60' | 'd61to90' | 'over90';

export function ageingBucket(dueDate: string | undefined, asOf: string): AgeingBucket {
  if (!dueDate || dueDate >= asOf) return 'current';
  const days = Math.round(
    (Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000,
  );
  if (days <= 30) return 'd1to30';
  if (days <= 60) return 'd31to60';
  if (days <= 90) return 'd61to90';
  return 'over90';
}

/* ================================================================ bank statements (FR-REC-02) */

/** Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  // Drop a leading byte-order mark (U+FEFF) that Excel adds to CSV exports.
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

/** "1,23,456.50", "₹ 1,000", "(250.00)" or "-250" to paise; null when not a number. */
export function parseAmountToPaise(raw: string | number | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw * 100) : null;
  let s = raw.trim();
  if (!s) return null;
  const negative = /^\(.*\)$/.test(s) || s.startsWith('-') || /\bDR\b/i.test(s);
  s = s.replace(/[()₹,\s]|INR|Rs\.?|CR|DR/gi, '').replace(/^-/, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return negative ? -paise : paise;
}

export type DateFormat = 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY' | 'DD-MM-YYYY';

export function parseStatementDate(raw: string | Date | undefined | null, format: DateFormat): string | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw.toISOString().slice(0, 10);
  const parts = raw
    .trim()
    .split(/[/.\-\s]/)
    .filter(Boolean);
  if (parts.length < 3) return null;
  let d: string, m: string, y: string;
  if (format === 'YYYY-MM-DD') [y, m, d] = parts as [string, string, string];
  else if (format === 'MM/DD/YYYY') [m, d, y] = parts as [string, string, string];
  else [d, m, y] = parts as [string, string, string];
  if (y.length === 2) y = `20${y}`;
  const iso = `${y.padStart(4, '0')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const t = Date.parse(`${iso}T00:00:00Z`);
  // Round-trip rejects impossible dates such as 31/02 that Date would roll over.
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === iso ? iso : null;
}

export function normaliseRef(s: string | undefined): string {
  return (s ?? '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

export interface MatchCandidate {
  key: string;
  reference: string;
  amountPaise: number;
  date: string;
}

/**
 * Auto-match a bank credit (FR-REC-02): first by reference (the payment's UTR appears in the line's
 * reference or description) with the same amount; otherwise by amount within the date tolerance
 * when exactly one candidate fits.
 */
export function matchBankLine(
  line: { creditPaise: number; txnDate: string; reference?: string; description: string },
  candidates: MatchCandidate[],
  toleranceDays: number,
): { key: string; method: 'AUTO_REF' | 'AUTO_AMOUNT_DATE' } | null {
  const text = normaliseRef(`${line.reference ?? ''} ${line.description}`);
  const byRef = candidates.find(
    (c) =>
      c.amountPaise === line.creditPaise &&
      normaliseRef(c.reference).length >= 4 &&
      text.includes(normaliseRef(c.reference)),
  );
  if (byRef) return { key: byRef.key, method: 'AUTO_REF' };
  const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86_400_000;
  const near = candidates.filter(
    (c) => c.amountPaise === line.creditPaise && Math.abs(day(c.date) - day(line.txnDate)) <= toleranceDays,
  );
  return near.length === 1 && near[0] ? { key: near[0].key, method: 'AUTO_AMOUNT_DATE' } : null;
}
