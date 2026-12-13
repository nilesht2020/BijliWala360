import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Advertisement } from '@/components/ads/advertisement';
import { usePageMeta } from '@/components/cms/blocks';
import { useActiveCity } from '@/components/marketing/city-picker';
import { quoteHandoffUrl, toE164India } from '@/components/marketing/home/quote-desk';
import type { CategoryCardData } from '@/components/marketing/service-category-card';
import { FALLBACK_CATEGORIES } from '@/content/home';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-client';

const TITLE = 'Hire technical manpower';
const DESCRIPTION =
  'Share your technical manpower requirement. We reply with an itemised quotation including GST, usually within one working day.';

const INDIAN_MOBILE = /^\+91[6-9]\d{9}$/;

const HIGHLIGHTS = [
  {
    num: '1',
    numClass: 'bg-amber-100 text-amber-900',
    title: 'No Account Needed Upfront',
    text: 'Send your requirement directly; your company account is created when you accept the quotation.',
  },
  {
    num: '2',
    numClass: 'bg-teal-100 text-teal-900',
    title: 'Itemized Quotation Including GST',
    text: 'Rates reflect trade, city, shift, and duration—with every charge, including GST, shown clearly.',
  },
  {
    num: '3',
    numClass: 'bg-slate-100 text-slate-800',
    title: 'Fast Turnaround',
    text: 'Our team reviews your scope and sends a quotation, usually within one working day.',
  },
];

const FAQS = [
  {
    num: '01',
    numClass: 'bg-amber-100 text-amber-900',
    q: 'Do I need an account?',
    a: 'No. Send the requirement now; we create your company account when you accept the quotation.',
  },
  {
    num: '02',
    numClass: 'bg-teal-100 text-teal-900',
    q: 'What does it cost?',
    a: 'Rates depend on trade, city, shift and duration. The quotation shows every charge, including GST.',
  },
];

const SHIFTS = ['General / Day Shift', 'Night Shift', 'Rotational / Multi-Shift'];
const DURATIONS = ['Daily', 'Weekly', 'Monthly', 'Shutdown / Project'];

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none';
const smallFieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-amber-500 focus:outline-none';
const labelClass = 'mb-1 block text-xs font-semibold text-slate-700';

/** Prefer the catalogue's technical-manpower category as the default trade. */
function defaultTrade(services: CategoryCardData[]): string {
  return (services.find((s) => /technical/i.test(s.slug)) ?? services[0])?.slug ?? '';
}

/**
 * "Technical manpower" page (approved BijliWala360 "Hire manpower" design), linked from the
 * Services menu. The requirement form hands off to /request-a-quote, which creates the enquiry.
 */
export default function TechnicalManpowerPage() {
  usePageMeta(TITLE, DESCRIPTION);
  const navigate = useNavigate();
  const { city } = useActiveCity();
  const categories = useQuery({
    queryKey: queryKeys.categories.tree(),
    queryFn: () => api.get<CategoryCardData[]>('/public/categories', { level: 1 }),
  });
  const services: CategoryCardData[] = useMemo(
    () => (categories.data?.length ? categories.data : categories.isLoading ? [] : FALLBACK_CATEGORIES),
    [categories.data, categories.isLoading],
  );

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [trade, setTrade] = useState('');
  const [site, setSite] = useState(city);
  const [shift, setShift] = useState(SHIFTS[0]!);
  const [duration, setDuration] = useState('Monthly');
  const [headcount, setHeadcount] = useState('4');
  const [details, setDetails] = useState('');
  const [mobileError, setMobileError] = useState('');
  const siteTouched = useRef(false);

  useEffect(() => {
    if (!siteTouched.current) setSite(city);
  }, [city]);
  useEffect(() => {
    if (services.length && !services.some((s) => s.slug === trade)) setTrade(defaultTrade(services));
  }, [services, trade]);

  function toForm() {
    document.getElementById('requirement-form')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const e164 = toE164India(mobile);
    if (!INDIAN_MOBILE.test(e164)) {
      setMobileError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setMobileError('');
    navigate(
      quoteHandoffUrl({
        name,
        company: '',
        mobile: e164,
        email: '',
        trade,
        city: site,
        headcount: Number(headcount) || 0,
        notes: [`Shift: ${shift}`, `Duration: ${duration}`, details.trim()].filter(Boolean).join('\n'),
      }),
    );
  }

  return (
    <div className="bg-white text-slate-900">
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white pb-14 pt-10 lg:pb-16 lg:pt-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-900">
                Direct Requirement Intake
              </div>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
                Hire technical manpower
              </h1>
              <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
                Share your requirement. We reply with a quotation, usually within one working day.
              </p>

              <ul className="mt-7 space-y-3.5">
                {HIGHLIGHTS.map((h) => (
                  <li
                    key={h.title}
                    className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${h.numClass}`}
                    >
                      {h.num}
                    </span>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{h.title}</div>
                      <p className="mt-0.5 text-xs text-slate-600">{h.text}</p>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Admin → Advertisement Management, "Service category — sidebar" */}
              <div className="mt-6">
                <Advertisement
                  placementId="AD_CATEGORY_SIDEBAR"
                  pageCategory="technical-manpower"
                  fallback={
                    <div className="rounded-2xl border border-amber-200/90 bg-amber-50/50 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                          Ad
                        </span>
                        <Link
                          to="/advertise"
                          className="text-[11px] font-semibold text-slate-600 underline hover:text-slate-800"
                        >
                          Advertise here
                        </Link>
                      </div>
                      <p className="mt-2 text-xs font-semibold text-slate-800">
                        Industrial Switchgear, Pumps, HVAC &amp; Site Safety Suppliers
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        Reach businesses hiring technical crews across India.
                      </p>
                    </div>
                  }
                />
              </div>
            </div>

            <div id="requirement-form" className="scroll-mt-24 lg:col-span-7">
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-md sm:p-8">
                <div className="flex flex-col justify-between gap-2 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                      Requirement Form
                    </span>
                    <h2 className="mt-0.5 text-xl font-extrabold text-slate-900">Share your requirement</h2>
                  </div>
                  <span className="rounded-full border border-teal-200/70 bg-teal-50 px-3 py-1 text-[11px] font-semibold text-teal-800">
                    No account required to start
                  </span>
                </div>

                <form
                  aria-label="Share your requirement"
                  onSubmit={onSubmit}
                  className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2"
                >
                  <div>
                    <label htmlFor="hm-name" className={labelClass}>
                      Your Name / Company *
                    </label>
                    <input
                      id="hm-name"
                      required
                      maxLength={120}
                      placeholder="e.g. Apex Engineering & Facilities"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="hm-mobile" className={labelClass}>
                      Mobile / WhatsApp (+91) *
                    </label>
                    <input
                      id="hm-mobile"
                      type="tel"
                      required
                      autoComplete="tel"
                      placeholder="+91 98XXXXXXXX"
                      value={mobile}
                      aria-invalid={Boolean(mobileError)}
                      aria-describedby={mobileError ? 'hm-mobile-error' : undefined}
                      onChange={(e) => setMobile(e.target.value)}
                      className={fieldClass}
                    />
                    {mobileError && (
                      <p id="hm-mobile-error" className="mt-1 text-xs font-medium text-red-700">
                        {mobileError}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="hm-trade" className={labelClass}>
                      Trade / Service *
                    </label>
                    <select
                      id="hm-trade"
                      required
                      value={trade}
                      onChange={(e) => setTrade(e.target.value)}
                      className={fieldClass}
                    >
                      {services.map((s) => (
                        <option key={s.slug} value={s.slug}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="hm-city" className={labelClass}>
                      City &amp; Site Location *
                    </label>
                    <input
                      id="hm-city"
                      required
                      maxLength={120}
                      value={site}
                      onChange={(e) => {
                        siteTouched.current = true;
                        setSite(e.target.value);
                      }}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="hm-shift" className={labelClass}>
                      Shift *
                    </label>
                    <select
                      id="hm-shift"
                      value={shift}
                      onChange={(e) => setShift(e.target.value)}
                      className={fieldClass}
                    >
                      {SHIFTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <fieldset>
                    <legend className={labelClass}>Duration &amp; Headcount *</legend>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="Duration"
                        value={duration}
                        onChange={(e) => setDuration(e.target.value)}
                        className={smallFieldClass}
                      >
                        {DURATIONS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label="Headcount"
                        type="number"
                        min={1}
                        max={500}
                        required
                        value={headcount}
                        onChange={(e) => setHeadcount(e.target.value)}
                        className={smallFieldClass}
                      />
                    </div>
                  </fieldset>
                  <div className="sm:col-span-2">
                    <label htmlFor="hm-details" className={labelClass}>
                      Requirement Details &amp; Start Date
                    </label>
                    <textarea
                      id="hm-details"
                      rows={3}
                      maxLength={2000}
                      placeholder="Describe required skills, start date, shift timings, or work scope so we can prepare an accurate quotation..."
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  <div className="flex flex-col justify-between gap-4 pt-2 sm:col-span-2 sm:flex-row sm:items-center">
                    <p className="text-xs text-slate-500">
                      Quotation includes all charges, including GST. Company account created upon acceptance.
                    </p>
                    <button
                      type="submit"
                      className="rounded-xl bg-amber-500 px-7 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                    >
                      Send Requirement
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="before-you-ask" className="py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-800">Hiring FAQs</span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Before you ask
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Clear answers on getting started and how quotations are structured.
            </p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            {FAQS.map((f) => (
              <div key={f.q} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                <div
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl text-sm font-extrabold ${f.numClass}`}
                >
                  {f.num}
                </div>
                <h3 className="mt-4 text-lg font-extrabold text-slate-900">{f.q}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{f.a}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-center text-xs font-extrabold leading-tight text-amber-900">
                ADS
              </div>
              <div>
                <span className="text-xs font-semibold text-teal-800">
                  Trade &amp; Industrial Partner Spotlight
                </span>
                <h3 className="mt-1 text-base font-bold text-slate-900">
                  Supply Equipment, Tools, or Site Materials to Businesses?
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Feature your brand on BijliWala360 hiring, industry, and location pages.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={toForm}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                Send Requirement
              </button>
              <Link
                to="/advertise"
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                Book Ad Slot
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
