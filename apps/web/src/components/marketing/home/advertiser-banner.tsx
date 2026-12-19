import { SiteLink } from '@/components/cms/site-link';
import { useHomeText } from './home-text';

/** "Promote your electrical goods" banner: invites brands and suppliers to advertise on the platform. */
export function AdvertiserBanner() {
  const a = useHomeText().advertiserBanner;
  return (
    <section id="advertise-with-us" aria-labelledby="advertiser-banner-h" className="bg-white py-12 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 rounded-3xl bg-gradient-to-r from-slate-950 via-slate-950 to-teal-950 px-6 py-9 text-white shadow-xl sm:px-10 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl">
            <span className="inline-flex items-center rounded-full bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-400">
              {a.badge}
            </span>
            <h2
              id="advertiser-banner-h"
              className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl lg:leading-tight"
            >
              {a.title}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">{a.text}</p>
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-slate-200">
              {a.features.map((f, i) => (
                <li key={i}>
                  <span aria-hidden>✓ </span>
                  {f}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex w-full shrink-0 flex-col gap-3 sm:w-auto sm:min-w-56">
            <SiteLink
              href={a.primaryCta.href}
              className="rounded-xl bg-amber-500 px-6 py-3 text-center text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
            >
              {a.primaryCta.label}
            </SiteLink>
            <SiteLink
              href={a.secondaryCta.href}
              className="rounded-xl border border-slate-600 bg-white/5 px-6 py-3 text-center text-sm font-bold text-white transition hover:bg-white/10"
            >
              {a.secondaryCta.label}
            </SiteLink>
          </div>
        </div>
      </div>
    </section>
  );
}
