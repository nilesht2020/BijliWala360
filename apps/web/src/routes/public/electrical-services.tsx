import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Advertisement } from '@/components/ads/advertisement';
import { usePageMeta } from '@/components/cms/blocks';
import { ELECTRICAL_CATEGORY_SLUG, ELECTRICAL_ROLES, type RoleGroup } from '@/content/electrical';

const TITLE = 'Electrical services';
const DESCRIPTION =
  'Licensed electricians, wiremen and maintenance technicians for installation, breakdowns and preventive maintenance. Daily, weekly and monthly engagements.';

/** Catalogue slug the enquiry is filed under. */
const CATEGORY_SLUG = ELECTRICAL_CATEGORY_SLUG;
const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

const ROLES = ELECTRICAL_ROLES;

const ROLE_FILTERS: { value: RoleGroup; label: string }[] = [
  { value: 'all', label: `All Roles (${ROLES.length})` },
  { value: 'core', label: 'Wiring & Panels' },
  { value: 'ops', label: 'Maintenance & Support' },
];

const HIGHLIGHTS = [
  {
    title: 'Installation & Fit-Out',
    titleClass: 'text-slate-900',
    text: 'Wiring, fittings, DB, panel & conduit work',
  },
  {
    title: 'Breakdowns & Shift Ops',
    titleClass: 'text-teal-800',
    text: 'Preventive & breakdown maintenance on shift',
  },
  {
    title: 'Daily Attendance',
    titleClass: 'text-amber-800',
    text: 'Tracked daily & approved before billing',
  },
];

const STEPS = [
  {
    title: 'Share your requirement',
    text: 'Trade, headcount, site and dates—whether you need a single day, weekly coverage, or monthly deployment.',
  },
  {
    title: 'Quotation & work order',
    text: 'We send a quotation and a work order for sign-off, usually within one working day.',
  },
  {
    title: 'Matched & deployed',
    text: 'Verified people are matched, confirmed and deployed to your site on schedule.',
  },
  {
    title: 'Daily attendance & billing',
    text: 'Attendance is tracked daily; you approve it before billing.',
  },
];

const FAQS = [
  {
    q: 'Are your electricians licensed?',
    a: 'Licences and certificates are checked during verification where the job requires them.',
  },
  { q: 'Can I hire for a single day?', a: 'Yes. Daily, weekly and monthly engagements are all supported.' },
];

const filterClass = (on: boolean) =>
  on
    ? 'rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition'
    : 'rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300';

/**
 * Electrical services landing page (approved BijliWala360 design). Shown at /electrical-services
 * (the CMS Services menu link) and /services/electrical. "Hire" buttons open the service enquiry
 * page (/service-enquiry) with Electrical and the role filled in.
 */
export default function ElectricalServicesPage() {
  usePageMeta(TITLE, DESCRIPTION);
  const navigate = useNavigate();

  const [group, setGroup] = useState<RoleGroup>('all');
  const roles = useMemo(() => ROLES.filter((r) => group === 'all' || r.group === group), [group]);

  /** Opens the separate enquiry page in its electrical form, with the role chosen. */
  function hire(roleName: string) {
    navigate(`/service-enquiry?${new URLSearchParams({ for: 'electrical', role: roleName }).toString()}`);
  }

  return (
    <div className="bg-white text-slate-900">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white pb-14 pt-10 lg:pb-16 lg:pt-14">
        <div className={container}>
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <nav
                aria-label="Breadcrumb"
                className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800"
              >
                <Link to="/services" className="hover:underline">
                  Our services
                </Link>
                <span aria-hidden="true" className="text-slate-500">
                  /
                </span>
                <span aria-current="page" className="text-slate-700">
                  Electrical services
                </span>
              </nav>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
                Electrical services
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
                Licensed electricians, wiremen and maintenance technicians for{' '}
                <strong>installation, breakdowns and preventive maintenance</strong>. Daily, weekly and
                monthly engagements supported across your sites.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => hire('Electrician')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                >
                  <span>Hire now</span>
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
                  to="/login/technician"
                  className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  Join as a technician
                </Link>
              </div>
              <ul className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {HIGHLIGHTS.map((h) => (
                  <li
                    key={h.title}
                    className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm"
                  >
                    <div className={`text-xs font-bold ${h.titleClass}`}>{h.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{h.text}</div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-5">
              <div className="relative aspect-[4/3] overflow-hidden rounded-3xl border border-slate-200 bg-slate-100 shadow-sm">
                <img
                  src="/images/hero/electrical-panel.webp"
                  alt="Electrical technician working on a distribution board and panels"
                  className="h-full w-full object-cover"
                />
                <div className="absolute bottom-3.5 left-3.5 right-3.5 rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-md backdrop-blur-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      {ROLES.length} Electrical Roles Supplied
                    </span>
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      Daily · Weekly · Monthly
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{ROLES.map((r) => r.role).join(' · ')}</p>
                </div>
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
            pageCategory={CATEGORY_SLUG}
            fallback={
              <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-amber-200/90 bg-amber-50/50 px-5 py-3.5 sm:flex-row">
                <div className="flex items-center gap-3.5">
                  <span className="shrink-0 rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Ad · Electrical Partner
                  </span>
                  <p className="text-xs font-medium text-slate-800 sm:text-sm">
                    <strong>Your brand could appear here</strong> — reach site teams hiring electricians,
                    panel technicians and wiremen.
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

      {/* Roles */}
      <section id="roles-we-supply" className="py-16 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                Electrical Trade Crew
              </span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Roles we supply
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-600">
                Select a role to prefill your site enquiry and request a quotation tailored to your headcount,
                dates, and shift schedule.
              </p>
            </div>
            <div role="group" aria-label="Filter roles" className="flex flex-wrap gap-2">
              {ROLE_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={group === f.value}
                  onClick={() => setGroup(f.value)}
                  className={filterClass(group === f.value)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {roles.map((r, i) => (
              <article
                key={r.role}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-amber-400/80 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-xs font-extrabold text-amber-900">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                      {r.badge}
                    </span>
                  </div>
                  <h3 className="mt-4 text-lg font-extrabold text-slate-900">{r.role}</h3>
                  <p className="mt-1.5 text-sm font-semibold text-teal-800">{r.scope}</p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{r.detail}</p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <span className="text-[11px] font-medium text-slate-500">Daily · Weekly · Monthly</span>
                  <button
                    type="button"
                    onClick={() => hire(r.role)}
                    className="text-xs font-bold text-amber-800 hover:text-amber-900"
                  >
                    Hire {r.role} →
                  </button>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-10 flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-center text-xs font-extrabold leading-tight text-amber-900">
                AUDIT
              </div>
              <div>
                <span className="text-xs font-semibold text-teal-800">
                  Testing, Earthing &amp; Electrical Safety
                </span>
                <h3 className="mt-1 text-base font-bold text-slate-900">
                  Need Periodic Electrical Audits, Earthing Checks or Shift Electricians?
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Pair licensed electricians and supervisors with structured daily attendance approval and
                  clear work orders.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => hire('Electrical supervisor')}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                Hire Supervisor &amp; Crew
              </button>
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

      {/* How it works */}
      <section id="how-it-works" className="border-y border-slate-200 bg-slate-50 py-16 lg:py-20">
        <div className={container}>
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-teal-800">
              Simple 4-Step Process
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              How it works
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              From sharing your electrical manpower requirement to daily attendance approval and billing.
            </p>
          </div>
          <ol className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-sm font-extrabold text-amber-900">
                  {i + 1}
                </span>
                <h3 className="mt-4 text-base font-bold text-slate-900">{s.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Questions */}
      <section id="questions" className="py-16 lg:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
            Electrical Hiring FAQs
          </span>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Questions
          </h2>
          <div className="mt-8 space-y-4">
            {FAQS.map((f) => (
              <div key={f.q} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-base font-bold text-slate-900">{f.q}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
