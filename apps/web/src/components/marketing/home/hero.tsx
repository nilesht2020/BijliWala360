import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { HEADCOUNT_OPTIONS, HERO_TRUST } from '@/content/home';
import { cn } from '@/lib/utils';
import { useHomeQuote, type TradeOption } from './quote-state';

const SLIDE_INTERVAL_MS = 5500;

const heroField =
  'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none';
const heroLabel = 'mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500';

/** Site manpower is hired by builders and contractors through their portal. */
const SITE_MANPOWER_SIGN_IN = '/login/builder-contractor';

export function HomeHero({ trades }: { trades: TradeOption[] }) {
  const { draft, update, goToQuote } = useHomeQuote();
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
              <span>Verified Technical Workforce · 36 States &amp; UTs · 130+ Cities</span>
            </div>

            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
              On-Demand Technical Manpower &amp; Field Services Across India
            </h1>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Hire document-verified{' '}
              <strong>Electricians, HVAC Specialists, Carpenters &amp; Security Personnel</strong> for
              commercial sites, projects, and facility operations—backed by GPS attendance, digital work
              orders, and GST-ready billing.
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
                    Hire Site Manpower
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === 'visit'}
                    onClick={() => setMode('visit')}
                    className={modeButton(mode === 'visit')}
                  >
                    On-Demand Service Visit
                  </button>
                </div>
                <span className="text-xs font-medium text-teal-800">
                  {mode === 'b2b'
                    ? 'Multi-day / Monthly site deployment'
                    : 'Single-visit or urgent inspection'}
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
                    Select Trade / Skill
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
                    City or PIN Code
                  </label>
                  <input
                    id="hero-city"
                    type="text"
                    required={mode === 'visit'}
                    placeholder="e.g. Mumbai or 400001"
                    className={heroField}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor="hero-headcount" className={heroLabel}>
                    Team Size / Shift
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
                    Instant matching within <strong className="text-slate-700">15–50 km travel radius</strong>{' '}
                    · GST invoice ready
                  </div>
                  <button
                    type="submit"
                    aria-label={mode === 'b2b' ? 'Sign In to hire site manpower' : undefined}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400 sm:w-auto"
                  >
                    <span>{mode === 'b2b' ? 'Sign In' : 'Get Instant Quotation'}</span>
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
              {HERO_TRUST.map((t) => (
                <li key={t} className="flex items-center gap-2 text-xs font-medium text-slate-700">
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

const SLIDES: Array<{ key: string; content: ReactNode }> = [
  {
    key: 'electrical',
    content: (
      <>
        <PhotoTile
          src="/images/hero/electrical-panel.webp"
          alt="Verified electrical technician inspecting panel"
          className="col-span-7 h-full min-h-64"
        >
          <div className={cn(glass, 'bottom-3 left-3 right-3 rounded-2xl p-3 shadow-md')}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                BWE Verified ID
              </span>
              <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                Active
              </span>
            </div>
            <div className="mt-0.5 text-xs font-bold text-slate-900">
              Licensed Electrical &amp; Panel Crew
            </div>
          </div>
        </PhotoTile>
        <div className="col-span-5 flex flex-col gap-3.5">
          <PhotoTile
            src="/images/hero/hvac-technician.webp"
            alt="HVAC technician servicing commercial system"
            className="aspect-square"
          >
            <div className={cn(glass, 'bottom-2.5 left-2.5 right-2.5 rounded-xl px-2.5 py-1.5 shadow-sm')}>
              <div className="text-[11px] font-bold text-slate-900">HVAC &amp; VRF Specialists</div>
            </div>
          </PhotoTile>
          <div className="relative flex aspect-square flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 p-4 text-white">
            <div className="flex items-center justify-between">
              <span
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-sm font-extrabold text-slate-950"
                aria-hidden
              >
                📍
              </span>
              <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[10px] font-semibold text-amber-400">
                Live Geo-Match
              </span>
            </div>
            <div>
              <div className="text-2xl font-extrabold tracking-tight text-white">15–50 km</div>
              <div className="mt-1 text-xs leading-snug text-slate-300">
                Radius-matched professionals &amp; teams ready for shift check-in.
              </div>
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
          src="/images/hero/industrial-crew.webp"
          alt="Industrial maintenance and mechanical specialists"
          className="col-span-7 h-full min-h-64"
        >
          <div className={cn(glass, 'bottom-3 left-3 right-3 rounded-2xl p-3 shadow-md')}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                Multi-Shift Crew
              </span>
              <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                24×7 Ready
              </span>
            </div>
            <div className="mt-0.5 text-xs font-bold text-slate-900">Technical &amp; Industrial Manpower</div>
          </div>
        </PhotoTile>
        <div className="col-span-5 flex flex-col gap-3.5">
          <PhotoTile
            src="/images/hero/carpentry-tools.webp"
            alt="Carpentry and commercial fit-out tools"
            className="aspect-square"
          >
            <div className={cn(glass, 'bottom-2.5 left-2.5 right-2.5 rounded-xl px-2.5 py-1.5 shadow-sm')}>
              <div className="text-[11px] font-bold text-slate-900">Fit-Out &amp; Carpentry</div>
            </div>
          </PhotoTile>
          <div className="relative flex aspect-square flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-teal-900 p-4 text-white">
            <div className="flex items-center justify-between">
              <span
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-sm font-extrabold text-slate-950"
                aria-hidden
              >
                ✓
              </span>
              <span className="rounded-full bg-teal-800 px-2.5 py-1 text-[10px] font-semibold text-amber-300">
                GPS Logs
              </span>
            </div>
            <div>
              <div className="text-2xl font-extrabold tracking-tight text-white">130+ Cities</div>
              <div className="mt-1 text-xs leading-snug text-teal-100">
                Shift check-ins, work orders &amp; attendance-linked GST billing.
              </div>
            </div>
          </div>
        </div>
      </>
    ),
  },
];

function HeroSlider() {
  const [active, setActive] = useState(0);
  const go = (i: number) => setActive((i + SLIDES.length) % SLIDES.length);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setActive((i) => (i + 1) % SLIDES.length), SLIDE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [active]);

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
