import { Advertisement } from '@/components/ads/advertisement';
import { SiteLink } from '@/components/cms/site-link';
import { highlight } from '@/features/cms/page-text';
import { useHomeText } from './home-text';
import { useHomeQuote } from './quote-state';

/**
 * AD_HOME_TOP: a booked campaign shows here; otherwise the design's "Featured Partner" house box,
 * which invites advertisers.
 */
export function TopSponsoredBanner() {
  const { update, goToQuote } = useHomeQuote();
  const t = useHomeText().sponsoredBar;
  return (
    <section aria-label="Sponsored placement" className="border-b border-slate-200 bg-white py-4">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Advertisement
          placementId="AD_HOME_TOP"
          fallback={
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200/90 bg-amber-50/50 sm:items-center sm:gap-4 px-5 py-3.5 sm:flex-row">
              <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3.5">
                <span className="shrink-0 rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  {t.label}
                </span>
                <p className="text-xs font-medium text-slate-800 sm:text-sm">
                  {highlight(t.text, 'font-bold')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    update({ trade: 'electrical' });
                    goToQuote();
                  }}
                  className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                >
                  {t.button}
                </button>
                <SiteLink
                  href={t.link.href}
                  className="text-[11px] font-semibold text-slate-500 underline hover:text-slate-800"
                >
                  {t.link.label}
                </SiteLink>
              </div>
            </div>
          }
        />
      </div>
    </section>
  );
}

/**
 * AD_HOME_MIDDLE: the ad an admin publishes for this placement (Admin → Advertisement Management) is
 * shown in the card under the services carousel. With nothing booked, a neutral "advertise here" box
 * invites advertisers instead.
 */
export function InFeedSponsoredCard() {
  const t = useHomeText().services.adSlot;
  return (
    <div className="mt-8">
      <Advertisement
        placementId="AD_HOME_MIDDLE"
        frame={(ad) => <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">{ad}</div>}
        fallback={
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-center text-xs font-extrabold leading-tight text-amber-800">
              AD SLOT
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  {t.label}
                </span>
                <span className="text-xs font-semibold text-teal-900">{t.title}</span>
              </div>
              <p className="mt-1 text-xs text-slate-700 sm:text-sm">{t.text}</p>
            </div>
            <SiteLink
              href={t.link.href}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-900 transition hover:border-amber-400 hover:bg-amber-50/50"
            >
              {t.link.label}
            </SiteLink>
          </div>
        }
      />
    </div>
  );
}
