import type { ReactNode } from 'react';

export interface LegalSection {
  id: string;
  /** Short title in the "On This Page" index. */
  toc: string;
  heading: string;
  body: ReactNode;
}

const ICONS = {
  warning:
    'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
  info: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
};

/**
 * Layout of the approved BijliWala360 legal pages (terms, privacy): hero with badge and notice, a
 * sticky "On This Page" index with a help card, and numbered section cards.
 */
export function LegalPage({
  badge,
  effectiveDate,
  title,
  intro,
  notice,
  noticeIcon,
  indexLabel,
  sections,
  sideCard,
}: {
  badge: string;
  effectiveDate: string;
  title: string;
  intro: ReactNode;
  notice: ReactNode;
  noticeIcon: keyof typeof ICONS;
  /** Accessible name of the section index. */
  indexLabel: string;
  sections: LegalSection[];
  sideCard: ReactNode;
}) {
  return (
    <div className="bg-white text-slate-900">
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white pb-12 pt-10 lg:pb-14 lg:pt-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-4xl">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-900">
              <span>{badge}</span>
              <span className="text-amber-500" aria-hidden>
                •
              </span>
              <span>Effective Date: {effectiveDate}</span>
            </div>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              {title}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">{intro}</p>
            <div
              role="note"
              className="mt-6 flex items-start gap-3.5 rounded-2xl border border-amber-300/90 bg-amber-50/75 px-4 py-3.5 text-xs text-amber-950 sm:text-sm"
            >
              <svg
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
                aria-hidden
              >
                <path strokeLinecap="round" strokeLinejoin="round" d={ICONS[noticeIcon]} />
              </svg>
              <p className="font-medium leading-relaxed">{notice}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="bg-slate-50/50 py-12 lg:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <aside className="space-y-5 lg:sticky lg:top-24 lg:col-span-4">
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">On This Page</div>
                <nav aria-label={indexLabel} className="mt-3 space-y-1 text-xs font-semibold sm:text-sm">
                  {sections.map((s, i) => (
                    <a
                      key={s.id}
                      href={`#${s.id}`}
                      className="flex items-center justify-between rounded-xl px-3 py-2 text-slate-700 transition hover:bg-amber-50/70 hover:text-slate-950"
                    >
                      <span>
                        {i + 1}. {s.toc}
                      </span>
                      <span className="text-xs text-slate-400" aria-hidden>
                        →
                      </span>
                    </a>
                  ))}
                </nav>
              </div>
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">{sideCard}</div>
            </aside>

            <div className="space-y-6 lg:col-span-8">
              {sections.map((s, i) => {
                const amber = i % 2 === 0;
                return (
                  <section
                    key={s.id}
                    id={s.id}
                    aria-labelledby={`${s.id}-h`}
                    className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
                  >
                    <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ring-1 ${
                          amber
                            ? 'bg-amber-100 text-amber-950 ring-amber-200'
                            : 'bg-teal-100 text-teal-950 ring-teal-200'
                        }`}
                        aria-hidden
                      >
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <h2 id={`${s.id}-h`} className="text-xl font-extrabold tracking-tight text-slate-900">
                        {s.heading}
                      </h2>
                    </div>
                    <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-700 sm:text-base">
                      {s.body}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Teal badge, heading, text and actions of the card under the section index. */
export function LegalSideCard({
  badge,
  title,
  children,
  actions,
}: {
  badge: string;
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <>
      <span className="rounded-full border border-teal-200/80 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-900">
        {badge}
      </span>
      <h3 className="mt-2.5 text-sm font-extrabold text-slate-900">{title}</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-600">{children}</p>
      <div className="mt-4 flex flex-wrap gap-2">{actions}</div>
    </>
  );
}

export const LEGAL_ENTITY = 'DDLP Private Limited';
export const LEGAL_EMAIL = 'ddlppvtltd@gmail.com';
export const LEGAL_ADDRESS = 'DSS 301, First Floor, Sector 20, Panchkula, Haryana – 134117, India.';

export const legalLink = 'font-semibold text-amber-700 hover:underline';
export const navyAction =
  'inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800';
