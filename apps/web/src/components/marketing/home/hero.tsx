import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { HEADCOUNT_OPTIONS } from '@/content/home';
import { highlight } from '@/features/cms/page-text';
import { cn } from '@/lib/utils';
import { useHomeText, type HomeText } from './home-text';
import { useHomeQuote, type TradeOption } from './quote-state';

const SLIDE_INTERVAL_MS = 5500;

const heroField =
  'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none';
const heroLabel = 'mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500';

/** Site manpower is hired by builders and contractors through their portal. */
const SITE_MANPOWER_SIGN_IN = '/login/builder-contractor';

export function HomeHero({ trades }: { trades: TradeOption[] }) {
  const { draft, update, goToQuote } = useHomeQuote();
  const h = useHomeText().hero;
  const navigate = useNavigate();
  const [mode, setMode] = useState<'b2b' | 'visit'>('b2b');
  const [trade, setTrade] = useState(draft.trade);
  const [city, setCity] = useState(draft.city);
  const [headcount, setHeadcount] = useState(2);

  // Follow the header city picker and the first live category.
  useEffect(() => setCity(draft.city), [draft.city]);
  useEffect(() => setTrade((t) => t || draft.trade), [draft.trade]);

  const modeButton = (active: boolean) =>
    active
      ? 'rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold text-slate-900 shadow-sm transition'
      : 'rounded-lg px-3.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:text-slate-900';

  return (
    <section className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white pb-14 pt-10 lg:pb-16 lg:pt-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-900">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" aria-hidden />
              <span>{h.badge}</span>
            </div>

            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
              {h.title}
            </h1>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
              {highlight(h.lead, 'font-bold')}
            </p>

            <div className="mt-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-lg shadow-slate-200/50 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                <div
                  className="inline-flex rounded-xl bg-slate-100 p-1"
                  role="group"
                  aria-label="Booking type"
                >
                  <button
                    type="button"
                    aria-pressed={mode === 'b2b'}
                    onClick={() => setMode('b2b')}
                    className={modeButton(mode === 'b2b')}
                  >
                    {h.manpowerTab}
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === 'visit'}
                    onClick={() => setMode('visit')}
                    className={modeButton(mode === 'visit')}
                  >
                    {h.visitTab}
                  </button>
                </div>
                <span className="text-xs font-medium text-teal-800">
                  {mode === 'b2b' ? h.manpowerNote : h.visitNote}
                </span>
              </div>

              <form
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (mode === 'b2b') {
                    navigate(SITE_MANPOWER_SIGN_IN);
                    return;
                  }
                  update({
                    trade,
                    city,
                    headcount,
                    ...(mode === 'visit' && !draft.notes
                      ? { notes: 'Single-visit or urgent inspection.' }
                      : {}),
                  });
                  goToQuote();
                }}
              >
                <div className="sm:col-span-4">
                  <label htmlFor="hero-trade" className={heroLabel}>
                    {h.tradeLabel}
                  </label>
                  <select
                    id="hero-trade"
                    className={heroField}
                    value={trade}
                    onChange={(e) => setTrade(e.target.value)}
                  >
                    {trades.map((t) => (
                      <option key={t.slug} value={t.slug}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor="hero-city" className={heroLabel}>
                    {h.cityLabel}
                  </label>
                  <input
                    id="hero-city"
                    type="text"
                    required={mode === 'visit'}
                    placeholder={h.cityPlaceholder}
                    className={heroField}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor="hero-headcount" className={heroLabel}>
                    {h.teamLabel}
                  </label>
                  <select
                    id="hero-headcount"
                    className={heroField}
                    value={headcount}
                    onChange={(e) => setHeadcount(Number(e.target.value))}
                  >
                    {HEADCOUNT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col justify-between gap-3 pt-1 sm:col-span-12 sm:flex-row sm:items-center">
                  <div className="text-xs text-slate-500">
                    {highlight(h.formNote, 'font-bold text-slate-700')}
                  </div>
                  <button
                    type="submit"
                    aria-label={mode === 'b2b' ? 'Sign In to hire site manpower' : undefined}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400 sm:w-auto"
                  >
                    <span>{mode === 'b2b' ? h.manpowerButton : h.visitButton}</span>
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      viewBox="0 0 24 24"
                      aria-hidden
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                  </button>
                </div>
              </form>
            </div>

            <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {h.trust.map((t, i) => (
                <li key={i} className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 font-bold text-teal-800"
                    aria-hidden
                  >
                    ✓
                  </span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-5">
            <HeroSlider />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ right-column slider */

function PhotoTile({
  src,
  alt,
  className,
  children,
}: {
  src: string;
  alt: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn('relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100', className)}
    >
      <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" />
      {children}
    </div>
  );
}

const glass = 'absolute border border-slate-200/80 bg-white/95 backdrop-blur-md';

function slidesOf(t: HomeText['heroSlides']): Array<{ key: string; content: ReactNode }> {
  return [
    {
      key: 'electrical',
      content: (
        <>
          <PhotoTile
            src={t.electrical.photo}
            alt={t.electrical.photoAlt}
            className="col-span-7 h-full min-h-64"
          >
            <div className={cn(glass, 'bottom-3 left-3 right-3 rounded-2xl p-3 shadow-md')}>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                  {t.electrical.tag}
                </span>
                <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  {t.electrical.status}
                </span>
              </div>
              <div className="mt-0.5 text-xs font-bold text-slate-900">{t.electrical.caption}</div>
            </div>
          </PhotoTile>
          <div className="col-span-5 flex flex-col gap-3.5">
            <PhotoTile
              src={t.electrical.smallPhoto}
              alt={t.electrical.smallPhotoAlt}
              className="aspect-square"
            >
              <div className={cn(glass, 'bottom-2.5 left-2.5 right-2.5 rounded-xl px-2.5 py-1.5 shadow-sm')}>
                <div className="text-[11px] font-bold text-slate-900">{t.electrical.smallCaption}</div>
              </div>
            </PhotoTile>
            <div className="relative flex flex-col justify-between gap-3 overflow-hidden rounded-2xl sm:aspect-square border border-slate-200 bg-slate-900 p-3 text-white sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-sm font-extrabold text-slate-950"
                  aria-hidden
                >
                  📍
                </span>
                <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[10px] font-semibold text-amber-400">
                  {t.electrical.statBadge}
                </span>
              </div>
              <div>
                <div className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                  {t.electrical.statValue}
                </div>
                <div className="mt-1 text-xs leading-snug text-slate-300">{t.electrical.statText}</div>
              </div>
            </div>
          </div>
        </>
      ),
    },
    {
      key: 'industrial',
      content: (
        <>
          <PhotoTile
            src={t.industrial.photo}
            alt={t.industrial.photoAlt}
            className="col-span-7 h-full min-h-64"
          >
            <div className={cn(glass, 'bottom-3 left-3 right-3 rounded-2xl p-3 shadow-md')}>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                  {t.industrial.tag}
                </span>
                <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  {t.industrial.status}
                </span>
              </div>
              <div className="mt-0.5 text-xs font-bold text-slate-900">{t.industrial.caption}</div>
            </div>
          </PhotoTile>
          <div className="col-span-5 flex flex-col gap-3.5">
            <PhotoTile
              src={t.industrial.smallPhoto}
              alt={t.industrial.smallPhotoAlt}
              className="aspect-square"
            >
              <div className={cn(glass, 'bottom-2.5 left-2.5 right-2.5 rounded-xl px-2.5 py-1.5 shadow-sm')}>
                <div className="text-[11px] font-bold text-slate-900">{t.industrial.smallCaption}</div>
              </div>
            </PhotoTile>
            <div className="relative flex flex-col justify-between gap-3 overflow-hidden rounded-2xl sm:aspect-square border border-slate-200 bg-teal-900 p-3 text-white sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-sm font-extrabold text-slate-950"
                  aria-hidden
                >
                  ✓
                </span>
                <span className="rounded-full bg-teal-800 px-2.5 py-1 text-[10px] font-semibold text-amber-300">
                  {t.industrial.statBadge}
                </span>
              </div>
              <div>
                <div className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                  {t.industrial.statValue}
                </div>
                <div className="mt-1 text-xs leading-snug text-teal-100">{t.industrial.statText}</div>
              </div>
            </div>
          </div>
        </>
      ),
    },
  ];
}

function HeroSlider() {
  const slideText = useHomeText().heroSlides;
  const SLIDES = useMemo(() => slidesOf(slideText), [slideText]);
  const [active, setActive] = useState(0);
  const go = (i: number) => setActive((i + SLIDES.length) % SLIDES.length);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setActive((i) => (i + 1) % SLIDES.length), SLIDE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [active, SLIDES.length]);

  return (
    <div
      role="region"
      className="rounded-3xl border border-slate-200 bg-white p-3.5 shadow-sm"
      aria-roledescription="carousel"
      aria-label="Workforce highlights"
    >
      {SLIDES.map((s, i) => (
        <div
          key={s.key}
          className={cn('grid grid-cols-12 gap-3.5', i !== active && 'hidden')}
          role="group"
          aria-hidden={i !== active}
          aria-roledescription="slide"
          aria-label={`${i + 1} of ${SLIDES.length}`}
        >
          {s.content}
        </div>
      ))}
      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-100 px-1 pt-3">
        <div className="flex items-center gap-1.5">
          {SLIDES.map((s, i) => (
            <button
              key={s.key}
              type="button"
              aria-label={`Slide ${i + 1}`}
              aria-current={i === active}
              onClick={() => go(i)}
              className={cn(
                'h-2 rounded-full transition-all',
                i === active ? 'w-6 bg-slate-900' : 'w-2 bg-slate-300 hover:bg-slate-400',
              )}
            />
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => go(active - 1)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
          >
            ←
          </button>
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => go(active + 1)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
          >
            →
          </button>
        </div>
      </div>
    </div>
  );
}
