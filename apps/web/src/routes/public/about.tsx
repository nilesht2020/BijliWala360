import type { ReactNode } from 'react';
import { SiteLink } from '@/components/cms/site-link';
import { ABOUT_DEFAULT } from '@/content/site/pages/about';
import { DesignedPageSkeleton, Highlight, usePageText } from '@/features/cms/page-text';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

const iconPath = {
  shield:
    'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  document:
    'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  clock: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  receipt: 'M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z',
};

const tagClass: Record<string, string> = {
  amber: 'bg-amber-100 text-amber-900',
  teal: 'bg-teal-100 text-teal-900',
  slate: 'bg-slate-100 text-slate-800',
};

function SectionIntro({
  eyebrow,
  eyebrowClass,
  title,
  children,
}: {
  eyebrow: string;
  eyebrowClass: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="max-w-2xl">
      <span className={`text-xs font-bold uppercase tracking-wider ${eyebrowClass}`}>{eyebrow}</span>
      <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{title}</h2>
      <p className="mt-2 text-sm text-slate-600">{children}</p>
    </div>
  );
}

/**
 * About page (approved BijliWala360 design). The layout is coded; its text is edited in Admin ›
 * Website › Site content › About. It replaces any CMS page at /about.
 */
export default function AboutPage() {
  const c = usePageText('about', ABOUT_DEFAULT);
  if (!c) return <DesignedPageSkeleton />;
  const { hero, coverage, howWeWork, whoWeServe } = c;

  return (
    <div className="bg-white text-slate-900">
      <section
        id="what-we-do"
        className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white pb-14 pt-12 lg:pb-20 lg:pt-16"
      >
        <div className={container}>
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-900">
                {hero.badge}
              </div>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
                <Highlight text={hero.title} />
              </h1>
              <p className="mt-4 text-lg font-medium leading-relaxed text-slate-800 sm:text-xl">
                {hero.lead}
              </p>
              <div className="mt-6 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-teal-800">
                  {hero.whatWeDoTitle}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
                  {hero.whatWeDoText}
                </p>
              </div>
              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <SiteLink
                  href={hero.primaryCta.href}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                >
                  <span>{hero.primaryCta.label}</span>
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
                </SiteLink>
                <SiteLink
                  href={hero.secondaryCta.href}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  {hero.secondaryCta.label}
                </SiteLink>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-md">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {coverage.title}
                  </span>
                  <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-[11px] font-bold text-teal-900">
                    {coverage.badge}
                  </span>
                </div>
                <div className="mt-4">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {coverage.tradesTitle}
                  </h3>
                  <ul className="mt-2.5 flex flex-wrap gap-2">
                    {coverage.trades.map((t, i) => (
                      <li
                        key={i}
                        className="rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950"
                      >
                        {t}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {coverage.environmentsTitle}
                  </h3>
                  <ul className="mt-2.5 grid grid-cols-2 gap-2.5 text-xs font-semibold text-slate-700">
                    {coverage.environments.map((e, i) => (
                      <li
                        key={i}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5"
                      >
                        {e}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-5 flex items-center justify-between rounded-2xl bg-slate-950 px-4 py-3 text-xs text-slate-200">
                  <span>{coverage.footerText}</span>
                  <span className="font-bold text-amber-400">{coverage.footerBadge}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        id="how-we-work"
        className="scroll-mt-24 border-b border-slate-200/80 bg-slate-50/70 py-16 lg:py-20"
      >
        <div className={container}>
          <SectionIntro eyebrow={howWeWork.eyebrow} eyebrowClass="text-amber-700" title={howWeWork.title}>
            {howWeWork.intro}
          </SectionIntro>
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {howWeWork.pillars.map((p, i) => (
              <div
                key={i}
                className="flex flex-col rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm transition hover:border-amber-400/80 hover:shadow-md"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100/90 text-amber-950 ring-1 ring-amber-200/80">
                  <svg
                    aria-hidden="true"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d={iconPath[p.icon as keyof typeof iconPath] ?? iconPath.shield}
                    />
                  </svg>
                </div>
                <h3 className="mt-5 text-base font-extrabold text-slate-900">{p.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{p.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="who-we-serve" className="bg-white py-16 lg:py-20">
        <div className={container}>
          <SectionIntro eyebrow={whoWeServe.eyebrow} eyebrowClass="text-teal-800" title={whoWeServe.title}>
            {whoWeServe.intro}
          </SectionIntro>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {whoWeServe.audiences.map((a, i) => (
              <article
                key={i}
                className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-amber-400/80 hover:shadow-md"
              >
                <div>
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-bold ${tagClass[a.tagTone] ?? tagClass.slate}`}
                  >
                    {a.tag}
                  </span>
                  <h3 className="mt-4 text-xl font-extrabold text-slate-900">{a.title}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{a.text}</p>
                </div>
                <div className="mt-6 border-t border-slate-100 pt-4">
                  <SiteLink
                    href={a.cta.href}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 hover:text-amber-900"
                  >
                    <span>{a.cta.label}</span>
                    <span aria-hidden="true">→</span>
                  </SiteLink>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
