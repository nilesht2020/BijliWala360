import { describe, expect, it } from 'vitest';
import { estimateBudget, PLANNER_TRADES } from './budget';

const electrician = PLANNER_TRADES[0]!;

describe('estimateBudget', () => {
  it('multiplies people, days and the day rate', () => {
    const e = estimateBudget({ trade: electrician, unit: 'day', people: 2, days: 12 });
    expect(e.subtotal).toBe(22_800);
    expect(e.subtotalText).toBe('₹22,800');
    expect(e.formula).toBe('2 people × 12 days × ₹950/day (Electrician / Electrical)');
  });

  it('bills 8 hours a day at the rounded hourly rate', () => {
    const e = estimateBudget({ trade: electrician, unit: 'hour', people: 1, days: 1 });
    expect(e.subtotal).toBe(8 * 119);
    expect(e.formula).toBe('1 person × 1 day × ₹119/hr (Electrician / Electrical)');
  });

  it('bills whole months of 26 days, at least one', () => {
    expect(estimateBudget({ trade: electrician, unit: 'month', people: 3, days: 5 }).subtotal).toBe(
      3 * 950 * 26,
    );
    expect(estimateBudget({ trade: electrician, unit: 'month', people: 1, days: 52 }).subtotal).toBe(
      2 * 950 * 26,
    );
  });

  it('formats large amounts with Indian digit grouping', () => {
    expect(estimateBudget({ trade: electrician, unit: 'day', people: 50, days: 90 }).subtotalText).toBe(
      '₹42,75,000',
    );
  });
});
