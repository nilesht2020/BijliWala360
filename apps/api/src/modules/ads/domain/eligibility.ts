import type { AdDevice, AdPage, AdTargeting, AdTargetingCondition } from '@bijliwala/contracts';

/** What the visitor's request tells us. No personal data: page, category, device class, language, time. */
export interface ServeContext {
  page: AdPage;
  pageCategory?: string;
  device: AdDevice;
  language?: string;
  /** Visitor's 2-digit state code, when the page knows it. */
  state?: string;
  now: Date;
}

/* ------------------------------------------------------------------ site-local time */

/** India has no daylight saving, so IST is a fixed UTC+05:30. */
const IST_OFFSET_MS = 330 * 60 * 1000;

export function istParts(now: Date): { dayOfWeek: number; minuteOfDay: number; date: string } {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  return {
    dayOfWeek: shifted.getUTCDay(),
    minuteOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
    date: shifted.toISOString().slice(0, 10),
  };
}

/* ------------------------------------------------------------------ schedule */

export interface ScheduleLike {
  startAt: Date;
  endAt: Date | null;
  daysOfWeek?: number[];
  dailyStartMin?: number | null;
  dailyEndMin?: number | null;
}

/**
 * Inside [startAt, endAt), on an allowed IST day, and inside the daily IST window. A window whose
 * start is after its end wraps past midnight (22:00–06:00). Days are checked on the current IST day.
 */
export function isWithinSchedule(s: ScheduleLike, now: Date): boolean {
  if (now.getTime() < s.startAt.getTime()) return false;
  if (s.endAt && now.getTime() >= s.endAt.getTime()) return false;
  const { dayOfWeek, minuteOfDay } = istParts(now);
  if (s.daysOfWeek && s.daysOfWeek.length > 0 && !s.daysOfWeek.includes(dayOfWeek)) return false;
  const from = s.dailyStartMin;
  const to = s.dailyEndMin;
  if (from !== undefined && from !== null && to !== undefined && to !== null) {
    const inside =
      from < to ? minuteOfDay >= from && minuteOfDay < to : minuteOfDay >= from || minuteOfDay < to;
    if (!inside) return false;
  }
  return true;
}

/** Campaign dates are inclusive calendar days in IST. */
export function isWithinCampaignDates(c: { startDate: string; endDate: string }, now: Date): boolean {
  const today = istParts(now).date;
  return c.startDate <= today && today <= c.endDate;
}

/* ------------------------------------------------------------------ targeting */

function contextValue(field: AdTargetingCondition['field'], ctx: ServeContext): string | undefined {
  switch (field) {
    case 'page':
      return ctx.page;
    case 'pageCategory':
      return ctx.pageCategory?.toLowerCase();
    case 'deviceType':
      return ctx.device;
    case 'language':
      // Match on the primary subtag: a rule for "hi" matches "hi-IN".
      return ctx.language?.toLowerCase().split('-')[0];
    case 'dayOfWeek':
      return String(istParts(ctx.now).dayOfWeek);
    case 'state':
      return ctx.state;
  }
}

export function matchesCondition(c: AdTargetingCondition, ctx: ServeContext): boolean {
  const actual = contextValue(c.field, ctx);
  const values =
    c.field === 'pageCategory' || c.field === 'language' ? c.value.map((v) => v.toLowerCase()) : c.value;
  // Unknown context (e.g. no category on the home page): IN fails, NOT_IN passes.
  const listed = actual !== undefined && values.includes(actual);
  return c.operator === 'IN' ? listed : !listed;
}

/** No targeting, or an empty rule, means "everyone". */
export function matchesTargeting(t: AdTargeting | null | undefined, ctx: ServeContext): boolean {
  if (!t) return true;
  const results = [
    ...t.conditions.map((c) => matchesCondition(c, ctx)),
    ...t.groups.map((g) => {
      const inner = g.conditions.map((c) => matchesCondition(c, ctx));
      return g.operator === 'AND' ? inner.every(Boolean) : inner.some(Boolean);
    }),
  ];
  if (results.length === 0) return true;
  return t.operator === 'AND' ? results.every(Boolean) : results.some(Boolean);
}
