import type { Shift, WorkSchedule } from '@bijliwala/contracts';

/**
 * Pure schedule arithmetic for commitments (ARCHITECTURE §6.3, BR-ALC-04). Dates are calendar
 * dates (YYYY-MM-DD) in the site timezone; shifts are minutes from local midnight and may cross
 * midnight (end <= start), in which case the shift spills into the next calendar day.
 */

const DAY_MS = 86_400_000;

export function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

export function dateOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday, matching `weekdays` in schedules. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function shiftMinutes(shift: Shift): number {
  return shift.endMin > shift.startMin ? shift.endMin - shift.startMin : 1440 - shift.startMin + shift.endMin;
}

/** Every date the schedule works on: within the range, on a listed weekday, not excluded. */
export function workingDates(
  s: Pick<WorkSchedule, 'startDate' | 'endDate' | 'weekdays' | 'excludedDates'>,
): string[] {
  const out: string[] = [];
  const excluded = new Set(s.excludedDates);
  const days = new Set(s.weekdays);
  const end = dayNumber(s.endDate);
  for (let d = dayNumber(s.startDate); d <= end; d += 1) {
    const date = dateOfDay(d);
    if (days.has(new Date(d * DAY_MS).getUTCDay()) && !excluded.has(date)) out.push(date);
  }
  return out;
}

/**
 * True when two schedules put the same person at work at the same time on some day. Each working
 * date becomes an absolute interval [day*1440 + start, + duration); an overnight shift of one
 * schedule can therefore collide with the next day's shift of the other.
 */
export function overlaps(a: WorkSchedule, b: WorkSchedule): boolean {
  const aStart = dayNumber(a.startDate);
  const aEnd = dayNumber(a.endDate);
  const bStart = dayNumber(b.startDate);
  const bEnd = dayNumber(b.endDate);
  // Allow one day of slack on each side for shifts crossing midnight.
  if (aStart > bEnd + 1 || bStart > aEnd + 1) return false;

  const aLen = shiftMinutes(a.shift);
  const bLen = shiftMinutes(b.shift);
  const bDays = new Set(workingDates(b).map(dayNumber));
  if (bDays.size === 0) return false;

  for (const date of workingDates(a)) {
    const d = dayNumber(date);
    if (d < bStart - 1 || d > bEnd + 1) continue;
    const s1 = d * 1440 + a.shift.startMin;
    const e1 = s1 + aLen;
    for (const bd of [d - 1, d, d + 1]) {
      if (!bDays.has(bd)) continue;
      const s2 = bd * 1440 + b.shift.startMin;
      const e2 = s2 + bLen;
      if (s1 < e2 && s2 < e1) return true;
    }
  }
  return false;
}

export interface Availability {
  weekly: Array<{ dow: number; startMin: number; endMin: number }>;
  blockedDates: string[];
}

/**
 * The provider's own calendar (FR-MAT-02 "available on the job dates"): no blocked date falls on a
 * working date, and when weekly hours are set, every working weekday has a slot covering the shift.
 * An empty weekly calendar means "any time".
 */
export function calendarConflicts(availability: Availability | undefined, s: WorkSchedule): string[] {
  if (!availability) return [];
  const problems: string[] = [];
  const dates = workingDates(s);
  const blocked = new Set(availability.blockedDates ?? []);
  const hit = dates.filter((d) => blocked.has(d));
  if (hit.length > 0)
    problems.push(`Unavailable on ${hit.slice(0, 3).join(', ')}${hit.length > 3 ? '…' : ''}`);
  const weekly = availability.weekly ?? [];
  if (weekly.length > 0) {
    const overnight = s.shift.endMin <= s.shift.startMin;
    const workedWeekdays = new Set(dates.map(weekdayOf));
    for (const dow of workedWeekdays) {
      const covered = weekly.some(
        (w) =>
          w.dow === dow && w.startMin <= s.shift.startMin && (overnight ? true : w.endMin >= s.shift.endMin),
      );
      if (!covered) {
        problems.push('Weekly availability does not cover the shift');
        break;
      }
    }
  }
  return problems;
}

/** Restricts a schedule to the dates a provider said they are available (partial availability). */
export function restrictToDates(s: WorkSchedule, available: string[]): WorkSchedule {
  const allowed = new Set(available);
  const dates = workingDates(s).filter((d) => allowed.has(d));
  if (dates.length === 0)
    return { ...s, excludedDates: [...new Set([...s.excludedDates, ...workingDates(s)])] };
  const startDate = dates[0] as string;
  const endDate = dates[dates.length - 1] as string;
  const excluded = workingDates({ ...s, startDate, endDate }).filter((d) => !allowed.has(d));
  return { ...s, startDate, endDate, excludedDates: [...new Set([...s.excludedDates, ...excluded])].sort() };
}

/** Great-circle distance in km between two [lng, lat] points. */
export function haversineKm(a: [number, number], b: [number, number]): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
