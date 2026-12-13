import { useState } from 'react';
import { useToast } from '@/components/ui/toast';
import { BILLING_UNITS, estimateBudget, PLANNER_TRADES, type BillingUnit } from '@/lib/budget';
import { useHomeQuote } from './quote-state';

const select =
  'w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none';
const slider = 'h-2 w-full cursor-pointer rounded-lg bg-slate-200 accent-amber-500';

const POINTS = [
  'Supports per-day, per-hour, and monthly billing structures',
  'Advance milestone & credit-period terms configured per account',
  'Send your estimate directly into the official quote form',
];

export function BudgetPlanner() {
  const { update, goToQuote } = useHomeQuote();
  const toast = useToast();
  const [tradeSlug, setTradeSlug] = useState(PLANNER_TRADES[0]!.slug);
  const [unit, setUnit] = useState<BillingUnit>('day');
  const [people, setPeople] = useState(2);
  const [days, setDays] = useState(12);
  const trade = PLANNER_TRADES.find((t) => t.slug === tradeSlug) ?? PLANNER_TRADES[0]!;
  const estimate = estimateBudget({ trade, unit, people, days });

  const useInQuote = () => {
    const line = `${estimate.formula} · Indicative subtotal ${estimate.subtotalText} (excl. GST).`;
    update({ trade: trade.slug, headcount: people, notes: line, summary: `Selected estimate: ${line}` });
    goToQuote();
    toast({
      title: `Estimate (${estimate.subtotalText} excl. GST) attached to Quote Request.`,
      tone: 'success',
    });
  };

  return (
    <section
      id="budget-planner"
      className="scroll-mt-20 border-y border-slate-200 bg-slate-50/80 py-14 lg:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <span className="text-xs font-extrabold uppercase tracking-wider text-teal-800">
              Quick Budget Planner
            </span>
            <h2 className="mt-2 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-4xl">
              Estimate Your Manpower Requirement
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Get an indicative estimate based on trade category, headcount, billing unit (Day, Hour, or
              Month), and duration. Final commercial quotes are tailored to site shift rules, travel radius,
              and applicable GST.
            </p>
            <ul className="mt-5 space-y-2.5 text-xs font-medium text-slate-700 sm:text-sm">
              {POINTS.map((p) => (
                <li key={p} className="flex items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="planner-trade" className="mb-1.5 block text-xs font-bold text-slate-700">
                    Trade / Skill Category
                  </label>
                  <select
                    id="planner-trade"
                    className={select}
                    value={tradeSlug}
                    onChange={(e) => setTradeSlug(e.target.value)}
                  >
                    {PLANNER_TRADES.map((t) => (
                      <option key={t.slug} value={t.slug}>
                        {t.name} (Indicative ₹{t.dayRate}/day)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="planner-unit" className="mb-1.5 block text-xs font-bold text-slate-700">
                    Billing Unit
                  </label>
                  <select
                    id="planner-unit"
                    className={select}
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as BillingUnit)}
                  >
                    {BILLING_UNITS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                    <label htmlFor="planner-people" className="text-slate-700">
                      Number of People:
                    </label>
                    <span className="font-extrabold text-amber-700">{people}</span>
                  </div>
                  <input
                    id="planner-people"
                    type="range"
                    min={1}
                    max={50}
                    value={people}
                    onChange={(e) => setPeople(Number(e.target.value))}
                    className={slider}
                  />
                </div>
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                    <label htmlFor="planner-days" className="text-slate-700">
                      Duration (Days):
                    </label>
                    <span className="font-extrabold text-amber-700">{days}</span>
                  </div>
                  <input
                    id="planner-days"
                    type="range"
                    min={1}
                    max={90}
                    value={days}
                    onChange={(e) => setDays(Number(e.target.value))}
                    className={slider}
                  />
                </div>
              </div>

              <div className="mt-6 flex flex-col justify-between gap-4 rounded-2xl border border-amber-200/90 bg-amber-50/45 p-5 sm:flex-row sm:items-center">
                <div aria-live="polite">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Indicative subtotal (excl. GST)
                  </div>
                  <div
                    className="mt-1 text-2xl font-extrabold text-slate-950 sm:text-3xl"
                    data-testid="planner-subtotal"
                  >
                    {estimate.subtotalText}
                  </div>
                  <div className="mt-0.5 text-xs font-medium text-slate-600">{estimate.formula}</div>
                </div>
                <button
                  type="button"
                  onClick={useInQuote}
                  className="shrink-0 rounded-xl bg-amber-500 px-5 py-3 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-400 sm:text-sm"
                >
                  Use in Quote Request →
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
