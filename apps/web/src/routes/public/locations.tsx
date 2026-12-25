import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Advertisement } from '@/components/ads/advertisement';
import { SiteLink } from '@/components/cms/site-link';
import { useActiveCity } from '@/components/marketing/city-picker';
import { LOCATIONS_DEFAULT } from '@/content/site/pages/locations';
import { DesignedPageSkeleton, highlight, usePageText } from '@/features/cms/page-text';

type LocationsText = typeof LOCATIONS_DEFAULT;

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

const quoteHref = (city?: string) =>
  city ? `/request-a-quote?${new URLSearchParams({ city }).toString()}` : '/request-a-quote';

/**
 * Locations page (approved BijliWala360 design), linked from the footer. Each city card sets the
 * visitor's active hub, opens the city's CMS page (/locations/{slug}) or starts a quote for that city.
 */
export default function LocationsPage() {
  const t = usePageText('locations', LOCATIONS_DEFAULT);
  if (!t) return <DesignedPageSkeleton />;
  return <LocationsView t={t} />;
}

function LocationsView({ t }: { t: LocationsText }) {
  const LOCATION_HUBS = t.cities.items;
  const { city, setCity, openPicker } = useActiveCity();

  const [query, setQuery] = useState('');
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LOCATION_HUBS.filter(
      (c) => !q || [c.name, c.state, c.corridors, c.summary].some((x) => x.toLowerCase().includes(q)),
    );
  }, [query, LOCATION_HUBS]);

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
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
                {t.hero.title}
              </h1>
              <p className="mt-3 text-base leading-relaxed text-slate-600 sm:text-lg">{t.hero.lead}</p>
            </div>
            <div className="shrink-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:w-96">
              <label
                htmlFor="city-search"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                {t.hero.searchLabel}
              </label>
              <input
                id="city-search"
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
                <div className="flex shrink-0 items-center gap-3">
                  <Link
                    to={quoteHref()}
                    className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                  >
                    {t.sponsoredBar.quoteLabel}
                  </Link>
                  <SiteLink
                    href={t.sponsoredBar.link.href}
                    className="text-[11px] font-semibold text-slate-600 underline hover:text-slate-800"
                  >
                    {t.sponsoredBar.link.label}
                  </SiteLink>
                </div>
              </div>
            }
          />
        </div>
      </section>

      {/* Cities grid */}
      <section id="cities-section" className="py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                {t.cities.eyebrow}
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {t.cities.title}
              </h2>
            </div>
            <p className="text-xs text-slate-500">{t.cities.intro}</p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {visible.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600 sm:col-span-2 lg:col-span-3">
                {t.cities.empty}
              </div>
            ) : (
              visible.map((c) => (
                <article
                  key={`${c.slug}-${c.name}`}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-amber-400/80 hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">
                        {c.state}
                      </span>
                      {city === c.hub ? (
                        <span className="text-[11px] font-semibold text-teal-800">
                          {t.cities.activeLabel}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCity(c.hub)}
                          aria-label={`Set ${c.name} as active hub`}
                          className="text-[11px] font-semibold text-teal-800 hover:underline"
                        >
                          {t.cities.setActiveLabel}
                        </button>
                      )}
                    </div>
                    <h3 className="mt-4 text-xl font-extrabold text-slate-900">{c.name}</h3>
                    <p className="mt-1 text-xs font-medium text-slate-500">{c.corridors}</p>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{c.summary}</p>
                  </div>
                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
                    <Link
                      to={`/locations/${c.slug}`}
                      className="text-xs font-bold text-slate-900 transition hover:text-amber-800"
                    >
                      {t.cities.viewLabel.replace('{city}', c.name)}
                    </Link>
                    <Link
                      to={quoteHref(c.name)}
                      aria-label={`Request a quote in ${c.name}`}
                      className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                    >
                      {t.cities.quoteLabel}
                    </Link>
                  </div>
                </article>
              ))
            )}
          </div>

          {/* In-section sponsored spotlight */}
          <div className="mt-10 flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-center text-xs font-extrabold text-amber-900">
                {t.adSpotlight.badge}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                    {t.adSpotlight.label}
                  </span>
                  <span className="text-xs font-semibold text-teal-800">{t.adSpotlight.eyebrow}</span>
                </div>
                <h3 className="mt-1 text-base font-bold text-slate-900">{t.adSpotlight.title}</h3>
                <p className="mt-0.5 text-xs text-slate-600">{t.adSpotlight.text}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <Link
                to={quoteHref()}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                {t.adSpotlight.quoteLabel}
              </Link>
              <SiteLink
                href={t.adSpotlight.secondaryCta.href}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                {t.adSpotlight.secondaryCta.label}
              </SiteLink>
            </div>
          </div>
        </div>
      </section>

      {/* Request a quote CTA */}
      <section id="quote-cta-section" className="border-t border-slate-200 bg-slate-50 py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-8 rounded-3xl bg-slate-950 px-6 py-10 text-white shadow-xl sm:px-12 sm:py-14 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <span className="inline-flex items-center rounded-full bg-amber-500/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                {t.quoteCta.badge}
              </span>
              <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-4xl">{t.quoteCta.title}</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">{t.quoteCta.text}</p>
            </div>
            <Link
              to={quoteHref()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-amber-500 px-7 py-4 text-sm font-extrabold text-slate-950 shadow-md transition hover:bg-amber-400"
            >
              <span>{t.quoteCta.button}</span>
              <svg
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
