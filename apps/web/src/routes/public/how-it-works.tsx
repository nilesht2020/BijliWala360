import { useState } from 'react';
import { SiteLink } from '@/components/cms/site-link';
import { HOW_IT_WORKS_DEFAULT } from '@/content/site/pages/how-it-works';
import { DesignedPageSkeleton, usePageText } from '@/features/cms/page-text';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

type Track = 'client' | 'provider';
const TRACK_KEYS: Track[] = ['client', 'provider'];

const toneClass: Record<string, string> = {
  amber: 'bg-amber-100 text-amber-900',
  teal: 'bg-teal-100 text-teal-900',
  dark: 'bg-slate-900 text-amber-400',
};

/** "01", "02"… from the step's position. */
const stepNo = (i: number) => String(i + 1).padStart(2, '0');

function scrollToStep(num: string) {
  document.getElementById(`step-${num}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}

/** How It Works page (approved BijliWala360 design); text from Website › Site content. */
export default function HowItWorksPage() {
  const c = usePageText('how-it-works', HOW_IT_WORKS_DEFAULT);
  const [track, setTrack] = useState<Track>('client');
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  if (!c) return <DesignedPageSkeleton />;
  const data = c.tracks[track];
  const startCta = track === 'client' ? c.steps.clientCta : c.steps.providerCta;

  return (
    <div className="bg-white text-slate-900">
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white py-12 lg:py-16">
        <div className={container}>
          <div className="max-w-3xl">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3.5 py-1.5 text-xs font-bold text-teal-900">
              {c.hero.badges.map((b, i) => (
                <span key={i} className="contents">
                  {i > 0 && <span aria-hidden="true">·</span>}
                  <span>{b}</span>
                </span>
              ))}
            </div>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
              {c.hero.title}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">{c.hero.lead}</p>
            <div
              role="group"
              aria-label="Choose a workflow"
              className="mt-7 inline-flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1.5"
            >
              {TRACK_KEYS.map((t) => {
                const active = t === track;
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTrack(t)}
                    className={
                      active
                        ? `rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm transition sm:text-sm ${t === 'client' ? 'bg-slate-900' : 'bg-teal-800'}`
                        : 'rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:text-slate-950 sm:text-sm'
                    }
                  >
                    {c.tracks[t].pill}
                  </button>
                );
              })}
            </div>
          </div>

          <nav aria-label="Steps" className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {data.steps.map((s, i) => (
              <a
                key={i}
                href={`#step-${stepNo(i)}`}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToStep(stepNo(i));
                }}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 transition hover:border-amber-400 hover:bg-amber-50/30"
              >
                <span className="block text-[11px] font-extrabold text-amber-800">
                  {c.steps.stepLabel} {stepNo(i)}
                </span>
                <span className="mt-0.5 line-clamp-1 block text-xs font-bold text-slate-900">{s.title}</span>
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className="py-14 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">{data.badge}</span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {data.heading}
              </h2>
            </div>
            <SiteLink
              href={startCta.href}
              className="inline-flex items-center gap-2 self-start rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 sm:self-auto"
            >
              <span>{startCta.label}</span>
              <span aria-hidden="true">→</span>
            </SiteLink>
          </div>

          <div className="mt-8 space-y-6">
            {data.steps.map((s, i) => (
              <div
                key={`${track}-${i}`}
                id={`step-${stepNo(i)}`}
                className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-slate-300 sm:p-8"
              >
                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-sm font-extrabold text-amber-400">
                        {stepNo(i)}
                      </span>
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                        {s.tag}
                      </span>
                    </div>
                    <h3 className="mt-4 text-xl font-extrabold text-slate-900">{s.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-5 lg:col-span-5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {c.steps.highlightsTitle}
                    </h4>
                    <ul className="mt-3 space-y-2.5 text-xs font-medium text-slate-700">
                      {s.bullets.map((b, j) => (
                        <li key={j} className="flex items-start gap-2.5">
                          <span aria-hidden="true" className="mt-0.5 font-bold text-teal-800">
                            ✓
                          </span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-slate-200 bg-slate-50/80 py-14 lg:py-20">
        <div className={container}>
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-teal-800">
              {c.safeguards.eyebrow}
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {c.safeguards.title}
            </h2>
            <p className="mt-2 text-sm text-slate-600">{c.safeguards.intro}</p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {c.safeguards.items.map((g, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl text-sm font-extrabold ${toneClass[g.tone] ?? toneClass.amber}`}
                >
                  {g.code}
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{g.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{g.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="faqs" className="py-14 lg:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-800">{c.faq.eyebrow}</span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {c.faq.title}
            </h2>
          </div>
          <div className="mt-8 space-y-3">
            {c.faq.faqs.map((f, i) => {
              const isOpen = openFaq === i;
              return (
                <div key={i} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <button
                    type="button"
                    id={`hiw-faq-q-${i}`}
                    aria-expanded={isOpen}
                    aria-controls={`hiw-faq-a-${i}`}
                    onClick={() => setOpenFaq(isOpen ? null : i)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-slate-900 transition hover:bg-slate-50"
                  >
                    <span>{f.q}</span>
                    <span aria-hidden="true" className="text-base font-extrabold text-slate-500">
                      {isOpen ? '−' : '+'}
                    </span>
                  </button>
                  <div
                    id={`hiw-faq-a-${i}`}
                    role="region"
                    aria-labelledby={`hiw-faq-q-${i}`}
                    hidden={!isOpen}
                    className="border-t border-slate-100 bg-slate-50/50 px-5 py-4 text-xs leading-relaxed text-slate-600 sm:text-sm"
                  >
                    {f.a}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-10 flex flex-col justify-between gap-5 rounded-3xl border border-slate-200 bg-slate-900 p-6 text-white sm:flex-row sm:items-center sm:p-8">
            <div>
              <h3 className="text-lg font-extrabold text-white">{c.closing.title}</h3>
              <p className="mt-1 text-xs text-slate-300 sm:text-sm">{c.closing.text}</p>
            </div>
            <SiteLink
              href={c.closing.cta.href}
              className="shrink-0 rounded-xl bg-amber-500 px-5 py-3 text-center text-xs font-bold text-slate-950 transition hover:bg-amber-400 sm:text-sm"
            >
              {c.closing.cta.label}
            </SiteLink>
          </div>
        </div>
      </section>
    </div>
  );
}
