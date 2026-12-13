import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { usePageMeta } from '@/components/cms/blocks';
import { usePublicAdPackages } from '@/features/advertising/api';
import { packagePriceLabel, placementName } from '@/features/advertising/components';
import { useSite } from '@/features/cms/api';
import { formatMoney } from '@/lib/format';

const TITLE = 'Advertise with us';
const DESCRIPTION =
  'Put your equipment, switchgear, pumps, HVAC systems, safety supplies or trade services in front of decision-makers, facility teams and technical crews across India.';

const SIGN_UP = '/login?as=ADVERTISER';
const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

const PREVIEWS = {
  strip: {
    label: 'Strip Banner',
    tag: 'Top Announcement / Strip Banner',
    headline: 'Heavy-Duty LT/HT Switchgear, VFD Panels & Industrial Cables',
    copy: 'Direct B2B supply for manufacturing plants, commercial campuses, and contractor crews across India.',
    target: 'Target: Electrical · Manufacturing · Pan-India',
  },
  card: {
    label: 'In-Feed Card',
    tag: 'In-Section Sponsored Card',
    headline: 'Commercial HVAC Chillers, VRF Systems & Annual Maintenance',
    copy: 'Energy-efficient cooling solutions and preventive servicing for offices, hospitals, and retail hubs.',
    target: 'Target: HVAC · Commercial & Healthcare',
  },
  sector: {
    label: 'Sector Spotlight',
    tag: 'City & Industry Takeover',
    headline: 'Industrial Pumps, Pipe Fittings & Site Safety Equipment',
    copy: 'Fast regional dispatch for plant shutdowns, utility upgrades, and active construction sites.',
    target: 'Target: Plumbing & Civil · Chennai, Mumbai, Pune',
  },
} as const;
type PreviewKey = keyof typeof PREVIEWS;

const STATS = [
  { value: '36 States', valueClass: 'text-slate-900', text: '& UTs coverage' },
  { value: '130+ Cities', valueClass: 'text-teal-800', text: 'City & hub targeting' },
  { value: 'GST Ready', valueClass: 'text-amber-800', text: 'Instant GST invoice' },
];

const STEPS = [
  {
    title: '1. Register your business',
    text: 'Sign up with your mobile number and tell us what you sell. Our team approves new advertisers.',
    icon: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  },
  {
    title: '2. Book your placements',
    text: 'Pick a package, the pages and dates for your banner, and the states and devices to reach.',
    icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  },
  {
    title: '3. Get approved and pay',
    text: 'We check every ad. Once approved, pay online and get a GST invoice straight away.',
    icon: 'M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z',
  },
  {
    title: '4. Track results',
    text: 'Your ad goes live on its start date. See views, clicks and spend in your dashboard.',
    icon: 'M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z',
  },
];

const PLACEMENTS = [
  {
    name: 'Top & Mid-Page Banners',
    tag: 'High Visibility',
    tagClass: 'bg-amber-100 text-amber-900',
    text: 'Full-width sponsored strips placed above or between core sections on trade, location, and hiring pages.',
    points: [
      'Clear "Ad" label and direct CTA link',
      'Mobile and desktop responsive layout',
      'Ideal for equipment, tools & trade brands',
    ],
    cta: 'Select Banner Placement →',
  },
  {
    name: 'In-Section Sponsored Cards',
    tag: 'Contextual',
    tagClass: 'bg-teal-100 text-teal-900',
    text: 'Dedicated spotlight cards inside service grids, industry listings, and city hub pages for targeted recall.',
    points: [
      'Aligned with active trade or city context',
      'Supports lead or enquiry routing',
      'Great for facility suppliers & service brands',
    ],
    cta: 'Select Card Placement →',
  },
  {
    name: 'City & Industry Takeovers',
    tag: 'Dedicated',
    tagClass: 'bg-slate-100 text-slate-800',
    text: 'Focused presence across specific metro hubs (such as Mumbai, Chennai, Bengaluru, Pune) or industrial sectors.',
    points: [
      'Regional or sector-specific campaign focus',
      'Custom campaign duration & reporting',
      'Suitable for launches & regional drives',
    ],
    cta: 'Select Regional Placement →',
  },
];

const PLACEMENT_OPTIONS = [...PLACEMENTS.map((p) => p.name), 'Multi-Placement Package'];
const DURATIONS = ['1 Month', '3 Months (Quarterly)', '6 Months', '12 Months (Annual)'];

const TARGETING = [
  {
    title: 'Trades & Categories',
    text: 'Reach buyers and crews across core technical categories:',
    chipClass: 'border border-amber-200/80 bg-amber-50 text-amber-950',
    chips: [
      'Electrical',
      'HVAC',
      'Security',
      'Civil & Mechanical',
      'Technical Manpower',
      'Industrial Manpower',
    ],
  },
  {
    title: 'Industry Sectors',
    text: 'Connect with organizations operating in:',
    chipClass: 'bg-slate-100 text-slate-700',
    chips: [
      'Manufacturing & Plants',
      'Commercial Offices',
      'Construction & Infra',
      'Retail & Warehousing',
      'Healthcare & Hospitality',
    ],
  },
  {
    title: 'Cities & Regions',
    text: 'Run pan-India campaigns or focus on key city hubs:',
    chipClass: 'border border-teal-200/80 bg-teal-50 text-teal-950',
    chips: ['Mumbai', 'Chennai', 'Bengaluru', 'Hyderabad', 'New Delhi', 'Pune'],
  },
];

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
  usePageMeta(TITLE, DESCRIPTION);
  const packages = usePublicAdPackages();
  const site = useSite();
  const supportEmail = site.data?.contact?.email;

  const [preview, setPreview] = useState<PreviewKey>('strip');
  const slot = PREVIEWS[preview];

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [contact, setContact] = useState('');
  const [placement, setPlacement] = useState(PLACEMENT_OPTIONS[0]!);
  const [targeting, setTargeting] = useState('Pan-India Targeting · Web & Mobile');
  const [duration, setDuration] = useState('3 Months (Quarterly)');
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
                B2B &amp; Trade Advertising
              </div>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
                Advertise on <span className="text-amber-700">BijliWala360</span>
              </h1>
              <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
                Put your equipment, switchgear, pumps, HVAC systems, safety supplies, or trade services in
                front of <strong>decision-makers, facility teams, and technical crews</strong> across India.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => scrollToId('campaign-form')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                >
                  <span>Request Media Kit &amp; Quote</span>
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
                  Start advertising
                </Link>
              </div>
              <ul className="mt-7 grid grid-cols-3 gap-3">
                {STATS.map((s) => (
                  <li
                    key={s.value}
                    className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm"
                  >
                    <div className={`text-sm font-extrabold ${s.valueClass}`}>{s.value}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{s.text}</div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-md">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Live Placement Preview
                  </span>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                    Interactive Mockup
                  </span>
                </div>
                <div
                  aria-live="polite"
                  className="mt-4 rounded-2xl border border-amber-200/90 bg-amber-50/60 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      Ad · Sponsored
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
                      Enquire Now →
                    </span>
                  </div>
                </div>
                <div
                  role="group"
                  aria-label="Preview a placement"
                  className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3"
                >
                  {(Object.keys(PREVIEWS) as PreviewKey[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={preview === k}
                      onClick={() => setPreview(k)}
                      className={`rounded-xl border px-3 py-2 text-left text-[11px] font-semibold text-slate-800 transition hover:border-amber-400 hover:bg-amber-50 ${
                        preview === k ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      {PREVIEWS[k].label}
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
                Advertiser Onboarding
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                How it works
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              From registration and creative review to live delivery and dashboard analytics.
            </p>
          </div>
          <ol className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s) => (
              <li
                key={s.title}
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
                    <path strokeLinecap="round" strokeLinejoin="round" d={s.icon} />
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
              Placement Formats
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Where Your Brand Appears
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Clean, high-visibility placements integrated across service, industry, location, and hiring
              pages.
            </p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {PLACEMENTS.map((p) => (
              <article
                key={p.name}
                className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-amber-400/80 hover:shadow-md"
              >
                <div>
                  <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${p.tagClass}`}>
                    {p.tag}
                  </span>
                  <h3 className="mt-4 text-lg font-extrabold text-slate-900">{p.name}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{p.text}</p>
                  <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
                    {p.points.map((pt) => (
                      <li key={pt}>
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
              Audience &amp; Targeting
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Target by Trade, Industry &amp; City
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Align your message with the exact trades, industries, and locations your business serves.
            </p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {TARGETING.map((t) => (
              <div key={t.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-base font-bold text-slate-900">{t.title}</h3>
                <p className="mt-1.5 text-xs text-slate-600">{t.text}</p>
                <ul className="mt-4 flex flex-wrap gap-1.5">
                  {t.chips.map((c) => (
                    <li key={c} className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${t.chipClass}`}>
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
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">Pricing</span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Packages
              </h2>
            </div>
            <p className="text-xs text-slate-500">Prices are before GST.</p>
          </div>
          {packages.isLoading ? (
            <p role="status" className="mt-8 text-sm text-slate-500">
              Loading packages…
            </p>
          ) : (packages.data ?? []).length === 0 ? (
            <p className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
              New packages are coming soon. Register now and we will let you know.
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
                      Minimum budget {formatMoney(p.minBudgetPaise)}
                    </p>
                  ) : null}
                  {p.exclusive && (
                    <p className="mt-1 text-xs font-semibold text-slate-800">
                      Exclusive: no other advertiser on your days.
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
          <Link
            to={SIGN_UP}
            className="mt-8 inline-flex items-center gap-1.5 text-sm font-bold text-amber-800 hover:text-amber-900"
          >
            Create your advertiser account <span aria-hidden="true">→</span>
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
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                Advertiser Inquiry
              </span>
              <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
                Plan Your Campaign on BijliWala360
              </h2>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                Share your business details, preferred placement, and target regions to receive a media
                proposal with GST billing details.
              </p>
            </div>
            <form
              aria-label="Campaign inquiry"
              onSubmit={onSubmit}
              className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <div>
                <label htmlFor="ad-name" className={labelClass}>
                  Your Name *
                </label>
                <input
                  id="ad-name"
                  required
                  maxLength={120}
                  autoComplete="name"
                  placeholder="e.g. Rajesh Kulkarni"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="ad-company" className={labelClass}>
                  Company / Brand Name *
                </label>
                <input
                  id="ad-company"
                  required
                  maxLength={120}
                  autoComplete="organization"
                  placeholder="e.g. Bharat Switchgear & Controls"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="ad-contact" className={labelClass}>
                  Work Email or Mobile (+91) *
                </label>
                <input
                  id="ad-contact"
                  required
                  maxLength={120}
                  placeholder="name@company.com or +91 98XXXXXXXX"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="ad-placement" className={labelClass}>
                  Preferred Placement *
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
                  Target States, Cities &amp; Devices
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
                  Campaign Dates &amp; Duration
                </label>
                <select
                  id="ad-duration"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className={fieldClass}
                >
                  {DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ad-notes" className={labelClass}>
                  What You Sell, Target Pages &amp; Notes
                </label>
                <textarea
                  id="ad-notes"
                  rows={3}
                  maxLength={2000}
                  placeholder="Tell us what you sell, preferred pages/dates, target states or devices, and desired landing URL..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div className="flex flex-col justify-between gap-4 pt-2 sm:col-span-2 sm:flex-row sm:items-center">
                <p className="text-xs text-slate-500">
                  GST-compliant invoices issued upon approval and payment.
                </p>
                <button
                  type="submit"
                  className="rounded-xl bg-amber-500 px-7 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                >
                  Submit Campaign Inquiry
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
                  Create your advertiser account →
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
