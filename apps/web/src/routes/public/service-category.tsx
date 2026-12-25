import { ArrowRight, CheckCircle2, ChevronDown } from 'lucide-react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { Advertisement } from '@/components/ads/advertisement';
import { usePageMeta } from '@/components/cms/blocks';
import { EmptyState } from '@/components/layout/page-parts';
import { categoryImage, ServiceCategoryCard } from '@/components/marketing/service-category-card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { servicePageOf } from '@/content/service-page';
import { highlight, paragraphs } from '@/features/cms/page-text';
import { useCategoryDetail } from '@/features/providers/api';

/**
 * Public page of a service category (/services/:slug). Its words come from the category's page
 * text, edited in Admin › Catalogue; empty fields fall back to the name and description. A former
 * address (the category was renamed) redirects to the current one.
 */
export function CategoryPage() {
  const { slug = '' } = useParams();
  const { search } = useLocation();
  const detail = useCategoryDetail(slug);
  const category = detail.data?.category;
  const text = servicePageOf(category?.page);
  const headline = text.hero.headline || category?.name || '';
  const intro = text.hero.intro || category?.description || '';
  usePageMeta(
    category ? category.seo?.title || headline.replace(/\*\*/g, '') : undefined,
    category ? category.seo?.description || intro.slice(0, 160) || undefined : undefined,
  );

  if (detail.isLoading)
    return (
      <div className="container py-10" aria-busy="true" aria-label="Loading service">
        <Skeleton className="h-64" />
      </div>
    );
  if (!detail.data || !category)
    return (
      <div className="container py-10">
        <EmptyState
          title="Service not found"
          action={
            <Button asChild>
              <Link to="/services">All services</Link>
            </Button>
          }
        />
      </div>
    );
  if (category.slug !== slug) return <Navigate to={`/services/${category.slug}${search}`} replace />;

  const { children, skills, breadcrumbs } = detail.data;
  const image = categoryImage(category);
  // "Hire now" opens the Hire manpower page with this trade chosen.
  const hire = `/hire-manpower?${new URLSearchParams({ trade: category.slug }).toString()}`;
  const facts = [
    text.overview.scope && { label: 'Scope', value: text.overview.scope },
    text.overview.billing && { label: 'Billing', value: text.overview.billing },
  ].filter(Boolean) as Array<{ label: string; value: string }>;

  return (
    <>
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-amber-50/60 to-white">
        <div className="container py-10 sm:py-14">
          <nav className="mb-5 text-sm text-slate-500" aria-label="Breadcrumb">
            <Link to="/services" className="hover:text-slate-900">
              Services
            </Link>
            {breadcrumbs.map((b) => (
              <span key={b.id}>
                {' '}
                /{' '}
                <Link to={`/services/${b.slug}`} className="hover:text-slate-900">
                  {b.name}
                </Link>
              </span>
            ))}
          </nav>
          <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:items-center">
            <div>
              {text.hero.tag && (
                <span className="inline-flex rounded-full border border-amber-300/80 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
                  {text.hero.tag}
                </span>
              )}
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
                {highlight(headline)}
              </h1>
              {intro && <p className="mt-4 max-w-2xl text-lg text-slate-600">{intro}</p>}
              {facts.length > 0 && (
                <dl className="mt-6 flex flex-wrap gap-3">
                  {facts.map((f) => (
                    <div key={f.label} className="rounded-xl border border-slate-200 bg-white px-4 py-2">
                      <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {f.label}
                      </dt>
                      <dd className="text-sm font-semibold text-slate-800">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  to={hire}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                >
                  {text.hero.buttonLabel || 'Hire now'}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link
                  to="/services"
                  className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
                >
                  All services
                </Link>
              </div>
            </div>
            <div className="aspect-[4/3] overflow-hidden rounded-3xl bg-gradient-to-br from-amber-100 to-slate-100 shadow-sm ring-1 ring-slate-200/70">
              {image && (
                <img src={image} alt={category.imageAlt ?? ''} className="h-full w-full object-cover" />
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="container py-10 sm:py-14">
        <Advertisement
          placementId="AD_CATEGORY_TOP"
          pageCategory={category.slug}
          frame={(ad) => <div className="mb-10">{ad}</div>}
        />
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-12">
            {(text.overview.deliverables.length > 0 || skills.length > 0) && (
              <section aria-labelledby="deliver-heading">
                <h2 id="deliver-heading" className="text-2xl font-extrabold tracking-tight text-slate-900">
                  {text.overview.title || 'What we deliver'}
                </h2>
                {text.overview.deliverables.length > 0 && (
                  <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                    {text.overview.deliverables.map((d) => (
                      <li
                        key={d}
                        className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm font-medium text-slate-700"
                      >
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal-600" aria-hidden />
                        {d}
                      </li>
                    ))}
                  </ul>
                )}
                {skills.length > 0 && (
                  <div className="mt-6">
                    <h3 className="text-[11px] font-extrabold uppercase tracking-widest text-slate-500">
                      Trades and skills
                    </h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {skills.map((s) => (
                        <span
                          key={s.id}
                          className="rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-900 ring-1 ring-amber-200/70"
                        >
                          {s.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {text.details.sections.map((s, i) => (
              <section key={`${s.title}-${i}`} aria-label={s.title || undefined}>
                {s.title && (
                  <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">{s.title}</h2>
                )}
                <div className="mt-3 space-y-3 text-slate-600">
                  {paragraphs(s.text).map((p, j) => (
                    <p key={j}>{p}</p>
                  ))}
                </div>
              </section>
            ))}

            {children.length > 0 && (
              <section aria-labelledby="specialisations-heading">
                <h2
                  id="specialisations-heading"
                  className="mb-5 text-2xl font-extrabold tracking-tight text-slate-900"
                >
                  Specialisations
                </h2>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {children.map((c) => (
                    <ServiceCategoryCard key={c.id} category={c} />
                  ))}
                </div>
              </section>
            )}

            {text.faq.faqs.length > 0 && (
              <section aria-labelledby="faq-heading">
                <h2 id="faq-heading" className="text-2xl font-extrabold tracking-tight text-slate-900">
                  {text.faq.title || 'Questions and answers'}
                </h2>
                <div className="mt-5 space-y-3">
                  {text.faq.faqs.map((f, i) => (
                    <details
                      key={`${f.q}-${i}`}
                      className="group rounded-2xl border border-slate-200 bg-white p-4 open:border-amber-300"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-slate-900">
                        {f.q}
                        <ChevronDown
                          className="size-4 shrink-0 text-slate-400 transition group-open:rotate-180"
                          aria-hidden
                        />
                      </summary>
                      <div className="mt-3 space-y-2 text-sm text-slate-600">
                        {paragraphs(f.a).map((p, j) => (
                          <p key={j}>{p}</p>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
              </section>
            )}

            <section className="rounded-3xl bg-slate-900 p-8 text-white">
              <h2 className="text-2xl font-extrabold tracking-tight">Need {category.name} on site?</h2>
              <p className="mt-2 text-slate-300">
                Tell us the headcount, location and dates. Our team sends a quotation, usually within one
                working day.
              </p>
              <Link
                to={hire}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
              >
                Hire now <ArrowRight className="size-4" aria-hidden />
              </Link>
            </section>
          </div>
          {/* Hidden below lg: the slot never comes into view there, so it never loads. */}
          <div className="hidden lg:block">
            <Advertisement
              placementId="AD_CATEGORY_SIDEBAR"
              pageCategory={category.slug}
              className="lg:sticky lg:top-24"
            />
          </div>
        </div>
      </div>
    </>
  );
}
