import type { LegalPageContent } from '@bijliwala/contracts';
import { SiteLink } from '@/components/cms/site-link';
import { RichHtml } from '@/components/cms/rich-html';
import { Skeleton } from '@/components/ui/primitives';

const ICONS = {
  warning:
    'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
  info: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
};

/** Rich text inside the section cards and side card (links, lists, bold). */
const legalProse =
  'cms-prose text-sm leading-relaxed text-slate-700 sm:text-base [&_a]:font-semibold [&_a]:text-amber-700 [&_a]:no-underline hover:[&_a]:underline [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:space-y-2.5 [&_ol]:mt-3 [&_ol]:space-y-2.5';

/**
 * Layout of the approved BijliWala360 legal pages (terms, privacy): hero with badge and notice, a
 * sticky "On This Page" index with a help card, and numbered section cards. The text comes from
 * Admin › Website › Site content (FR-CMS-04).
 */
export function LegalPage({
  content,
  noticeIcon,
  indexLabel,
}: {
  content: LegalPageContent;
  noticeIcon: keyof typeof ICONS;
  /** Accessible name of the section index. */
  indexLabel: string;
}) {
  const { badge, effectiveDate, title, intro, notice, sections, sideCard } = content;
  return (
    <div className="bg-white text-slate-900">
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white pb-12 pt-10 lg:pb-14 lg:pt-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-4xl">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-900">
              {badge && <span>{badge}</span>}
              {badge && effectiveDate && (
                <span className="text-amber-500" aria-hidden>
                  •
                </span>
              )}
              {effectiveDate && <span>Effective Date: {effectiveDate}</span>}
            </div>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              {title}
            </h1>
            <RichHtml html={intro} className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base" />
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
              <RichHtml
                html={notice}
                className="font-medium leading-relaxed [&_a]:font-semibold [&_a]:underline"
              />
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
                      key={s.anchor}
                      href={`#${s.anchor}`}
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
              {(sideCard.title || sideCard.html) && (
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <LegalSideCard card={sideCard} />
                </div>
              )}
            </aside>

            <div className="space-y-6 lg:col-span-8">
              {sections.map((s, i) => {
                const amber = i % 2 === 0;
                return (
                  <section
                    key={s.anchor}
                    id={s.anchor}
                    aria-labelledby={`${s.anchor}-h`}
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
                      <h2
                        id={`${s.anchor}-h`}
                        className="text-xl font-extrabold tracking-tight text-slate-900"
                      >
                        {s.heading}
                      </h2>
                    </div>
                    <RichHtml html={s.html} className={`mt-4 ${legalProse}`} />
                    {s.cards.length > 0 && (
                      <div className="mt-5 grid grid-cols-1 gap-3.5 text-xs sm:grid-cols-2 sm:text-sm">
                        {s.cards.map((card) => (
                          <div
                            key={card.title}
                            className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4"
                          >
                            <div className="font-bold text-slate-900">{card.title}</div>
                            <p className="mt-1.5 leading-relaxed text-slate-600">{card.text}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {s.chips.length > 0 && (
                      <div className="mt-5 flex flex-wrap gap-2 text-xs font-bold">
                        {s.chips.map((chip) => (
                          <span
                            key={chip}
                            className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-slate-800"
                          >
                            {chip}
                          </span>
                        ))}
                      </div>
                    )}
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
function LegalSideCard({ card }: { card: LegalPageContent['sideCard'] }) {
  return (
    <>
      {card.badge && (
        <span className="rounded-full border border-teal-200/80 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-900">
          {card.badge}
        </span>
      )}
      {card.title && <h3 className="mt-2.5 text-sm font-extrabold text-slate-900">{card.title}</h3>}
      <RichHtml
        html={card.html}
        className="mt-1 text-xs leading-relaxed text-slate-600 [&_a]:font-semibold [&_a]:text-amber-700 hover:[&_a]:underline"
      />
      {card.actions.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {card.actions.map((a, i) => (
            <SiteLink key={a.href + a.label} href={a.href} className={i === 0 ? navyAction : outlineAction}>
              {a.label}
              {i === 0 && <span aria-hidden> →</span>}
            </SiteLink>
          ))}
        </div>
      )}
    </>
  );
}

/** Placeholder with the legal layout's shape while the saved text loads. */
export function LegalPageSkeleton() {
  return (
    <div
      className="mx-auto max-w-7xl space-y-4 px-4 py-14 sm:px-6 lg:px-8"
      aria-busy="true"
      aria-label="Loading page"
    >
      <Skeleton className="h-6 w-64" />
      <Skeleton className="h-12 w-2/3" />
      <Skeleton className="h-20 w-full max-w-4xl" />
      <Skeleton className="h-64" />
    </div>
  );
}

const navyAction =
  'inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800';
const outlineAction =
  'inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50';
