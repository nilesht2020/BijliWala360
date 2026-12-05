/**
 * Pure wage calculation (ARCHITECTURE §11.3 `computePayrollLine`). Inputs are approved attendance
 * and the assignment's pay rate only; billing figures never reach this function (BR-FIN-06).
 */

export interface PayrollComponentConfig {
  code: string;
  name: string;
  kind: 'ALLOWANCE' | 'DEDUCTION';
  basis: 'PER_DAY_PAISE' | 'PERCENT_OF_WAGE_BP';
  value: number;
}

export interface PayInput {
  days: number;
  workedMinutes: number;
  overtimeMinutes: number;
  payRatePaise: number;
  payUnit: 'HOUR' | 'DAY' | 'MONTH' | 'FIXED';
  shiftMinutes: number;
}

export interface PayResult {
  wagePaise: number;
  overtimePaise: number;
  allowances: Array<{ code: string; name: string; amountPaise: number }>;
  deductions: Array<{ code: string; name: string; amountPaise: number }>;
  grossPaise: number;
  netPaise: number;
}

/** Wage and overtime for one assignment's approved days. Fixed-price work is not paid per day. */
export function wageFor(
  i: PayInput,
  opts: { monthDays: number; overtimeBp: number },
): { wagePaise: number; overtimePaise: number } {
  if (i.payUnit === 'FIXED' || i.payRatePaise <= 0) return { wagePaise: 0, overtimePaise: 0 };
  let wage: number;
  let hourly: number;
  if (i.payUnit === 'HOUR') {
    wage = Math.round((i.workedMinutes * i.payRatePaise) / 60);
    hourly = i.payRatePaise;
  } else {
    const perDay = i.payUnit === 'MONTH' ? i.payRatePaise / opts.monthDays : i.payRatePaise;
    wage = Math.round(i.days * perDay);
    hourly = i.shiftMinutes > 0 ? (perDay * 60) / i.shiftMinutes : 0;
  }
  const overtime =
    opts.overtimeBp > 0 ? Math.round((i.overtimeMinutes * hourly * opts.overtimeBp) / 10_000 / 60) : 0;
  return { wagePaise: wage, overtimePaise: overtime };
}

/** Adds the configured allowances and deductions; net never goes below zero. */
export function computePayrollLine(
  parts: { wagePaise: number; overtimePaise: number; days: number },
  components: PayrollComponentConfig[],
): PayResult {
  const amount = (c: PayrollComponentConfig) =>
    c.basis === 'PER_DAY_PAISE' ? c.value * parts.days : Math.round((parts.wagePaise * c.value) / 10_000);
  const allowances = components
    .filter((c) => c.kind === 'ALLOWANCE')
    .map((c) => ({ code: c.code, name: c.name, amountPaise: amount(c) }))
    .filter((c) => c.amountPaise > 0);
  const deductionsRaw = components
    .filter((c) => c.kind === 'DEDUCTION')
    .map((c) => ({ code: c.code, name: c.name, amountPaise: amount(c) }))
    .filter((c) => c.amountPaise > 0);
  const gross = parts.wagePaise + parts.overtimePaise + allowances.reduce((a, c) => a + c.amountPaise, 0);
  // Deductions are capped at gross, in order.
  let left = gross;
  const deductions = deductionsRaw.map((d) => {
    const take = Math.min(d.amountPaise, left);
    left -= take;
    return { ...d, amountPaise: take };
  });
  const deducted = deductions.reduce((a, d) => a + d.amountPaise, 0);
  return {
    wagePaise: parts.wagePaise,
    overtimePaise: parts.overtimePaise,
    allowances,
    deductions,
    grossPaise: gross,
    netPaise: gross - deducted,
  };
}
