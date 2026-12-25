import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Advertisement } from '@/components/ads/advertisement';
import { SiteLink } from '@/components/cms/site-link';
import type { CategoryCardData } from '@/components/marketing/service-category-card';
import type { TECHNICAL_MANPOWER_DEFAULT } from '@/content/site/pages/technical-manpower';
import { highlight } from '@/features/cms/page-text';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-client';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

/** Text of a manpower service page (Technical manpower, Industrial manpower); see their starting text. */
export type ManpowerPageText = typeof TECHNICAL_MANPOWER_DEFAULT;

const toneClass: Record<string, string> = {
  dark: 'text-slate-900',
  teal: 'text-teal-800',
  amber: 'text-amber-800',
};

const filterClass = (on: boolean) =>
  on
    ? 'rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition'
    : 'rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300';

const primaryButton =
  'inline-flex items-center justify-center rounded-xl bg-amber-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400';

/** The Hire manpower page, with the page's catalogue trade and the role chosen. */
function hireUrl(tradeSlug: string | undefined, role?: string): string {
  const params = new URLSearchParams();
  if (tradeSlug) params.set('trade', tradeSlug);
  if (role) params.set('role', role);
  const qs = params.toString();
  return qs ? `/hire-manpower?${qs}` : '/hire-manpower';
}

/**
 * A manpower service page (approved BijliWala360 design): hero, roles with filters and search, ad
 * slots, how it works, questions and a closing call to action. Every "Hire now" opens the Hire manpower
 * page (/hire-manpower) with the page's trade (the first catalogue category matching `trade`) and role.
 */
export function ManpowerServiceView({
  t,
  trade,
  adCategory,
}: {
  t: ManpowerPageText;
  trade: RegExp;
  /** Category the page's "Service category" ad slots are targeted at. */
  adCategory: string;
}) {
  const ROLES = t.roles.items;
  const categories = useQuery({
    queryKey: queryKeys.categories.tree(),
    queryFn: () => api.get<CategoryCardData[]>('/public/categories', { level: 1 }),
  });
  const tradeSlug = categories.data?.find((c) => trade.test(c.slug))?.slug;

  const FILTERS = [
    { value: 'all', label: t.roles.allFilter.replace('{count}', String(ROLES.length)) },
    ...t.roles.groupFilters.map((f) => ({ value: f.group, label: f.label })),
  ];
  const [group, setGroup] = useState('all');
  const [query, setQuery] = useState('');
  const roles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ROLES.filter(
      (r) =>
        (group === 'all' || r.group === group) &&
        (!q || `${r.role} ${r.badge} ${r.detail}`.toLowerCase().includes(q)),
    );
  }, [group, query, ROLES]);

  return (
    <div className="bg-white text-slate-900">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white pb-14 pt-10 lg:pb-16 lg:pt-14">
        <div className={container}>
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <nav
                aria-label="Breadcrumb"
                className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800"
              >
                <Link to="/services" className="hover:underline">
                  {t.hero.breadcrumbParent}
                </Link>
                <span aria-hidden="true" className="text-slate-500">
                  /
                </span>
                <span aria-current="page" className="text-slate-700">
                  {t.hero.breadcrumbCurrent}
                </span>
              </nav>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
                {t.hero.title}
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
                {highlight(t.hero.lead, 'font-bold')}
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <Link to={hireUrl(tradeSlug)} className={`${primaryButton} gap-2`}>
                  <span>{t.hero.hireButton}</span>
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
                </Link>
                <SiteLink
                  href={t.hero.secondaryCta.href}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  {t.hero.secondaryCta.label}
                </SiteLink>
              </div>
              <ul className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {t.hero.highlights.map((h, i) => (
                  <li key={i} className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
                    <div className={`text-xs font-bold ${toneClass[h.tone] ?? toneClass.dark}`}>
                      {h.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{h.text}</div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-5">
              <div className="relative overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950 p-6 text-white shadow-sm sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold">
                    {t.hero.cardTitle.replace('{count}', String(ROLES.length))}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                    {t.hero.cardBadge}
                  </span>
                </div>
                <ul className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {ROLES.map((r, i) => (
                    <li
                      key={i}
                      className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-semibold text-slate-100"
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-400/20 text-[10px] font-extrabold text-amber-300">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      {r.role}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Sponsored banner (Admin → Advertisement Management, "Service category — top") */}
      <section aria-label="Sponsored placement" className="border-b border-slate-200 bg-white py-4">
        <div className={container}>
          <Advertisement
            placementId="AD_CATEGORY_TOP"
            pageCategory={adCategory}
            fallback={
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200/90 bg-amber-50/50 sm:items-center sm:gap-4 px-5 py-3.5 sm:flex-row">
                <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3.5">
                  <span className="shrink-0 rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    {t.sponsoredBar.label}
                  </span>
                  <p className="text-xs font-medium text-slate-800 sm:text-sm">
                    {highlight(t.sponsoredBar.text, 'font-bold')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    to={hireUrl(tradeSlug)}
                    className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                  >
                    {t.hero.hireButton} →
                  </Link>
                  <SiteLink
                    href={t.sponsoredBar.link.href}
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                  >
                    {t.sponsoredBar.link.label}
                  </SiteLink>
                </div>
              </div>
            }
          />
        </div>
      </section>

      {/* Roles */}
      <section id="roles-we-supply" className="py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                {t.roles.eyebrow}
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {t.roles.title}
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-600">{t.roles.intro}</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div role="group" aria-label="Filter roles" className="flex flex-wrap gap-2">
                {FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={group === f.value}
                    onClick={() => setGroup(f.value)}
                    className={filterClass(group === f.value)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <label className="relative block">
                <span className="sr-only">{t.roles.searchLabel}</span>
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.roles.searchPlaceholder}
                  className="w-full rounded-full border border-slate-200 bg-white py-2 pl-9 pr-4 text-xs text-slate-900 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none sm:w-52"
                />
              </label>
            </div>
          </div>

          {roles.length === 0 ? (
            <p className="mt-8 rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">
              {t.roles.noMatch}
            </p>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {roles.map((r) => (
                <article
                  key={r.role}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-amber-400/80 hover:shadow-md"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                        {r.badge}
                      </span>
                      <span className="flex flex-wrap gap-1">
                        {r.engagements.map((e) => (
                          <span
                            key={e}
                            className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                          >
                            {e}
                          </span>
                        ))}
                      </span>
                    </div>
                    <h3 className="mt-4 text-lg font-extrabold text-slate-900">{r.role}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{r.detail}</p>
                  </div>
                  <div className="mt-5 border-t border-slate-100 pt-4">
                    <Link
                      to={hireUrl(tradeSlug, r.role)}
                      aria-label={`Hire ${r.role}`}
                      className="text-xs font-bold text-amber-800 hover:text-amber-900"
                    >
                      {t.roles.hireLabel}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Admin → Advertisement Management, "Service category — sidebar" */}
          <div className="mt-10">
            <Advertisement
              placementId="AD_CATEGORY_SIDEBAR"
              pageCategory={adCategory}
              fallback={
                <div className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:flex-row lg:items-center">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-center text-[10px] font-extrabold leading-tight text-amber-900">
                      {t.staffingBanner.badge}
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-teal-800">{t.staffingBanner.eyebrow}</span>
                      <h3 className="mt-1 text-base font-bold text-slate-900">{t.staffingBanner.title}</h3>
                      <p className="mt-0.5 text-xs text-slate-600">{t.staffingBanner.text}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Link
                      to={hireUrl(tradeSlug)}
                      className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
                    >
                      {t.staffingBanner.hireButton}
                    </Link>
                    <SiteLink
                      href={t.staffingBanner.secondaryCta.href}
                      className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                    >
                      {t.staffingBanner.secondaryCta.label}
                    </SiteLink>
                  </div>
                </div>
              }
            />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-y border-slate-200 bg-slate-50 py-16 lg:py-20">
        <div className={container}>
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-teal-800">
              {t.steps.eyebrow}
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {t.steps.title}
            </h2>
            <p className="mt-2 text-sm text-slate-600">{t.steps.intro}</p>
          </div>
          <ol className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {t.steps.items.map((s, i) => (
              <li key={i} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-sm font-extrabold text-amber-900">
                  {i + 1}
                </span>
                <h3 className="mt-4 text-base font-bold text-slate-900">{s.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Questions */}
      <section id="questions" className="py-16 lg:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-800">{t.faq.eyebrow}</span>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {t.faq.title}
          </h2>
          <div className="mt-8 space-y-4">
            {t.faq.faqs.map((f, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-base font-bold text-slate-900">{f.q}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.a}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 rounded-3xl bg-slate-900 p-8 text-center text-white sm:p-10">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-400">{t.cta.eyebrow}</span>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">{t.cta.title}</h2>
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">{t.cta.text}</p>
            <Link to={hireUrl(tradeSlug)} className={`${primaryButton} mt-6`}>
              {t.cta.button}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
