import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Advertisement } from '@/components/ads/advertisement';
import { SiteLink } from '@/components/cms/site-link';
import { useActiveCity } from '@/components/marketing/city-picker';
import { INDUSTRY_ICONS, type IndustryGroup } from '@/content/industries';
import { INDUSTRIES_DEFAULT } from '@/content/site/pages/industries';
import { DesignedPageSkeleton, highlight, usePageText } from '@/features/cms/page-text';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

type Group = IndustryGroup;
type IndustriesText = typeof INDUSTRIES_DEFAULT;

const tabClass = (on: boolean) =>
  on
    ? 'rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition'
    : 'rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300';

/**
 * Industries page (approved BijliWala360 design), linked from the footer. "Request Quote" buttons
 * open the separate service enquiry page (/service-enquiry) with the industry noted.
 */
export default function IndustriesPage() {
  const t = usePageText('industries', INDUSTRIES_DEFAULT);
  if (!t) return <DesignedPageSkeleton />;
  return <IndustriesView t={t} />;
}

function IndustriesView({ t }: { t: IndustriesText }) {
  const INDUSTRIES = t.sectors.items;
  const GROUPS: { value: Group; label: string }[] = [
    { value: 'all', label: t.sectors.allFilter.replace('{count}', String(INDUSTRIES.length)) },
    { value: 'industrial', label: t.sectors.industrialFilter },
    { value: 'commercial', label: t.sectors.commercialFilter },
  ];
  const navigate = useNavigate();
  const { city, openPicker } = useActiveCity();

  const [group, setGroup] = useState<Group>('all');
  const [query, setQuery] = useState('');
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INDUSTRIES.filter(
      (i) =>
        (group === 'all' || i.group === group) &&
        (!q || [i.title, i.description, ...i.trades].some((x) => x.toLowerCase().includes(q))),
    );
  }, [group, query, INDUSTRIES]);

  /** Opens the separate enquiry page in its industry form, with the sector chosen. */
  function requestQuote(id?: string) {
    const q = new URLSearchParams({ for: 'industry' });
    if (id) q.set('industry', id);
    navigate(`/service-enquiry?${q.toString()}`);
  }

  return (
    <div className="bg-white text-slate-900">
      {/* Hero */}
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white py-12 lg:py-16">
        <div className={container}>
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-900">
                {t.hero.badge}
              </div>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
                {t.hero.title}
              </h1>
              <p className="mt-3 text-base leading-relaxed text-slate-600 sm:text-lg">
                {highlight(t.hero.lead, 'font-bold')}
              </p>
            </div>
            <div className="shrink-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:w-96">
              <label
                htmlFor="industry-search"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                {t.hero.searchLabel}
              </label>
              <input
                id="industry-search"
                type="search"
                placeholder={t.hero.searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {t.hero.hubLabel} <strong className="text-slate-800">{city}</strong>
                </span>
                <button
                  type="button"
                  onClick={openPicker}
                  className="font-semibold text-amber-800 hover:underline"
                >
                  {t.hero.changeLabel}
                </button>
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
                <SiteLink
                  href={t.sponsoredBar.link.href}
                  className="shrink-0 self-start rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                >
                  {t.sponsoredBar.link.label}
                </SiteLink>
              </div>
            }
          />
        </div>
      </section>

      {/* Industries grid */}
      <section id="industries-grid" className="py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                {t.sectors.eyebrow}
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {t.sectors.title}
              </h2>
            </div>
            <div role="group" aria-label="Filter industries" className="flex flex-wrap gap-2">
              {GROUPS.map((g) => (
                <button
                  key={g.value}
                  type="button"
                  aria-pressed={group === g.value}
                  onClick={() => setGroup(g.value)}
                  className={tabClass(group === g.value)}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {visible.length === 0 && (
              <div className="col-span-full rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
                {t.sectors.empty}
              </div>
            )}
            {visible.map((i) => (
              <article
                key={`${i.id}-${i.title}`}
                className="flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:border-amber-400/80 hover:shadow-md"
              >
                <div>
                  <div className="relative h-44 w-full overflow-hidden bg-slate-100">
                    {i.img && (
                      <img src={i.img} alt={i.imgAlt} loading="lazy" className="h-full w-full object-cover" />
                    )}
                    <span className="absolute left-3 top-3 inline-flex items-center rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-slate-800 shadow-sm">
                      {i.badge}
                    </span>
                  </div>
                  <div className="p-6">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                        <svg
                          aria-hidden="true"
                          className="h-5 w-5"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d={INDUSTRY_ICONS[i.icon] ?? INDUSTRY_ICONS.commercial}
                          />
                        </svg>
                      </span>
                      <h3 className="text-lg font-extrabold text-slate-900">{i.title}</h3>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-slate-600">{i.description}</p>
                    <ul className="mt-4 flex flex-wrap gap-1.5">
                      {i.trades.map((tr, k) => (
                        <li
                          key={k}
                          className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                        >
                          {tr}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 px-6 py-4">
                  <span className="text-[11px] font-medium text-slate-500">{t.sectors.cardFooter}</span>
                  <button
                    type="button"
                    onClick={() => requestQuote(i.id)}
                    aria-label={`Request a quote for ${i.title}`}
                    className="text-xs font-bold text-amber-800 hover:text-amber-900"
                  >
                    {t.sectors.cardButton}
                  </button>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-10 flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-center text-xs font-extrabold leading-tight text-amber-900">
                {t.multiSite.badge}
              </div>
              <div>
                <span className="text-xs font-semibold text-teal-800">{t.multiSite.eyebrow}</span>
                <h3 className="mt-1 text-base font-bold text-slate-900">{t.multiSite.title}</h3>
                <p className="mt-0.5 text-xs text-slate-600">{t.multiSite.text}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => requestQuote()}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                {t.multiSite.quoteButton}
              </button>
              <SiteLink
                href={t.multiSite.secondaryCta.href}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                {t.multiSite.secondaryCta.label}
              </SiteLink>
            </div>
          </div>
        </div>
      </section>

      {/* How deployment works */}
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
            {t.steps.items.map((s, idx) => (
              <li key={idx} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-sm font-extrabold text-amber-900">
                  {idx + 1}
                </span>
                <h3 className="mt-4 text-base font-bold text-slate-900">{s.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
