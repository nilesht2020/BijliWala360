import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ADVERTISE_DEFAULT } from '@/content/site/pages/advertise';
import { usePublicAdPackages } from '@/features/advertising/api';
import { packagePriceLabel, placementName } from '@/features/advertising/components';
import { useSite } from '@/features/cms/api';
import { DesignedPageSkeleton, highlight, usePageText } from '@/features/cms/page-text';
import { formatMoney } from '@/lib/format';

const SIGN_UP = '/login?as=ADVERTISER';
const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

type AdvertiseText = typeof ADVERTISE_DEFAULT;

const STEP_ICONS: Record<string, string> = {
  register:
    'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  book: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  pay: 'M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z',
  track: 'M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z',
};

const statTone: Record<string, string> = {
  dark: 'text-slate-900',
  teal: 'text-teal-800',
  amber: 'text-amber-800',
  slate: 'text-slate-700',
};
const tagTone: Record<string, string> = {
  amber: 'bg-amber-100 text-amber-900',
  teal: 'bg-teal-100 text-teal-900',
  slate: 'bg-slate-100 text-slate-800',
  dark: 'bg-slate-900 text-amber-400',
};
const chipTone: Record<string, string> = {
  amber: 'border border-amber-200/80 bg-amber-50 text-amber-950',
  slate: 'bg-slate-100 text-slate-700',
  teal: 'border border-teal-200/80 bg-teal-50 text-teal-950',
  dark: 'bg-slate-900 text-white',
};

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none';
const labelClass = 'mb-1 block text-xs font-semibold text-slate-700';

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}

/**
 * "Advertise with us" (approved BijliWala360 design; requirement document §10, FR-ADV-01): how it works,
 * placement formats, targeting, the live package price list and a campaign inquiry. Advertisers book
 * and pay in the advertiser portal after signing up.
 */
export default function AdvertisePage() {
  const t = usePageText('advertise', ADVERTISE_DEFAULT);
  if (!t) return <DesignedPageSkeleton />;
  return <AdvertiseView t={t} />;
}

function AdvertiseView({ t }: { t: AdvertiseText }) {
  const f = t.form;
  const PREVIEWS = t.preview.slots;
  const PLACEMENT_OPTIONS = [...t.placements.items.map((p) => p.name), t.placements.extraOption].filter(
    Boolean,
  );
  const packages = usePublicAdPackages();
  const site = useSite();
  const supportEmail = site.data?.contact?.email;

  const [preview, setPreview] = useState(0);
  const slot = PREVIEWS[preview] ?? PREVIEWS[0] ?? { label: '', tag: '', headline: '', copy: '', target: '' };

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [contact, setContact] = useState('');
  const [placement, setPlacement] = useState(PLACEMENT_OPTIONS[0] ?? '');
  const [targeting, setTargeting] = useState(f.defaultTargeting);
  const [duration, setDuration] = useState(f.defaultDuration || (f.durations[0] ?? ''));
  const [notes, setNotes] = useState('');
  const [sent, setSent] = useState<string | null>(null);

  function choosePlacement(value: string) {
    setPlacement(value);
    scrollToId('campaign-form');
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (supportEmail) {
      const subject = `Advertising inquiry — ${company.trim()}`;
      const body = [
        `Name: ${name.trim()}`,
        `Company / brand: ${company.trim()}`,
        `Contact: ${contact.trim()}`,
        `Preferred placement: ${placement}`,
        `Targeting: ${targeting.trim()}`,
        `Duration: ${duration}`,
        '',
        notes.trim(),
      ].join('\n');
      window.location.href = `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      setSent(
        `Thank you (${company.trim()}). Your email app has opened with your inquiry for ${placement} to ${supportEmail}. Press send there and our team will share a media proposal.`,
      );
    } else {
      setSent(
        `Thank you (${company.trim()}). Create your advertiser account to choose a package, book ${placement} and see prices before you pay.`,
      );
    }
  }

  return (
    <div className="bg-white text-slate-900">
      {/* Hero */}
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white pb-14 pt-10 lg:pb-16 lg:pt-14">
        <div className={container}>
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-900">
                {t.hero.badge}
              </div>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
                {highlight(t.hero.title, 'text-amber-700')}
              </h1>
              <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
                {highlight(t.hero.lead, 'font-bold')}
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => scrollToId('campaign-form')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                >
                  <span>{t.hero.formButton}</span>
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
                </button>
                <Link
                  to={SIGN_UP}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  {t.hero.signUpLabel}
                </Link>
              </div>
              <ul className="mt-7 grid grid-cols-3 gap-3">
                {t.hero.stats.map((s, i) => (
                  <li key={i} className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
                    <div className={`text-sm font-extrabold ${statTone[s.tone] ?? statTone.dark}`}>
                      {s.value}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{s.text}</div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-md">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {t.preview.title}
                  </span>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                    {t.preview.badge}
                  </span>
                </div>
                <div
                  aria-live="polite"
                  className="mt-4 rounded-2xl border border-amber-200/90 bg-amber-50/60 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      {t.preview.adLabel}
                    </span>
                    <span className="text-[11px] font-semibold text-teal-800">{slot.tag}</span>
                  </div>
                  <p className="mt-2.5 text-base font-extrabold text-slate-900">{slot.headline}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{slot.copy}</p>
                  <div className="mt-3.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-500">{slot.target}</span>
                    <span
                      aria-hidden="true"
                      className="rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950"
                    >
                      {t.preview.enquireLabel}
                    </span>
                  </div>
                </div>
                <div
                  role="group"
                  aria-label="Preview a placement"
                  className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3"
                >
                  {PREVIEWS.map((p, k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={preview === k}
                      onClick={() => setPreview(k)}
                      className={`rounded-xl border px-3 py-2 text-left text-[11px] font-semibold text-slate-800 transition hover:border-amber-400 hover:bg-amber-50 ${
                        preview === k ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-b border-slate-200/80 bg-white py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                {t.steps.eyebrow}
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {t.steps.title}
              </h2>
            </div>
            <p className="text-xs text-slate-500">{t.steps.intro}</p>
          </div>
          <ol className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {t.steps.items.map((s, i) => (
              <li
                key={i}
                className="flex flex-col rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm transition hover:border-amber-400/80 hover:shadow-md"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100/85 text-amber-950 ring-1 ring-amber-200/70">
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
                      d={STEP_ICONS[s.icon] ?? STEP_ICONS.register}
                    />
                  </svg>
                </div>
                <h3 className="mt-5 text-base font-extrabold tracking-tight text-slate-900">{s.title}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Placement formats */}
      <section id="placements" className="py-16 lg:py-20">
        <div className={container}>
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
              {t.placements.eyebrow}
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {t.placements.title}
            </h2>
            <p className="mt-2 text-sm text-slate-600">{t.placements.intro}</p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {t.placements.items.map((p, i) => (
              <article
                key={i}
                className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-amber-400/80 hover:shadow-md"
              >
                <div>
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-bold ${tagTone[p.tone] ?? tagTone.slate}`}
                  >
                    {p.tag}
                  </span>
                  <h3 className="mt-4 text-lg font-extrabold text-slate-900">{p.name}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{p.text}</p>
                  <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
                    {p.points.map((pt, j) => (
                      <li key={j}>
                        <span aria-hidden="true">• </span>
                        {pt}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-6 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => choosePlacement(p.name)}
                    className="text-xs font-bold text-amber-800 hover:text-amber-900"
                  >
                    {p.cta}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Targeting */}
      <section id="targeting" className="border-y border-slate-200 bg-slate-50 py-16 lg:py-20">
        <div className={container}>
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-teal-800">
              {t.targeting.eyebrow}
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {t.targeting.title}
            </h2>
            <p className="mt-2 text-sm text-slate-600">{t.targeting.intro}</p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {t.targeting.groups.map((g, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-base font-bold text-slate-900">{g.title}</h3>
                <p className="mt-1.5 text-xs text-slate-600">{g.text}</p>
                <ul className="mt-4 flex flex-wrap gap-1.5">
                  {g.chips.map((c, j) => (
                    <li
                      key={j}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${chipTone[g.tone] ?? chipTone.slate}`}
                    >
                      {c}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live packages (Admin → Advertisement Management → Packages) */}
      <section id="packages" className="py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                {t.packages.eyebrow}
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {t.packages.title}
              </h2>
            </div>
            <p className="text-xs text-slate-500">{t.packages.note}</p>
          </div>
          {packages.isLoading ? (
            <p role="status" className="mt-8 text-sm text-slate-500">
              {t.packages.loading}
            </p>
          ) : (packages.data ?? []).length === 0 ? (
            <p className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
              {t.packages.empty}
            </p>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {packages.data!.map((p) => (
                <article
                  key={p.id}
                  className="flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <h3 className="text-lg font-extrabold text-slate-900">{p.name}</h3>
                  <p className="mt-1 text-base font-bold text-amber-800">{packagePriceLabel(p)}</p>
                  {p.description && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{p.description}</p>
                  )}
                  <p className="mt-3 text-xs text-slate-500">
                    {p.placementIds.map(placementName).join(' · ')}
                  </p>
                  {p.minBudgetPaise ? (
                    <p className="mt-1 text-xs text-slate-500">
                      {t.packages.minBudgetLabel} {formatMoney(p.minBudgetPaise)}
                    </p>
                  ) : null}
                  {p.exclusive && (
                    <p className="mt-1 text-xs font-semibold text-slate-800">{t.packages.exclusiveNote}</p>
                  )}
                </article>
              ))}
            </div>
          )}
          <Link
            to={SIGN_UP}
            className="mt-8 inline-flex items-center gap-1.5 text-sm font-bold text-amber-800 hover:text-amber-900"
          >
            {t.packages.signUpLabel} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      {/* Campaign inquiry */}
      <section
        id="campaign-form"
        className="scroll-mt-24 border-t border-slate-200 bg-slate-50 py-16 lg:py-20"
      >
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-md sm:p-10">
            <div className="border-b border-slate-100 pb-5">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">{f.eyebrow}</span>
              <h2 className="mt-1 text-2xl font-extrabold text-slate-900">{f.title}</h2>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">{f.intro}</p>
            </div>
            <form
              aria-label="Campaign inquiry"
              onSubmit={onSubmit}
              className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <div>
                <label htmlFor="ad-name" className={labelClass}>
                  {f.nameLabel}
                </label>
                <input
                  id="ad-name"
                  required
                  maxLength={120}
                  autoComplete="name"
                  placeholder={f.namePlaceholder}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="ad-company" className={labelClass}>
                  {f.companyLabel}
                </label>
                <input
                  id="ad-company"
                  required
                  maxLength={120}
                  autoComplete="organization"
                  placeholder={f.companyPlaceholder}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="ad-contact" className={labelClass}>
                  {f.contactLabel}
                </label>
                <input
                  id="ad-contact"
                  required
                  maxLength={120}
                  placeholder={f.contactPlaceholder}
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="ad-placement" className={labelClass}>
                  {f.placementLabel}
                </label>
                <select
                  id="ad-placement"
                  value={placement}
                  onChange={(e) => setPlacement(e.target.value)}
                  className={fieldClass}
                >
                  {PLACEMENT_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ad-targeting" className={labelClass}>
                  {f.targetingLabel}
                </label>
                <input
                  id="ad-targeting"
                  maxLength={200}
                  value={targeting}
                  onChange={(e) => setTargeting(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="ad-duration" className={labelClass}>
                  {f.durationLabel}
                </label>
                <select
                  id="ad-duration"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className={fieldClass}
                >
                  {f.durations.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ad-notes" className={labelClass}>
                  {f.notesLabel}
                </label>
                <textarea
                  id="ad-notes"
                  rows={3}
                  maxLength={2000}
                  placeholder={f.notesPlaceholder}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div className="flex flex-col justify-between gap-4 pt-2 sm:col-span-2 sm:flex-row sm:items-center">
                <p className="text-xs text-slate-500">{f.note}</p>
                <button
                  type="submit"
                  className="rounded-xl bg-amber-500 px-7 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                >
                  {f.button}
                </button>
              </div>
            </form>
            {sent && (
              <div
                role="status"
                className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950"
              >
                <div className="font-bold">Campaign Inquiry Ready</div>
                <p className="mt-1 text-xs text-emerald-900">{sent}</p>
                <Link to={SIGN_UP} className="mt-2 inline-flex text-xs font-bold text-emerald-900 underline">
                  {f.signUpLabel}
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
