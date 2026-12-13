import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fieldClass, useHomeQuote, type TradeOption } from './quote-state';

const label = 'mb-1 block text-xs font-semibold text-slate-700';

/** "+91 98765 43210", "09876543210" or "9876543210" → "+919876543210"; anything else is returned trimmed. */
export function toE164India(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return trimmed;
}

/** Build the /request-a-quote link that pre-fills the full enquiry form. */
export function quoteHandoffUrl(values: {
  name: string;
  company: string;
  mobile: string;
  email: string;
  trade: string;
  city: string;
  headcount: number;
  notes: string;
}): string {
  const params = new URLSearchParams();
  const set = (k: string, v: string) => v.trim() && params.set(k, v.trim());
  set('name', values.name);
  set('company', values.company);
  set('mobile', values.mobile ? toE164India(values.mobile) : '');
  set('email', values.email);
  set('trade', values.trade);
  set('city', values.city);
  if (values.headcount >= 1) params.set('headcount', String(values.headcount));
  set('notes', values.notes);
  return `/request-a-quote?${params.toString()}`;
}

export function QuoteDesk({ trades }: { trades: TradeOption[] }) {
  const { draft, update } = useHomeQuote();
  const navigate = useNavigate();
  const [mobileError, setMobileError] = useState(false);
  const trade = trades.some((t) => t.slug === draft.trade) ? draft.trade : (trades[0]?.slug ?? '');

  return (
    <section
      id="quote-section"
      className="scroll-mt-20 border-t border-slate-200 bg-gradient-to-b from-slate-50 to-white py-16 lg:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
              Direct Work-Order &amp; Quote Desk
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Request Manpower or Site Callback
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Share your site details, skill requirement, and preferred schedule. Our operations team prepares
              structured quotes with clear shift terms and GST invoicing.
            </p>
            {draft.summary && (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs font-semibold text-amber-950">
                {draft.summary}
              </p>
            )}
            <div className="mt-6 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-700">
              <div className="font-bold text-slate-900">What happens after you submit?</div>
              {[
                'Requirement is mapped to verified professionals and crews in your city/PIN radius.',
                'Commercial quote & work-order terms are shared with transparent billing milestones.',
                'Once approved, shift check-ins, attendance logs, and GST invoices stay organized in one place.',
              ].map((step, i) => (
                <div key={step} className="flex items-start gap-2.5">
                  <span className="font-bold text-teal-800">{i + 1}.</span>
                  <span>{step}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7">
            <form
              aria-label="Quotation request"
              className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-lg shadow-slate-200/40 sm:p-8"
              onSubmit={(e) => {
                e.preventDefault();
                if (!/^\+[1-9]\d{7,14}$/.test(toE164India(draft.mobile))) {
                  setMobileError(true);
                  return;
                }
                navigate(quoteHandoffUrl({ ...draft, trade }));
              }}
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="quote-name" className={label}>
                    Full Name *
                  </label>
                  <input
                    id="quote-name"
                    required
                    minLength={2}
                    autoComplete="name"
                    placeholder="Your name"
                    className={fieldClass}
                    value={draft.name}
                    onChange={(e) => update({ name: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="quote-company" className={label}>
                    Company / Organization
                  </label>
                  <input
                    id="quote-company"
                    autoComplete="organization"
                    placeholder="Company or site name"
                    className={fieldClass}
                    value={draft.company}
                    onChange={(e) => update({ company: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="quote-mobile" className={label}>
                    Phone / WhatsApp *
                  </label>
                  <input
                    id="quote-mobile"
                    type="tel"
                    required
                    autoComplete="tel"
                    placeholder="+91 98XXX XXXXX"
                    aria-invalid={mobileError}
                    aria-describedby={mobileError ? 'quote-mobile-error' : undefined}
                    className={fieldClass}
                    value={draft.mobile}
                    onChange={(e) => {
                      setMobileError(false);
                      update({ mobile: e.target.value });
                    }}
                  />
                  {mobileError && (
                    <p id="quote-mobile-error" className="mt-1 text-xs font-medium text-rose-700">
                      Enter a valid mobile number, e.g. +91 98765 43210.
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="quote-email" className={label}>
                    Work Email *
                  </label>
                  <input
                    id="quote-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="name@company.com"
                    className={fieldClass}
                    value={draft.email}
                    onChange={(e) => update({ email: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="quote-trade" className={label}>
                    Primary Trade
                  </label>
                  <select
                    id="quote-trade"
                    className={`${fieldClass} font-medium`}
                    value={trade}
                    onChange={(e) => update({ trade: e.target.value })}
                  >
                    {trades.map((t) => (
                      <option key={t.slug} value={t.slug}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="quote-city" className={label}>
                    City &amp; PIN Code *
                  </label>
                  <input
                    id="quote-city"
                    required
                    className={fieldClass}
                    value={draft.city}
                    onChange={(e) => update({ city: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="quote-headcount" className={label}>
                    Estimated Headcount
                  </label>
                  <input
                    id="quote-headcount"
                    type="number"
                    min={1}
                    max={500}
                    className={fieldClass}
                    value={draft.headcount}
                    onChange={(e) => update({ headcount: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="quote-notes" className={label}>
                  Scope, Shift Timings &amp; Duration
                </label>
                <textarea
                  id="quote-notes"
                  rows={3}
                  placeholder="Describe site location, number of shifts, start date, or AMC requirements..."
                  className={fieldClass}
                  value={draft.notes}
                  onChange={(e) => update({ notes: e.target.value })}
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-amber-500 px-6 py-3.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-400"
              >
                Submit Quotation Request
              </button>
              <p className="text-center text-[11px] text-slate-500">
                Next, confirm the start date and shift on the full request form. Nothing is sent until you
                submit it.
              </p>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
