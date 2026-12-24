import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Advertisement } from '@/components/ads/advertisement';
import { SiteLink } from '@/components/cms/site-link';
import { useActiveCity } from '@/components/marketing/city-picker';
import { quoteHandoffUrl, toE164India } from '@/components/marketing/home/quote-desk';
import type { CategoryCardData } from '@/components/marketing/service-category-card';
import { FALLBACK_CATEGORIES } from '@/content/home';
import { HIRE_MANPOWER_DEFAULT } from '@/content/site/pages/hire-manpower';
import { DesignedPageSkeleton, usePageText } from '@/features/cms/page-text';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-client';

const INDIAN_MOBILE = /^\+91[6-9]\d{9}$/;

type ManpowerText = typeof HIRE_MANPOWER_DEFAULT;

const numClass: Record<string, string> = {
  amber: 'bg-amber-100 text-amber-900',
  teal: 'bg-teal-100 text-teal-900',
  slate: 'bg-slate-100 text-slate-800',
};

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none';
const smallFieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-amber-500 focus:outline-none';
const labelClass = 'mb-1 block text-xs font-semibold text-slate-700';

/** The trade the link asked for (e.g. ?trade=electrical), else the catalogue's technical manpower, else the first. */
function defaultTrade(services: CategoryCardData[], wanted: string | null): string {
  return (
    (
      services.find((s) => s.slug === wanted) ??
      services.find((s) => /technical/i.test(s.slug)) ??
      services[0]
    )?.slug ?? ''
  );
}

/**
 * "Hire manpower" page (approved BijliWala360 design). The Electrical services "Hire" buttons open it
 * with `?trade=electrical&role=<role>`. The requirement form hands off to /request-a-quote, which
 * creates the enquiry.
 */
export default function HireManpowerPage() {
  const t = usePageText('hire-manpower', HIRE_MANPOWER_DEFAULT);
  if (!t) return <DesignedPageSkeleton />;
  return <HireManpowerView t={t} />;
}

function HireManpowerView({ t }: { t: ManpowerText }) {
  const f = t.form;
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const wantedTrade = search.get('trade');
  const role = search.get('role')?.trim().slice(0, 120);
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
  const [shift, setShift] = useState(f.shifts[0] ?? '');
  const [duration, setDuration] = useState(f.defaultDuration || (f.durations[0] ?? ''));
  const [headcount, setHeadcount] = useState('4');
  const [details, setDetails] = useState(role ? `Role: ${role}\n` : '');
  const [mobileError, setMobileError] = useState('');
  const siteTouched = useRef(false);

  useEffect(() => {
    if (!siteTouched.current) setSite(city);
  }, [city]);
  useEffect(() => {
    if (services.length && !services.some((s) => s.slug === trade))
      setTrade(defaultTrade(services, wantedTrade));
  }, [services, trade, wantedTrade]);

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
                {t.hero.badge}
              </div>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
                {t.hero.title}
              </h1>
              <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">{t.hero.lead}</p>

              <ul className="mt-7 space-y-3.5">
                {t.hero.highlights.map((h, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${numClass[h.tone] ?? numClass.slate}`}
                    >
                      {i + 1}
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
                  pageCategory="hire-manpower"
                  fallback={
                    <div className="rounded-2xl border border-amber-200/90 bg-amber-50/50 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                          {t.sidebarAd.label}
                        </span>
                        <SiteLink
                          href={t.sidebarAd.link.href}
                          className="text-[11px] font-semibold text-slate-600 underline hover:text-slate-800"
                        >
                          {t.sidebarAd.link.label}
                        </SiteLink>
                      </div>
                      <p className="mt-2 text-xs font-semibold text-slate-800">{t.sidebarAd.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-600">{t.sidebarAd.text}</p>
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
                      {f.eyebrow}
                    </span>
                    <h2 className="mt-0.5 text-xl font-extrabold text-slate-900">{f.title}</h2>
                  </div>
                  <span className="rounded-full border border-teal-200/70 bg-teal-50 px-3 py-1 text-[11px] font-semibold text-teal-800">
                    {f.badge}
                  </span>
                </div>

                <form
                  aria-label="Share your requirement"
                  onSubmit={onSubmit}
                  className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2"
                >
                  <div>
                    <label htmlFor="hm-name" className={labelClass}>
                      {f.nameLabel}
                    </label>
                    <input
                      id="hm-name"
                      required
                      maxLength={120}
                      placeholder={f.namePlaceholder}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="hm-mobile" className={labelClass}>
                      {f.mobileLabel}
                    </label>
                    <input
                      id="hm-mobile"
                      type="tel"
                      required
                      autoComplete="tel"
                      placeholder={f.mobilePlaceholder}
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
                      {f.tradeLabel}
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
                      {f.cityLabel}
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
                      {f.shiftLabel}
                    </label>
                    <select
                      id="hm-shift"
                      value={shift}
                      onChange={(e) => setShift(e.target.value)}
                      className={fieldClass}
                    >
                      {f.shifts.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <fieldset>
                    <legend className={labelClass}>{f.durationLabel}</legend>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="Duration"
                        value={duration}
                        onChange={(e) => setDuration(e.target.value)}
                        className={smallFieldClass}
                      >
                        {f.durations.map((d) => (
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
                      {f.detailsLabel}
                    </label>
                    <textarea
                      id="hm-details"
                      rows={3}
                      maxLength={2000}
                      placeholder={f.detailsPlaceholder}
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  <div className="flex flex-col justify-between gap-4 pt-2 sm:col-span-2 sm:flex-row sm:items-center">
                    <p className="text-xs text-slate-500">{f.note}</p>
                    <button
                      type="submit"
                      className="rounded-xl bg-amber-500 px-7 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                    >
                      {f.button}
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
            <span className="text-xs font-bold uppercase tracking-wider text-amber-800">{t.faq.eyebrow}</span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {t.faq.title}
            </h2>
            <p className="mt-2 text-sm text-slate-600">{t.faq.intro}</p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            {t.faq.faqs.map((q, i) => (
              <div key={i} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                <div
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl text-sm font-extrabold ${numClass[q.tone] ?? numClass.slate}`}
                >
                  {String(i + 1).padStart(2, '0')}
                </div>
                <h3 className="mt-4 text-lg font-extrabold text-slate-900">{q.q}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{q.a}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-center text-xs font-extrabold leading-tight text-amber-900">
                {t.partnerBanner.badge}
              </div>
              <div>
                <span className="text-xs font-semibold text-teal-800">{t.partnerBanner.eyebrow}</span>
                <h3 className="mt-1 text-base font-bold text-slate-900">{t.partnerBanner.title}</h3>
                <p className="mt-0.5 text-xs text-slate-600">{t.partnerBanner.text}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={toForm}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                {t.partnerBanner.formButton}
              </button>
              <SiteLink
                href={t.partnerBanner.secondaryCta.href}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                {t.partnerBanner.secondaryCta.label}
              </SiteLink>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
