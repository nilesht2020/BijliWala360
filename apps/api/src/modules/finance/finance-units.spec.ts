import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computePayrollLine, wageFor } from '../payroll/domain';
import {
  ageingBucket,
  attendanceBillingLines,
  creditNoteTax,
  fifoAllocate,
  matchBankLine,
  parseAmountToPaise,
  parseCsv,
  parseStatementDate,
  roundOffOf,
  withTax,
} from './domain';

describe('invoice totals (FR-INVC-03)', () => {
  const line = (amountPaise: number) => ({
    description: 'x',
    sacCode: '998519',
    quantity: 1,
    unit: 'day',
    ratePaise: amountPaise,
    amountPaise,
    gstRateBp: 1800,
  });

  it('splits CGST and SGST within a state, IGST across states', () => {
    const intra = withTax([line(100_000)], '27', '27');
    expect(intra.lines[0]).toMatchObject({ cgstPaise: 9_000, sgstPaise: 9_000, igstPaise: 0 });
    const inter = withTax([line(100_000)], '27', '29');
    expect(inter.lines[0]).toMatchObject({ cgstPaise: 0, sgstPaise: 0, igstPaise: 18_000 });
    expect(inter.totalPaise).toBe(118_000);
  });

  it('rounds the total to the nearest rupee', () => {
    expect(roundOffOf(118_049)).toBe(-49);
    expect(roundOffOf(118_050)).toBe(50);
    const t = withTax([line(33_333)], '27', '27');
    expect(t.totalPaise % 100).toBe(0);
    expect(t.totalPaise).toBe(t.subtotalPaise + t.taxPaise + t.roundOffPaise);
  });

  it('credits GST in the invoice proportion', () => {
    expect(creditNoteTax(10_000, 100_000, 18_000)).toBe(1_800);
  });
});

describe('attendance billing (FR-BIL-01)', () => {
  const opts = { monthDays: 26, overtimeBp: 10_000, sacCode: '998519', gstRateBp: 1800, periodLabel: 'May' };
  it('bills day, month and hour rates, with overtime', () => {
    const lines = attendanceBillingLines(
      [
        {
          title: 'Electrician',
          unit: 'DAY',
          billRatePaise: 120_000,
          days: 5,
          workedMinutes: 2700,
          overtimeMinutes: 60,
          shiftMinutes: 540,
        },
        {
          title: 'Supervisor',
          unit: 'MONTH',
          billRatePaise: 2_600_000,
          days: 13,
          workedMinutes: 0,
          overtimeMinutes: 0,
          shiftMinutes: 480,
        },
        {
          title: 'Helper',
          unit: 'HOUR',
          billRatePaise: 15_000,
          days: 2,
          workedMinutes: 900,
          overtimeMinutes: 0,
          shiftMinutes: 480,
        },
        {
          title: 'Install',
          unit: 'FIXED',
          billRatePaise: 500_000,
          days: 3,
          workedMinutes: 0,
          overtimeMinutes: 0,
          shiftMinutes: 480,
        },
      ],
      opts,
    );
    expect(lines.map((l) => l.amountPaise)).toEqual([600_000, 13_333, 1_300_000, 225_000]);
    expect(lines.find((l) => l.description.includes('overtime'))?.amountPaise).toBe(13_333);
  });
});

describe('allocation and ageing (FR-BPAY-05, FR-REC-04)', () => {
  it('fills the oldest invoice first and keeps the rest unapplied', () => {
    expect(
      fifoAllocate(150, [
        { id: 'a', balancePaise: 100 },
        { id: 'b', balancePaise: 30 },
      ]),
    ).toEqual({
      allocations: [
        { invoiceId: 'a', amountPaise: 100 },
        { invoiceId: 'b', amountPaise: 30 },
      ],
      unappliedPaise: 20,
    });
  });
  it('buckets by days past due', () => {
    expect(ageingBucket('2030-01-10', '2030-01-10')).toBe('current');
    expect(ageingBucket('2030-01-01', '2030-01-20')).toBe('d1to30');
    expect(ageingBucket('2030-01-01', '2030-03-01')).toBe('d31to60');
    expect(ageingBucket('2029-01-01', '2030-03-01')).toBe('over90');
  });
});

describe('bank statements (FR-REC-02)', () => {
  it('parses quoted CSV, Indian amounts and dates', () => {
    expect(parseCsv('Date,Narration,Credit\n05/01/2030,"NEFT, UTR 123","1,23,456.50"\r\n')).toEqual([
      ['Date', 'Narration', 'Credit'],
      ['05/01/2030', 'NEFT, UTR 123', '1,23,456.50'],
    ]);
    expect(parseAmountToPaise('1,23,456.50')).toBe(12_345_650);
    expect(parseAmountToPaise('(250.00)')).toBe(-25_000);
    expect(parseAmountToPaise('abc')).toBeNull();
    expect(parseStatementDate('05/01/2030', 'DD/MM/YYYY')).toBe('2030-01-05');
    expect(parseStatementDate('2030-01-05', 'YYYY-MM-DD')).toBe('2030-01-05');
    expect(parseStatementDate('31/02/2030', 'DD/MM/YYYY')).toBeNull();
  });

  it('matches by reference first, then by a unique amount within the tolerance', () => {
    const c = [
      { key: 'p1', reference: 'UTR-9988', amountPaise: 50_000, date: '2030-01-04' },
      { key: 'p2', reference: 'UTR-7777', amountPaise: 70_000, date: '2030-01-04' },
    ];
    expect(
      matchBankLine({ creditPaise: 50_000, txnDate: '2030-01-09', description: 'NEFT UTR9988 ACME' }, c, 1),
    ).toEqual({ key: 'p1', method: 'AUTO_REF' });
    expect(
      matchBankLine({ creditPaise: 70_000, txnDate: '2030-01-05', description: 'deposit' }, c, 2),
    ).toEqual({ key: 'p2', method: 'AUTO_AMOUNT_DATE' });
    expect(
      matchBankLine({ creditPaise: 70_000, txnDate: '2030-01-15', description: 'deposit' }, c, 2),
    ).toBeNull();
  });
});

describe('payroll (FR-PAY-01, BR-FIN-06)', () => {
  it('pays day, month and hour rates with overtime', () => {
    expect(
      wageFor(
        {
          days: 5,
          workedMinutes: 2700,
          overtimeMinutes: 60,
          payRatePaise: 90_000,
          payUnit: 'DAY',
          shiftMinutes: 540,
        },
        { monthDays: 26, overtimeBp: 15_000 },
      ),
    ).toEqual({
      wagePaise: 450_000,
      overtimePaise: 15_000,
    });
    expect(
      wageFor(
        {
          days: 13,
          workedMinutes: 0,
          overtimeMinutes: 0,
          payRatePaise: 2_600_000,
          payUnit: 'MONTH',
          shiftMinutes: 480,
        },
        { monthDays: 26, overtimeBp: 0 },
      ).wagePaise,
    ).toBe(1_300_000);
    expect(
      wageFor(
        {
          days: 3,
          workedMinutes: 600,
          overtimeMinutes: 0,
          payRatePaise: 10_000,
          payUnit: 'FIXED',
          shiftMinutes: 480,
        },
        { monthDays: 26, overtimeBp: 0 },
      ).wagePaise,
    ).toBe(0);
  });

  it('applies allowances and caps deductions at gross', () => {
    const r = computePayrollLine({ wagePaise: 100_000, overtimePaise: 0, days: 4 }, [
      { code: 'FOOD', name: 'Food', kind: 'ALLOWANCE', basis: 'PER_DAY_PAISE', value: 5_000 },
      { code: 'PF', name: 'PF', kind: 'DEDUCTION', basis: 'PERCENT_OF_WAGE_BP', value: 1_200 },
      { code: 'BIG', name: 'Big', kind: 'DEDUCTION', basis: 'PER_DAY_PAISE', value: 1_000_000 },
    ]);
    expect(r.grossPaise).toBe(120_000);
    expect(r.deductions.map((d) => d.amountPaise)).toEqual([12_000, 108_000]);
    expect(r.netPaise).toBe(0);
  });

  it('never reads billing rates (ARCHITECTURE §11.3)', () => {
    for (const f of ['payroll.module.ts', 'domain.ts']) {
      const src = readFileSync(join(__dirname, '..', 'payroll', f), 'utf8');
      expect(src).not.toMatch(/billRate|billUnit|docsByIds|InvoicesService/);
    }
  });
});
