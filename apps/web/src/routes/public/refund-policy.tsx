import { usePageMeta } from '@/components/cms/blocks';
import { RichHtml } from '@/components/cms/rich-html';
import { SiteLink } from '@/components/cms/site-link';
import { LegalPageSkeleton } from '@/components/legal/legal-page';
import { REFUND_POLICY_DEFAULT } from '@/content/site/refund-policy';
import { useSiteContent } from '@/features/cms/site-content';
import { usePlans } from '@/features/providers/api';
import { formatMoney } from '@/lib/format';

/** The technician registration fee from the live plans: one amount, "from" the lowest, or none. */
function useRegistrationFee(): string | null {
  const plans = usePlans('PROFESSIONAL');
  const totals = (plans.data ?? []).map((p) => p.totalPaise).filter((t) => t > 0);
  if (totals.length === 0) return null;
  const min = Math.min(...totals);
  return totals.every((t) => t === min) ? formatMoney(min) : `from ${formatMoney(min)}`;
}

/** `{fee}` in the scope text: the live fee in bold context, or a neutral phrase when no plan has one. */
function withFee(html: string, fee: string | null): string {
  return html.replace(/\{fee\}/g, fee ?? 'the applicable amount');
}

/**
 * Technician refund & cancellation policy (approved BijliWala360 design), linked from the footer's
 * legal links. The text is edited in Admin › Website › Site content; `{fee}` shows the live
 * registration plan price, not a fixed amount.
 */
export default function RefundPolicyPage() {
  const { data: c } = useSiteContent('refund-policy', REFUND_POLICY_DEFAULT);
  usePageMeta(c?.seo.title, c?.seo.description, c?.seo.keywords);
  const fee = useRegistrationFee();
  if (!c) return <LegalPageSkeleton />;

  return (
    <div className="bg-slate-50/60 text-slate-900">
      {/* Header */}
      <section className="border-b border-slate-200/80 bg-white py-8 lg:py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
                {c.badge}
              </div>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                {c.title}
              </h1>
              {c.subtitle && <p className="mt-1.5 text-sm text-slate-600 sm:text-base">{c.subtitle}</p>}
            </div>
            <div className="shrink-0">
              <SiteLink
                href={c.headerAction.href}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                {c.headerAction.label}
              </SiteLink>
            </div>
          </div>
        </div>
      </section>

      <div className="py-10 lg:py-12">
        <div className="mx-auto max-w-5xl space-y-6 px-4 sm:px-6 lg:px-8">
          {/* 01 Scope */}
          <section
            aria-labelledby="refund-scope"
            className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
              <div className="flex items-center gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100/90 text-sm font-extrabold text-amber-950 ring-1 ring-amber-200">
                  01
                </span>
                <div>
                  <h2 id="refund-scope" className="text-lg font-extrabold text-slate-900">
                    {c.scope.heading}
                  </h2>
                  {c.scope.subline && <p className="text-xs text-slate-500">{c.scope.subline}</p>}
                </div>
              </div>
              {fee && (
                <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800 sm:inline-flex">
                  {fee} Fee
                </span>
              )}
            </div>
            <RichHtml
              html={withFee(c.scope.html, fee)}
              className="mt-5 text-sm leading-relaxed text-slate-600 [&_p+p]:mt-3"
            />
          </section>

          {/* Eligible vs non-refundable */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <section
              aria-labelledby="refund-eligible"
              className="rounded-3xl border border-emerald-200/90 bg-white p-6 shadow-sm sm:p-7"
            >
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                <span
                  aria-hidden
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-sm font-extrabold text-emerald-900"
                >
                  ✓
                </span>
                <div>
                  <h3 id="refund-eligible" className="text-base font-extrabold text-slate-900">
                    {c.eligible.heading}
                  </h3>
                  {c.eligible.subline && <p className="text-xs text-slate-500">{c.eligible.subline}</p>}
                </div>
              </div>
              <ul className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700">
                {c.eligible.items.map((item, i) => (
                  <li key={item.title} className="rounded-xl bg-emerald-50/60 p-3">
                    <strong className="block text-slate-900">
                      {i + 1}. {item.title}
                    </strong>
                    {item.text}
                  </li>
                ))}
              </ul>
            </section>
            <section
              aria-labelledby="refund-not"
              className="rounded-3xl border border-rose-200/90 bg-white p-6 shadow-sm sm:p-7"
            >
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                <span
                  aria-hidden
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 text-sm font-extrabold text-rose-900"
                >
                  ✕
                </span>
                <div>
                  <h3 id="refund-not" className="text-base font-extrabold text-slate-900">
                    {c.nonRefundable.heading}
                  </h3>
                  {c.nonRefundable.subline && (
                    <p className="text-xs text-slate-500">{c.nonRefundable.subline}</p>
                  )}
                </div>
              </div>
              <ul className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700">
                {c.nonRefundable.items.map((item, i) => (
                  <li key={item.title} className="rounded-xl bg-rose-50/60 p-3">
                    <strong className="block text-slate-900">
                      {i + 1}. {item.title}
                    </strong>
                    {item.text}
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* 02 Timeline */}
          <section
            aria-labelledby="refund-timeline"
            className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8"
          >
            <div className="flex items-center gap-3.5 border-b border-slate-100 pb-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100/90 text-sm font-extrabold text-amber-950 ring-1 ring-amber-200">
                02
              </span>
              <div>
                <h2 id="refund-timeline" className="text-lg font-extrabold text-slate-900">
                  {c.timeline.heading}
                </h2>
                {c.timeline.subline && <p className="text-xs text-slate-500">{c.timeline.subline}</p>}
              </div>
            </div>
            <ol className="mt-5 grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
              {c.timeline.steps.map((s) => (
                <li key={s.title} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="text-[11px] font-extrabold uppercase text-amber-800">{s.when}</div>
                  <div className="mt-1 font-bold text-slate-900">{s.title}</div>
                  <RichHtml html={s.html} className="mt-1 text-slate-600" />
                </li>
              ))}
            </ol>
            <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/60 px-5 py-4 text-xs sm:flex-row sm:items-center sm:justify-between">
              <RichHtml html={c.help.html} className="text-slate-700" />
              <SiteLink
                href={c.help.action.href}
                className="shrink-0 rounded-xl bg-[#F59E0B] px-5 py-2.5 text-center font-extrabold text-slate-950 transition hover:bg-[#D97706]"
              >
                {c.help.action.label}
              </SiteLink>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
