/** Indicative manpower budget used by the home page planner. Rates are illustrative, excl. GST. */

export type BillingUnit = 'day' | 'hour' | 'month';

export interface PlannerTrade {
  /** Category slug this trade maps to (used to pre-select the category on the quote form). */
  slug: string;
  name: string;
  dayRate: number;
}

export const PLANNER_TRADES: PlannerTrade[] = [
  { slug: 'electrical', name: 'Electrician / Electrical', dayRate: 950 },
  { slug: 'hvac', name: 'HVAC & AC Technician', dayRate: 1050 },
  { slug: 'carpentry', name: 'Carpenter / Interior Crew', dayRate: 850 },
  { slug: 'security', name: 'Security & Site Safety', dayRate: 750 },
];

export const BILLING_UNITS: Array<{ value: BillingUnit; label: string }> = [
  { value: 'day', label: 'Per Day (Shift)' },
  { value: 'hour', label: 'Per Hour (8h/day)' },
  { value: 'month', label: 'Per Month (26 days)' },
];

const HOURS_PER_DAY = 8;
const DAYS_PER_MONTH = 26;

export interface BudgetEstimate {
  subtotal: number;
  /** e.g. "₹22,800" */
  subtotalText: string;
  /** e.g. "2 people × 12 days × ₹950/day (Electrician / Electrical)" */
  formula: string;
}

export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function estimateBudget(input: {
  trade: PlannerTrade;
  unit: BillingUnit;
  people: number;
  days: number;
}): BudgetEstimate {
  const { trade, unit, people, days } = input;
  let rate = trade.dayRate;
  let unitLabel = 'day';
  let subtotal: number;
  if (unit === 'hour') {
    rate = Math.round(trade.dayRate / HOURS_PER_DAY);
    unitLabel = 'hr';
    subtotal = people * days * HOURS_PER_DAY * rate;
  } else if (unit === 'month') {
    rate = trade.dayRate * DAYS_PER_MONTH;
    unitLabel = 'month';
    subtotal = people * Math.max(1, Math.round(days / DAYS_PER_MONTH)) * rate;
  } else {
    subtotal = people * days * rate;
  }
  return {
    subtotal,
    subtotalText: formatRupees(subtotal),
    formula: `${people} ${people === 1 ? 'person' : 'people'} × ${days} ${days === 1 ? 'day' : 'days'} × ${formatRupees(rate)}/${unitLabel} (${trade.name})`,
  };
}
