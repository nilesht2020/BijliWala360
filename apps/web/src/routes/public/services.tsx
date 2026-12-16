import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Advertisement } from '@/components/ads/advertisement';
import { usePageMeta } from '@/components/cms/blocks';
import { useActiveCity } from '@/components/marketing/city-picker';
import { categoryImage, type CategoryCardData } from '@/components/marketing/service-category-card';
import { FALLBACK_CATEGORIES } from '@/content/home';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-client';

const TITLE = 'Services';
const DESCRIPTION =
  'Browse verified technical trades and on-site manpower services: electrical, HVAC, carpentry, security and more, with shift attendance and GST billing.';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

interface ServiceDetail {
  tag: string;
  summary?: string;
  deliverables: string[];
  scope: string;
  billing: string;
}

/** Design copy for the starter catalogue; other live categories use their own description. */
const DETAILS: Record<string, ServiceDetail> = {
  electrical: {
    tag: 'Electrical · Skill Verified',
    summary:
      'Licensed electricians and technical crews for LT/HT panels, distribution boards, industrial wiring, earthing, lighting systems, and fault diagnostics.',
    deliverables: [
      'Panel & switchboard maintenance',
      'Commercial & site wiring',
      'Earthing & safety checks',
      'Shift & breakdown support',
    ],
    scope: 'Panels, wiring, fault checks, lighting & electricians',
    billing: 'Day / Hour / Month',
  },
  hvac: {
    tag: 'HVAC · Cooling & Climate',
    summary:
      'Certified HVAC technicians for split, cassette, ductable, and VRF systems, including preventive servicing, installation, gas charging, and airflow checks.',
    deliverables: [
      'AC installation & servicing',
      'VRF & commercial cooling care',
      'Refrigerant & filter checks',
      'Scheduled preventive AMC',
    ],
    scope: 'AC servicing, installation, cooling upkeep & repairs',
    billing: 'Day / Visit / Month',
  },
  carpentry: {
    tag: 'Carpentry · Fit-Out & Repair',
    summary:
      'Skilled carpenters and site teams for office/retail fit-outs, modular workstations, partitions, door hardware, shelving, and ongoing maintenance.',
    deliverables: [
      'Partitions & workstation setup',
      'Doors, locks & hardware repair',
      'Retail & site interior upkeep',
      'Single or multi-person crews',
    ],
    scope: 'Site fit-outs, partitions, fixtures & woodwork repairs',
    billing: 'Day / Milestone / Month',
  },
  security: {
    tag: 'Security · Site & Shift Ops',
    summary:
      'Shift-ready security personnel for commercial premises, sites, gates, and visitor/access monitoring with structured attendance and incident reporting.',
    deliverables: [
      'Day & night shift coverage',
      'Gate & access monitoring',
      'Site safety & patrol logs',
      'Multi-site team allocation',
    ],
    scope: 'Shift security, access control & site safety coverage',
    billing: 'Shift / Day / Month',
  },
};

const DEFAULT_DETAIL: ServiceDetail = {
  tag: 'Verified Crew',
  deliverables: [
    'Document-verified technicians',
    'Daily, weekly or monthly deployment',
    'GPS / site-code attendance',
    'Attendance-backed GST invoices',
  ],
  scope: '',
  billing: 'Day / Month',
};

const detailFor = (c: CategoryCardData): ServiceDetail & { summary: string } => {
  const d = DETAILS[c.slug] ?? DEFAULT_DETAIL;
  return { ...d, summary: d.summary ?? c.description ?? '', scope: d.scope || c.description || '—' };
};

const DEPLOYMENT_MODELS = [
  {
    tag: 'Individual Specialists',
    tagClass: 'bg-amber-100 text-amber-900',
    title: 'Verified Professionals',
    text: 'Document-verified technicians with declared skills, experience, travel radius, and working days. Ideal for targeted site roles and shift coverage.',
    bullets: [
      'Skill & document verification',
      'Radius & schedule availability checks',
      'GPS / QR check-in & leave tracking',
    ],
    primary: { label: 'Hire Professionals →', href: '/service-enquiry' },
    secondary: { label: 'Join as Pro', href: '/login/technician' },
  },
  {
    tag: 'Multi-Worker Teams',
    tagClass: 'bg-teal-100 text-teal-900',
    title: 'Site Crews',
    text: 'Several verified technicians assigned together under one work order for larger, multi-shift or multi-person site requirements.',
    bullets: ['Headcount-based allocation', 'Attendance for every crew member', 'One consolidated invoice'],
    primary: { label: 'Request Crew Quote →', href: '/service-enquiry' },
    secondary: { label: 'How it works', href: '/how-it-works' },
  },
  {
    tag: 'Contract & Billing',
    tagClass: 'bg-slate-100 text-slate-800',
    title: 'Work Orders & GST Billing',
    text: 'Every engagement runs through structured quotations, signed work orders, confirmed attendance logs, and milestone or attendance-based invoicing.',
    bullets: [
      'Per-day, per-hour, or monthly rate units',
      'CGST + SGST or IGST tax handling',
      'SLA complaint tracking & post-job ratings',
    ],
    primary: { label: 'Start an Enquiry →', href: '/service-enquiry' },
    secondary: { label: 'See Matrix', href: '#comparison' },
  },
];

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}

function AnchorLink({ href, className, children }: { href: string; className: string; children: string }) {
  if (!href.startsWith('#')) {
    return (
      <Link to={href} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a
      href={href}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        scrollToId(href.slice(1));
      }}
    >
      {children}
    </a>
  );
}

/** All services (approved BijliWala360 design), built from the live catalogue. */
export default function ServicesPage() {
  usePageMeta(TITLE, DESCRIPTION);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { city, openPicker } = useActiveCity();
  const categories = useQuery({
    queryKey: queryKeys.categories.tree(),
    queryFn: () => api.get<CategoryCardData[]>('/public/categories', { level: 1 }),
  });
  const services: CategoryCardData[] = useMemo(
    () => (categories.data?.length ? categories.data : categories.isLoading ? [] : FALLBACK_CATEGORIES),
    [categories.data, categories.isLoading],
  );

  const [active, setActive] = useState('all');
  const [query, setQuery] = useState(params.get('q') ?? '');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter((s) => {
      if (active !== 'all' && s.slug !== active) return false;
      if (!q) return true;
      const d = detailFor(s);
      return [s.name, d.summary, ...d.deliverables].some((t) => t.toLowerCase().includes(q));
    });
  }, [services, active, query]);

  function enquire(slug: string) {
    navigate(`/service-enquiry?trade=${encodeURIComponent(slug)}`);
  }

  const tabClass = (on: boolean) =>
    on
      ? 'rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition'
      : 'rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300';

  return (
    <div className="bg-white text-slate-900">
      {/* Hero */}
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white py-12 lg:py-16">
        <div className={container}>
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-900">
                Service Catalogue &amp; Trade Skills
              </div>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
                Technical Trades &amp; On-Site Manpower Services
              </h1>
              <p className="mt-3 text-base leading-relaxed text-slate-600 sm:text-lg">
                Browse verified service categories including{' '}
                <strong>Electrical, HVAC, Carpentry, and Security</strong>. Deploy single specialists or full
                site teams with radius matching, shift attendance, and GST billing.
              </p>
            </div>
            <div className="shrink-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:w-96">
              <label
                htmlFor="services-search"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                Search Trade or Scope
              </label>
              <input
                id="services-search"
                type="search"
                placeholder="e.g. Electrician, VRF, Partitions, Guard..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Active location: <strong className="text-slate-800">{city}</strong>
                </span>
                <button
                  type="button"
                  onClick={openPicker}
                  className="font-semibold text-amber-800 hover:underline"
                >
                  Change
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Sponsored banner (Admin → Advertisement Management, "Service category — top") */}
      <section aria-label="Sponsored placement" className="border-b border-slate-200 bg-white py-4">
        <div className={container}>
          <Advertisement
            placementId="AD_CATEGORY_TOP"
            fallback={
              <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-amber-200/90 bg-amber-50/50 px-5 py-3.5 sm:flex-row">
                <div className="flex items-center gap-3.5">
                  <span className="shrink-0 rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Ad · Featured Partner
                  </span>
                  <p className="text-xs font-medium text-slate-800 sm:text-sm">
                    <strong>Your brand could appear here</strong> — reach facility managers and site teams
                    browsing our services.
                  </p>
                </div>
                <Link
                  to="/advertise"
                  className="shrink-0 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                >
                  Advertise with us →
                </Link>
              </div>
            }
          />
        </div>
      </section>

      {/* Catalogue */}
      <section id="catalogue" className="py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                Starter Catalogue &amp; Custom Trades
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Available Trade Services
              </h2>
            </div>
            <div role="group" aria-label="Filter by service" className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={active === 'all'}
                onClick={() => setActive('all')}
                className={tabClass(active === 'all')}
              >
                All Services
              </button>
              {services.map((s) => (
                <button
                  key={s.slug}
                  type="button"
                  aria-pressed={active === s.slug}
                  onClick={() => setActive(s.slug)}
                  className={tabClass(active === s.slug)}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            {categories.isLoading && (
              <p className="col-span-full text-sm text-slate-500" role="status">
                Loading services…
              </p>
            )}
            {!categories.isLoading && visible.length === 0 && (
              <div className="col-span-full rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
                No services match your filter. Try another category or clear the search box.
              </div>
            )}
            {visible.map((s) => {
              const d = detailFor(s);
              const img = categoryImage(s);
              return (
                <article
                  key={s.slug}
                  className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-amber-400/80 hover:shadow-md sm:p-6"
                >
                  <div>
                    <div className="flex flex-col gap-5 sm:flex-row">
                      <div className="h-44 w-full shrink-0 overflow-hidden rounded-2xl bg-slate-100 sm:h-36 sm:w-44">
                        {img && (
                          <img src={img} alt="" loading="lazy" className="h-full w-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1">
                        <span className="inline-flex items-center rounded-full border border-amber-200/80 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          {d.tag}
                        </span>
                        <h3 className="mt-2 text-lg font-extrabold text-slate-900">
                          <Link to={`/services/${s.slug}`} className="hover:text-amber-800 hover:underline">
                            {s.name}
                          </Link>
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{d.summary}</p>
                      </div>
                    </div>
                    <ul className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-2">
                      {d.deliverables.map((item) => (
                        <li key={item} className="flex items-center gap-2 text-xs font-medium text-slate-700">
                          <span aria-hidden="true" className="font-bold text-teal-800">
                            ✓
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Radius &amp; shift matched
                    </span>
                    <button
                      type="button"
                      onClick={() => enquire(s.slug)}
                      aria-label={`Request a quote for ${s.name}`}
                      className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                    >
                      Request Quote →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mt-10 flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-center text-xs font-extrabold leading-tight text-amber-900">
                AMC
              </div>
              <div>
                <span className="text-xs font-semibold text-teal-800">
                  Facility Maintenance &amp; Multi-Trade Crews
                </span>
                <h3 className="mt-1 text-base font-bold text-slate-900">
                  Need Scheduled Preventive Maintenance or Multi-Trade Site Crews?
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Combine skilled technicians, shift coverage, and verified attendance logs under a single
                  work order.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <AnchorLink
                href="/service-enquiry"
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                Request AMC Quote
              </AnchorLink>
              <Link
                to="/advertise"
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                Book Ad Slot
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Deployment models */}
      <section id="deployment-models" className="border-y border-slate-200 bg-slate-50 py-16 lg:py-20">
        <div className={container}>
          <div className="max-w-3xl">
            <span className="text-xs font-bold uppercase tracking-wider text-teal-800">
              Flexible Fulfillment
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              How You Can Deploy Technical Talent
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Choose individual verified professionals or full site crews depending on headcount, shift
              duration, and site scope.
            </p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {DEPLOYMENT_MODELS.map((m) => (
              <div
                key={m.title}
                className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div>
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${m.tagClass}`}
                  >
                    {m.tag}
                  </span>
                  <h3 className="mt-4 text-lg font-extrabold text-slate-900">{m.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{m.text}</p>
                  <ul className="mt-4 space-y-2 text-xs text-slate-700">
                    {m.bullets.map((b) => (
                      <li key={b}>
                        <span aria-hidden="true">✓ </span>
                        {b}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                  <AnchorLink
                    href={m.primary.href}
                    className="text-xs font-bold text-amber-800 hover:underline"
                  >
                    {m.primary.label}
                  </AnchorLink>
                  <AnchorLink
                    href={m.secondary.href}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    {m.secondary.label}
                  </AnchorLink>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Comparison matrix */}
      <section id="comparison" className="scroll-mt-24 py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                Quick Reference
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Service Scope &amp; Billing Structure Overview
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Rates &amp; terms are finalized in formal quotations per site.
            </p>
          </div>
          <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 font-bold text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-3.5">
                    Service / Trade
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Typical Scope
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Billing Units
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Fulfillment
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-600">
                {services.map((s) => {
                  const d = detailFor(s);
                  return (
                    <tr key={s.slug} className="hover:bg-slate-50/70">
                      <th scope="row" className="px-4 py-3.5 font-bold text-slate-900">
                        {s.name}
                      </th>
                      <td className="px-4 py-3.5">{d.scope}</td>
                      <td className="px-4 py-3.5">{d.billing}</td>
                      <td className="px-4 py-3.5">Professionals &amp; Crews</td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => enquire(s.slug)}
                          aria-label={`Enquire about ${s.name}`}
                          className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                        >
                          Enquire
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Advertise */}
      <section id="advertise" className="border-t border-slate-200 bg-slate-50 py-14">
        <div className={container}>
          <div className="flex flex-col justify-between gap-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                Brand &amp; Product Visibility
              </span>
              <h2 className="mt-3 text-xl font-extrabold text-slate-900 sm:text-2xl">
                Reach Businesses &amp; Technical Teams Across Service Categories
              </h2>
              <p className="mt-1.5 text-xs text-slate-600 sm:text-sm">
                Run targeted campaigns across placements, select active dates &amp; states, upload desktop and
                mobile creatives, and manage GST billing through the Advertiser portal.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link
                to="/advertise"
                className="rounded-xl bg-amber-500 px-5 py-3 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
              >
                Start Advertising
              </Link>
              <AnchorLink
                href="/service-enquiry"
                className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
              >
                Request Service Quote
              </AnchorLink>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
