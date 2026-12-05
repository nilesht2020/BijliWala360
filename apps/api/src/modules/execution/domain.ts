import { createHmac } from 'node:crypto';
import type { PerformanceInputs, Shift, WorkSchedule } from '@bijliwala/contracts';
import { dayNumber, shiftMinutes, workingDates } from '../allocation/domain/schedule';

/** Calendar date and minute-of-day of an instant in a time zone. */
export function localParts(at: Date, timeZone: string): { date: string; minute: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minute: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

/** Local "absolute minutes" (days since epoch × 1440 + minute) for comparisons across midnight. */
const abs = (date: string, minute: number) => dayNumber(date) * 1440 + minute;

/** How early before the shift a check-in still counts for that shift. */
export const EARLY_CHECK_IN_MINUTES = 240;

/**
 * Which shift a check-in at local time `now` belongs to (FR-ATT-01, ARCHITECTURE T-14). Attendance
 * is keyed by the date the shift **starts**, so a night shift's check-in after midnight belongs to
 * the previous day. Returns null when no working shift is near.
 */
export function shiftDateFor(schedule: WorkSchedule, now: { date: string; minute: number }): string | null {
  const working = new Set(workingDates(schedule));
  const nowAbs = abs(now.date, now.minute);
  const yesterday = new Date((dayNumber(now.date) - 1) * 86_400_000).toISOString().slice(0, 10);
  const len = shiftMinutes(schedule.shift);
  for (const d of [now.date, yesterday]) {
    if (!working.has(d)) continue;
    const start = abs(d, schedule.shift.startMin);
    if (nowAbs >= start - EARLY_CHECK_IN_MINUTES && nowAbs <= start + len) return d;
  }
  return working.has(now.date) ? now.date : null;
}

/** Minutes after shift start (negative when early). */
export function minutesAfterStart(
  shiftDate: string,
  shift: Shift,
  now: { date: string; minute: number },
): number {
  return abs(now.date, now.minute) - abs(shiftDate, shift.startMin);
}

export function workedMinutes(checkIn: Date, checkOut: Date): number {
  return Math.max(0, Math.round((checkOut.getTime() - checkIn.getTime()) / 60_000));
}

export function overtimeMinutes(worked: number, shift: Shift): number {
  return Math.max(0, worked - shiftMinutes(shift));
}

/* ---------------------------------------------------------------- rotating site codes (QR attendance) */

export function siteCodeKey(secret: string): Buffer {
  return createHmac('sha256', secret).update('site-attendance-code-v1').digest();
}

export function siteCode(key: Buffer, siteId: string, window: number): string {
  const mac = createHmac('sha256', key).update(`${siteId}:${window}`).digest();
  return String(mac.readUInt32BE(0) % 1_000_000).padStart(6, '0');
}

export function codeWindow(at: Date, rotateSeconds: number): number {
  return Math.floor(at.getTime() / 1000 / rotateSeconds);
}

/** Accepts the current code and the previous one (a worker may scan just before it rotates). */
export function isValidSiteCode(
  key: Buffer,
  siteId: string,
  code: string,
  at: Date,
  rotateSeconds: number,
): boolean {
  const w = codeWindow(at, rotateSeconds);
  return code === siteCode(key, siteId, w) || code === siteCode(key, siteId, w - 1);
}

/* ---------------------------------------------------------------- performance (FR-PERF-02) */

export interface PerformanceWeights {
  rating: number;
  attendance: number;
  noShows: number;
  complaints: number;
  cancellations: number;
}

/** New people are neither rewarded nor punished for having no history. */
const NEUTRAL = 0.6;

export function performanceComponents(i: PerformanceInputs): Record<keyof PerformanceWeights, number> {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return {
    rating: i.ratingCount > 0 ? clamp(i.ratingAvg / 5) : NEUTRAL,
    attendance: i.dueDays > 0 ? clamp(i.attendanceRate) : NEUTRAL,
    noShows: clamp(1 - i.noShows * 0.2),
    complaints: clamp(1 - i.validComplaints * 0.25),
    cancellations: clamp(1 - i.cancellations * 0.25),
  };
}

/** Weighted 0..100 score, one decimal. */
export function performanceScore(i: PerformanceInputs, w: PerformanceWeights): number {
  const c = performanceComponents(i);
  const total = (Object.keys(w) as Array<keyof PerformanceWeights>).reduce((a, k) => a + w[k] * c[k], 0);
  return Math.round(total * 1000) / 10;
}
