import { useState } from 'react';
import { SiteLink } from '@/components/cms/site-link';
import { highlight } from '@/features/cms/page-text';
import { cn } from '@/lib/utils';
import { useHomeText } from './home-text';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const eyebrow = 'text-xs font-bold uppercase tracking-wider';

/** Colour choices an admin picks for figures, badges and buttons. */
const statTone: Record<string, string> = {
  dark: 'text-slate-900',
  teal: 'text-teal-800',
  amber: 'text-amber-600',
  indigo: 'text-indigo-800',
  emerald: 'text-emerald-700',
};
const stepTone: Record<string, string> = {
  amber: 'bg-amber-500 text-slate-950',
  teal: 'bg-teal-800 text-white',
  dark: 'bg-slate-900 text-amber-400',
  indigo: 'bg-indigo-700 text-white',
  emerald: 'bg-emerald-700 text-white',
};
const outlineTone: Record<string, string> = {
  teal: 'bg-teal-50 border-teal-200 text-teal-900',
  indigo: 'bg-indigo-50 border-indigo-200 text-indigo-900',
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  dark: 'border-slate-300 bg-slate-100 text-slate-800',
};
const buttonTone: Record<string, string> = {
  teal: 'bg-teal-800 text-white hover:bg-teal-900',
  amber: 'bg-amber-500 text-slate-950 hover:bg-amber-400',
  dark: 'bg-slate-900 text-white hover:bg-slate-800',
  indigo: 'bg-indigo-700 text-white hover:bg-indigo-800',
  emerald: 'bg-emerald-700 text-white hover:bg-emerald-800',
};
const pillTone: Record<string, string> = {
  amber: 'bg-amber-100/90 text-amber-900',
  indigo: 'bg-indigo-100/90 text-indigo-800',
  emerald: 'bg-emerald-100/90 text-emerald-800',
  teal: 'bg-teal-100/90 text-teal-900',
  dark: 'bg-slate-200 text-slate-800',
};

/* ------------------------------------------------------------------ stats strip */

export function StatsStrip() {
  const { stats } = useHomeText();
  return (
    <section aria-label="Platform coverage" className="border-b border-slate-200 bg-slate-50/70 py-8">
      <div className={container}>
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {stats.map((s, i) => (
            <div key={i} className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <div className={cn('text-2xl font-extrabold', statTone[s.tone] ?? statTone.dark)}>
                {s.value}
              </div>
              <div className="mt-1 text-xs font-medium text-slate-500">{s.text}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ why choose us */

export function WhyChooseUs() {
  const w = useHomeText().whyChooseUs;
  return (
    <section id="operational-control" className="scroll-mt-20 bg-white py-16 lg:py-24">
      <div className={container}>
        <div className="max-w-3xl">
          <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-amber-600">
            {w.eyebrow}
          </div>
          <h2 className="mt-2 text-3xl font-extrabold leading-[1.12] tracking-tight text-slate-950 sm:text-4xl lg:text-[42px]">
            {highlight(w.title, 'mt-1 inline-block bg-amber-300/80 px-2 py-0.5 text-slate-950')}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">{w.intro}</p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-slate-50/60 p-6 shadow-sm sm:p-8 lg:col-span-7">
            <div>
              <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-sm">
                {w.attendance.tag}
              </span>
              <h3 className="mt-4 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
                {w.attendance.title}
              </h3>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-600 sm:text-sm">{w.attendance.text}</p>
            </div>
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {w.attendance.cards.map((c, i) => (
                <div key={i} className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className={cn('text-xs font-extrabold', statTone[c.tone] ?? statTone.dark)}>
                    {c.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{c.text}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl bg-[#070B14] p-6 text-white shadow-xl sm:p-8 lg:col-span-5">
            <div>
              <span className="inline-flex items-center rounded-md border border-amber-400/30 bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold text-amber-400">
                {w.matching.tag}
              </span>
              <h3 className="mt-4 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                {w.matching.title}
              </h3>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-300 sm:text-sm">{w.matching.text}</p>
            </div>
            <div className="mt-6 rounded-2xl border border-slate-800 bg-[#0E1525] p-4">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">{w.matching.checksTitle}</span>
                <span className="font-bold text-amber-400">{w.matching.checksBadge}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {w.matching.checks.map((t, i) => (
                  <span
                    key={i}
                    className="rounded-md border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold text-slate-200"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          {w.features.map((f, i) => (
            <FeatureCard
              key={i}
              tag={f.tag}
              tagTone={outlineTone[f.tone] ?? outlineTone.amber!}
              title={f.title}
              text={f.text}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function FeatureCard({
  tag,
  tagTone,
  title,
  text,
}: {
  tag: string;
  tagTone: string;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8">
      <span
        className={cn(
          'inline-flex items-center rounded-md border px-2.5 py-1 text-[11px] font-bold',
          tagTone,
        )}
      >
        {tag}
      </span>
      <h3 className="mt-4 text-lg font-extrabold tracking-tight text-slate-950 sm:text-xl">{title}</h3>
      <p className="mt-2.5 text-xs leading-relaxed text-slate-600 sm:text-sm">{text}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ how it works */

export function HowItWorks() {
  const h = useHomeText().howItWorks;
  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 border-t border-slate-200 bg-slate-50/60 py-16 lg:py-20"
    >
      <div className={container}>
        <div className="max-w-2xl">
          <span className={cn(eyebrow, 'text-teal-800')}>{h.eyebrow}</span>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {h.title}
          </h2>
          <p className="mt-2 text-sm text-slate-600">{h.intro}</p>
        </div>
        <ol className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {h.steps.map((s, i) => (
            <li key={i} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div
                className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-xl text-sm font-extrabold',
                  stepTone[s.tone] ?? stepTone.amber,
                )}
                aria-hidden
              >
                {String(i + 1).padStart(2, '0')}
              </div>
              <h3 className="mt-4 text-base font-bold text-slate-900">{s.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ partners */

export function PartnerEcosystem() {
  const p = useHomeText().partners;
  return (
    <section id="for-partners" className="scroll-mt-20 border-t border-slate-200 bg-white py-16 lg:py-20">
      <div className={container}>
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <span className={cn(eyebrow, 'text-amber-700')}>{p.eyebrow}</span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {p.title}
            </h2>
          </div>
          <p className="max-w-md text-xs text-slate-500">{p.intro}</p>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {p.cards.map((card, i) => (
            <div
              key={i}
              {...(card.anchor ? { id: card.anchor } : {})}
              className="flex scroll-mt-20 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div>
                <span
                  className={cn(
                    'inline-flex rounded-full border px-3 py-1 text-[11px] font-bold',
                    outlineTone[card.tagTone] ?? outlineTone.teal,
                  )}
                >
                  {card.tag}
                </span>
                <h3 className="mt-4 text-lg font-extrabold text-slate-900">{card.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{card.text}</p>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-700">
                  {card.points.map((pt, j) => (
                    <li key={j}>• {pt}</li>
                  ))}
                </ul>
              </div>
              <SiteLink
                href={card.href}
                className={cn(
                  'mt-6 inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-xs font-bold transition',
                  buttonTone[card.ctaTone] ?? buttonTone.amber,
                )}
              >
                {card.cta}
              </SiteLink>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ testimonials */

export function Testimonials() {
  const t = useHomeText().testimonials;
  return (
    <section
      id="testimonials"
      className="scroll-mt-20 border-t border-slate-200 bg-slate-50/50 py-16 lg:py-24"
    >
      <div className={container}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-amber-600">
              {t.eyebrow}
            </div>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl lg:text-4xl">
              {t.title}
            </h2>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-600 sm:text-sm">{t.intro}</p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-full border border-slate-200 bg-white px-4 py-2 shadow-sm lg:self-auto">
            <span className="text-xs font-bold tracking-tight text-amber-400" aria-hidden>
              ★★★★★
            </span>
            <span className="text-xs font-extrabold text-slate-900">{t.rating}</span>
          </div>
        </div>
        <div className="mt-9 grid grid-cols-1 gap-6 md:grid-cols-3">
          {t.items.map((item, i) => (
            <figure
              key={i}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold',
                      pillTone[item.tagTone] ?? pillTone.amber,
                    )}
                  >
                    {item.tag}
                  </span>
                  <span
                    className="text-xs tracking-tight text-amber-400"
                    role="img"
                    aria-label="5 out of 5 stars"
                  >
                    ★★★★★
                  </span>
                </div>
                <blockquote className="mt-5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                  “{item.quote}”
                </blockquote>
              </div>
              <figcaption className="mt-6 flex items-end justify-between gap-2 border-t border-slate-100 pt-4">
                <div>
                  <div className="text-xs font-extrabold text-slate-950 sm:text-sm">{item.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{item.role}</div>
                </div>
                <span className="shrink-0 text-[11px] font-bold text-teal-700">{item.location}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ blog */

export function BlogPreview() {
  const b = useHomeText().blog;
  return (
    <section id="blog" className="scroll-mt-20 border-t border-slate-200 bg-white py-16 lg:py-20">
      <div className={container}>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className={cn(eyebrow, 'text-amber-700')}>{b.eyebrow}</span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {b.title}
            </h2>
          </div>
          <SiteLink href={b.allLink.href} className="text-xs font-bold text-amber-700 hover:underline">
            {b.allLink.label}
          </SiteLink>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          {b.posts.map((post, i) => (
            <article
              key={i}
              className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              <div>
                {post.image && (
                  <img
                    src={post.image}
                    alt={post.imageAlt}
                    loading="lazy"
                    className="h-44 w-full object-cover"
                  />
                )}
                <div className="p-5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                    {post.category}
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-slate-900">{post.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{post.excerpt}</p>
                </div>
              </div>
              <div className="px-5 pb-5">
                <SiteLink
                  href={post.href}
                  className="text-xs font-bold text-amber-700 hover:underline"
                  aria-label={`Read guide: ${post.title}`}
                >
                  {b.readLabel}
                </SiteLink>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ FAQ */

export function HomeFaq() {
  const f = useHomeText().faq;
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section id="faq" className="scroll-mt-20 border-t border-slate-200 bg-white py-14 lg:py-16">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{f.title}</h2>
        <div className="mt-6 space-y-3">
          {f.faqs.map((item, i) => {
            const isOpen = open === i;
            return (
              <div key={i} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <button
                  type="button"
                  id={`home-faq-q-${i}`}
                  aria-expanded={isOpen}
                  aria-controls={`home-faq-a-${i}`}
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-slate-900 hover:bg-slate-50"
                >
                  <span>{item.q}</span>
                  <span className="text-lg font-extrabold text-amber-600" aria-hidden>
                    {isOpen ? '−' : '+'}
                  </span>
                </button>
                <div
                  id={`home-faq-a-${i}`}
                  role="region"
                  aria-labelledby={`home-faq-q-${i}`}
                  hidden={!isOpen}
                  className="border-t border-slate-100 bg-slate-50/40 px-5 py-3.5 text-xs text-slate-600 sm:text-sm"
                >
                  {item.a}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
