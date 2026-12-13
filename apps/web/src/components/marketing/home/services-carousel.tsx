import { Wrench } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { categoryImage, type CategoryCardData } from '@/components/marketing/service-category-card';
import { DEFAULT_SERVICE_EXTRA, SERVICE_CARD_EXTRAS } from '@/content/home';
import { InFeedSponsoredCard } from './sponsored';

const VISIBLE = 4;
const SLIDE_INTERVAL_MS = 5000;

const navButton =
  'rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-extrabold text-slate-800 transition hover:border-amber-400 hover:bg-amber-50/50 disabled:opacity-40';

/**
 * "Explore Technical Trades & Field Services": a looping 4-up carousel of the live service
 * categories, or the whole (optionally searched) catalogue once "View All Services" is pressed.
 */
export function ServicesCarousel({
  categories,
  loading,
  search,
}: {
  categories: CategoryCardData[];
  loading: boolean;
  /** Header search term; shows the full catalogue filtered by it. */
  search: string;
}) {
  const [offset, setOffset] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const term = search.trim().toLowerCase();
  const expanded = showAll || term.length > 0;
  const canSlide = !expanded && categories.length > VISIBLE;

  useEffect(() => {
    if (!canSlide || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setOffset((o) => (o + 1) % categories.length), SLIDE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [canSlide, categories.length, offset]);

  const shown = expanded
    ? categories.filter((c) => !term || c.name.toLowerCase().includes(term))
    : Array.from(
        { length: Math.min(VISIBLE, categories.length) },
        (_, i) => categories[(offset + i) % categories.length]!,
      );

  const move = (step: number) => setOffset((o) => (o + step + categories.length) % categories.length);

  return (
    <section id="services" className="scroll-mt-20 py-16 lg:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
              Starter &amp; Enterprise Catalogue
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Explore Technical Trades &amp; Field Services
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Book verified individual specialists and crews by shift, day, or monthly contract across core
              facility trades.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              aria-label="Previous services"
              disabled={!canSlide}
              onClick={() => move(-1)}
              className={navButton}
            >
              ← Prev
            </button>
            <button
              type="button"
              aria-label="Next services"
              disabled={!canSlide}
              onClick={() => move(1)}
              className={navButton}
            >
              Next →
            </button>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setShowAll((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
            >
              <span>{expanded ? 'Show Fewer' : 'View All Services'}</span>
              <span aria-hidden>{expanded ? '↑' : '→'}</span>
            </button>
          </div>
        </div>

        {term && (
          <p className="mt-6 text-sm text-slate-600">
            Showing services matching <strong className="text-slate-900">“{search.trim()}”</strong>
          </p>
        )}

        {loading ? (
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: VISIBLE }, (_, i) => (
              <div key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-slate-100" />
            ))}
          </div>
        ) : shown.length > 0 ? (
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4" aria-live="polite">
            {shown.map((c) => (
              <ServiceCard key={c.slug} category={c} />
            ))}
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600">
            {term
              ? 'No matching services. Try a different search term.'
              : 'Our service catalogue is being set up. Request a quote and our team will help you directly.'}
          </div>
        )}

        <InFeedSponsoredCard />
      </div>
    </section>
  );
}

function ServiceCard({ category }: { category: CategoryCardData }) {
  const extra = SERVICE_CARD_EXTRAS[category.slug] ?? DEFAULT_SERVICE_EXTRA;
  const image = categoryImage(category);
  return (
    <article className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-amber-400 hover:shadow-md">
      <div>
        <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
          {image ? (
            <img src={image} alt={category.name} loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-50 to-slate-100">
              <Wrench className="size-10 text-slate-400" aria-hidden />
            </div>
          )}
          <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-bold text-slate-900 shadow-sm">
            {extra.badge}
          </span>
        </div>
        <div className="p-5">
          <h3 className="text-base font-extrabold text-slate-900">
            <Link to={`/services/${category.slug}`} className="hover:text-amber-700">
              {category.name}
            </Link>
          </h3>
          {category.description && (
            <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-600">
              {category.description}
            </p>
          )}
        </div>
      </div>
      <div className="px-5 pb-5">
        <Link
          to={`/services/${category.slug}`}
          aria-label={`View more about ${category.name}`}
          className="block w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-center text-xs font-bold text-slate-900 transition hover:border-amber-400 hover:bg-amber-50"
        >
          View more →
        </Link>
      </div>
    </article>
  );
}
