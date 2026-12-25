import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Advertisement } from '@/components/ads/advertisement';
import { servicePageOf } from '@/content/service-page';
import { SiteLink } from '@/components/cms/site-link';
import { useActiveCity } from '@/components/marketing/city-picker';
import { categoryImage, type CategoryCardData } from '@/components/marketing/service-category-card';
import { FALLBACK_CATEGORIES } from '@/content/home';
import { SERVICES_DEFAULT } from '@/content/site/pages/services';
import { DesignedPageSkeleton, highlight, usePageText } from '@/features/cms/page-text';
import { Table } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-client';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

type ServicesText = typeof SERVICES_DEFAULT;

const tagClass: Record<string, string> = {
  amber: 'bg-amber-100 text-amber-900',
  teal: 'bg-teal-100 text-teal-900',
  slate: 'bg-slate-100 text-slate-800',
};

/**
 * A category's card text. Text entered for the service in Admin › Catalogue wins field by field;
 * then the Services page's own entry for it; then the shared entry with the category's description.
 */
function detailFor(t: ServicesText, c: CategoryCardData) {
  const own = t.categoryDetails.find((d) => d.slug === c.slug);
  const d = own ?? { ...t.otherCategories, summary: '' };
  const page = servicePageOf(c.page);
  return {
    ...d,
    tag: page.hero.tag || d.tag,
    summary: page.hero.intro || d.summary || c.description || '',
    deliverables: page.overview.deliverables.length ? page.overview.deliverables : d.deliverables,
    scope: page.overview.scope || d.scope || c.description || '—',
    billing: page.overview.billing || d.billing,
  };
}

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}

function AnchorLink({ href, className, children }: { href: string; className: string; children: string }) {
  if (!href.startsWith('#')) {
    return (
      <SiteLink href={href} className={className}>
        {children}
      </SiteLink>
    );
  }
  return (
    <a
      href={href}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        scrollToId(href.slice(1));
      }}
    >
      {children}
    </a>
  );
}

/** All services (approved BijliWala360 design), built from the live catalogue. */
export default function ServicesPage() {
  const t = usePageText('services', SERVICES_DEFAULT);
  if (!t) return <DesignedPageSkeleton />;
  return <ServicesView t={t} />;
}

function ServicesView({ t }: { t: ServicesText }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { city, openPicker } = useActiveCity();
  const categories = useQuery({
    queryKey: queryKeys.categories.tree(),
    queryFn: () => api.get<CategoryCardData[]>('/public/categories', { level: 1 }),
  });
  const services: CategoryCardData[] = useMemo(
    () => (categories.data?.length ? categories.data : categories.isLoading ? [] : FALLBACK_CATEGORIES),
    [categories.data, categories.isLoading],
  );

  const [active, setActive] = useState('all');
  const [query, setQuery] = useState(params.get('q') ?? '');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter((s) => {
      if (active !== 'all' && s.slug !== active) return false;
      if (!q) return true;
      const d = detailFor(t, s);
      return [s.name, d.summary, ...d.deliverables].some((t) => t.toLowerCase().includes(q));
    });
  }, [services, active, query, t]);

  function enquire(slug: string) {
    navigate(`/service-enquiry?trade=${encodeURIComponent(slug)}`);
  }

  const tabClass = (on: boolean) =>
    on
      ? 'rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition'
      : 'rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300';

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
                htmlFor="services-search"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                {t.hero.searchLabel}
              </label>
              <input
                id="services-search"
                type="search"
                placeholder={t.hero.searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {t.hero.locationLabel} <strong className="text-slate-800">{city}</strong>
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

      {/* Catalogue */}
      <section id="catalogue" className="py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                {t.catalogue.eyebrow}
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {t.catalogue.title}
              </h2>
            </div>
            <div role="group" aria-label="Filter by service" className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={active === 'all'}
                onClick={() => setActive('all')}
                className={tabClass(active === 'all')}
              >
                {t.catalogue.allFilter}
              </button>
              {services.map((s) => (
                <button
                  key={s.slug}
                  type="button"
                  aria-pressed={active === s.slug}
                  onClick={() => setActive(s.slug)}
                  className={tabClass(active === s.slug)}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            {categories.isLoading && (
              <p className="col-span-full text-sm text-slate-500" role="status">
                {t.catalogue.loading}
              </p>
            )}
            {!categories.isLoading && visible.length === 0 && (
              <div className="col-span-full rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
                {t.catalogue.empty}
              </div>
            )}
            {visible.map((s) => {
              const d = detailFor(t, s);
              const img = categoryImage(s);
              return (
                <article
                  key={s.slug}
                  className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-amber-400/80 hover:shadow-md sm:p-6"
                >
                  <div>
                    <div className="flex flex-col gap-5 sm:flex-row">
                      <div className="h-44 w-full shrink-0 overflow-hidden rounded-2xl bg-slate-100 sm:h-36 sm:w-44">
                        {img && (
                          <img
                            src={img}
                            alt={s.imageAlt ?? ''}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <div className="flex-1">
                        <span className="inline-flex items-center rounded-full border border-amber-200/80 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          {d.tag}
                        </span>
                        <h3 className="mt-2 text-lg font-extrabold text-slate-900">
                          <Link to={`/services/${s.slug}`} className="hover:text-amber-800 hover:underline">
                            {s.name}
                          </Link>
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{d.summary}</p>
                      </div>
                    </div>
                    <ul className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-2">
                      {d.deliverables.map((item, i) => (
                        <li key={i} className="flex items-center gap-2 text-xs font-medium text-slate-700">
                          <span aria-hidden="true" className="font-bold text-teal-800">
                            ✓
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <span className="text-[11px] font-semibold text-slate-500">{t.catalogue.cardFooter}</span>
                    <button
                      type="button"
                      onClick={() => enquire(s.slug)}
                      aria-label={`Request a quote for ${s.name}`}
                      className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                    >
                      {t.catalogue.cardButton}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mt-10 flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-center text-xs font-extrabold leading-tight text-amber-900">
                {t.amcBanner.badge}
              </div>
              <div>
                <span className="text-xs font-semibold text-teal-800">{t.amcBanner.eyebrow}</span>
                <h3 className="mt-1 text-base font-bold text-slate-900">{t.amcBanner.title}</h3>
                <p className="mt-0.5 text-xs text-slate-600">{t.amcBanner.text}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <AnchorLink
                href={t.amcBanner.primaryCta.href}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                {t.amcBanner.primaryCta.label}
              </AnchorLink>
              <AnchorLink
                href={t.amcBanner.secondaryCta.href}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                {t.amcBanner.secondaryCta.label}
              </AnchorLink>
            </div>
          </div>
        </div>
      </section>

      {/* Deployment models */}
      <section id="deployment-models" className="border-y border-slate-200 bg-slate-50 py-16 lg:py-20">
        <div className={container}>
          <div className="max-w-3xl">
            <span className="text-xs font-bold uppercase tracking-wider text-teal-800">
              {t.deployment.eyebrow}
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {t.deployment.title}
            </h2>
            <p className="mt-2 text-sm text-slate-600">{t.deployment.intro}</p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {t.deployment.models.map((m, i) => (
              <div
                key={i}
                className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div>
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${tagClass[m.tagTone] ?? tagClass.slate}`}
                  >
                    {m.tag}
                  </span>
                  <h3 className="mt-4 text-lg font-extrabold text-slate-900">{m.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{m.text}</p>
                  <ul className="mt-4 space-y-2 text-xs text-slate-700">
                    {m.bullets.map((b, j) => (
                      <li key={j}>
                        <span aria-hidden="true">✓ </span>
                        {b}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                  <AnchorLink
                    href={m.primary.href}
                    className="text-xs font-bold text-amber-800 hover:underline"
                  >
                    {m.primary.label}
                  </AnchorLink>
                  <AnchorLink
                    href={m.secondary.href}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    {m.secondary.label}
                  </AnchorLink>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Comparison matrix */}
      <section id="comparison" className="scroll-mt-24 py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                {t.comparison.eyebrow}
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {t.comparison.title}
              </h2>
            </div>
            <p className="text-xs text-slate-500">{t.comparison.note}</p>
          </div>
          <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <Table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 font-bold text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-3.5">
                    {t.comparison.serviceColumn}
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    {t.comparison.scopeColumn}
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    {t.comparison.billingColumn}
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    {t.comparison.fulfilmentColumn}
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-right">
                    {t.comparison.actionColumn}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-600">
                {services.map((s) => {
                  const d = detailFor(t, s);
                  return (
                    <tr key={s.slug} className="hover:bg-slate-50/70">
                      <th scope="row" className="px-4 py-3.5 font-bold text-slate-900">
                        {s.name}
                      </th>
                      <td className="px-4 py-3.5">{d.scope}</td>
                      <td className="px-4 py-3.5">{d.billing}</td>
                      <td className="px-4 py-3.5">{t.comparison.fulfilment}</td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => enquire(s.slug)}
                          aria-label={`Enquire about ${s.name}`}
                          className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                        >
                          {t.comparison.button}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        </div>
      </section>

      {/* Advertise */}
      <section id="advertise" className="border-t border-slate-200 bg-slate-50 py-14">
        <div className={container}>
          <div className="flex flex-col justify-between gap-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                {t.advertise.badge}
              </span>
              <h2 className="mt-3 text-xl font-extrabold text-slate-900 sm:text-2xl">{t.advertise.title}</h2>
              <p className="mt-1.5 text-xs text-slate-600 sm:text-sm">{t.advertise.text}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <AnchorLink
                href={t.advertise.primaryCta.href}
                className="rounded-xl bg-amber-500 px-5 py-3 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
              >
                {t.advertise.primaryCta.label}
              </AnchorLink>
              <AnchorLink
                href={t.advertise.secondaryCta.href}
                className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
              >
                {t.advertise.secondaryCta.label}
              </AnchorLink>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
