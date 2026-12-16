import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePageMeta } from '@/components/cms/blocks';

const TITLE = 'How It Works';
const DESCRIPTION =
  'How BijliWala360 deploys verified manpower and field teams, from enquiry and work order to GPS attendance, GST billing and payroll.';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

type Track = 'client' | 'provider';

interface Step {
  num: string;
  tag: string;
  title: string;
  desc: string;
  bullets: string[];
}

const TRACKS: Record<Track, { pill: string; badge: string; heading: string; steps: Step[] }> = {
  client: {
    pill: '1. Hiring Businesses & Clients',
    badge: 'Client & Enterprise Workflow',
    heading: 'Four Stages from Site Requirement to GST Invoice',
    steps: [
      {
        num: '01',
        tag: 'Enquiry & Estimation',
        title: 'Share Trade, Location & Headcount Requirement',
        desc: 'Submit your required skill trade (Electrical, HVAC, Carpentry, Civil/Mechanical, or Industrial/Technical manpower), site PIN code or city, shift count, and expected duration.',
        bullets: [
          'Specify single-visit service or multi-day / monthly site deployment',
          'Receive a structured quotation with transparent shift rates and GST',
          'Track enquiry status directly through your client workflow',
        ],
      },
      {
        num: '02',
        tag: 'Work Order & Assignment',
        title: 'Approve Work Order & Mobilize Verified Crew',
        desc: 'Once the quotation is approved, a digital work order is issued and matched to verified technicians operating within your site radius.',
        bullets: [
          'Clear scope, shift timing, and site assignment details',
          'Supports individual specialists or multi-worker crews',
          'Escalation and site-support visibility from day one',
        ],
      },
      {
        num: '03',
        tag: 'Attendance & Field Ops',
        title: 'Monitor Daily Shift Check-Ins & Site Progress',
        desc: 'Technicians and crew members log shift attendance via mobile GPS / site check-in so supervisors can verify presence, leave requests, and field updates cleanly.',
        bullets: [
          'Location-aware check-in and shift records',
          'Streamlined approval of working days prior to billing',
          'Dedicated channels for site adjustments or complaints',
        ],
      },
      {
        num: '04',
        tag: 'Invoicing & Ledger',
        title: 'Receive Attendance-Linked GST Invoices & Track Payments',
        desc: 'Approved attendance feeds into itemized invoices with applicable CGST/SGST or IGST, giving finance teams clear visibility into receivables and payment history.',
        bullets: [
          'Attendance-backed invoice generation',
          'Clear tracking of paid, pending, and offline payment verifications',
          'Audit-ready records for recurring facility contracts',
        ],
      },
    ],
  },
  provider: {
    pill: '2. Technicians & Professionals',
    badge: 'Technician & Professional Workflow',
    heading: 'Four Stages from Onboarding to Shift Payouts',
    steps: [
      {
        num: '01',
        tag: 'Registration',
        title: 'Sign Up as a Technical Professional',
        desc: 'Create your professional account, choose the trades you work in, and select your registration tier.',
        bullets: [
          'Select primary trades, service cities, and travel radius',
          'Add your skills, experience and certifications in one place',
          'Transparent registration fee and onboarding status tracking',
        ],
      },
      {
        num: '02',
        tag: 'Verification',
        title: 'Complete Document Review & Activate BWE ID',
        desc: 'Upload identity, trade, and compliance documents for operations verification. Once approved, your profile and BWE ID are ready for nearby allocations.',
        bullets: [
          'Clear status updates if any document needs re-upload',
          'Verified profile badge builds client trust on site',
          'Eligibility for radius-matched job offers and work orders',
        ],
      },
      {
        num: '03',
        tag: 'Active Shifts',
        title: 'Accept Assignments & Mark Shift Attendance',
        desc: 'Review assigned job and work-order details, report on schedule, and record shift attendance accurately through your portal.',
        bullets: [
          'Clear shift timings, site locations, and reporting rules',
          'Simple leave requests and attendance log visibility',
          'Direct coordination for multi-day or recurring deployments',
        ],
      },
      {
        num: '04',
        tag: 'Payroll & Records',
        title: 'Track Approved Days, Payroll & Payslips',
        desc: 'Approved shift records flow into payroll runs so technicians have clear visibility into payout cycles and downloadable payslips.',
        bullets: [
          'Transparent mapping between approved attendance and payouts',
          'Access to historical payslips and assignment records',
          'Support for resolving attendance or payout queries quickly',
        ],
      },
    ],
  },
};

const SAFEGUARDS = [
  {
    code: 'KYC',
    codeClass: 'bg-amber-100 text-amber-900',
    title: 'Document & Identity Verification',
    text: 'Registrations and uploaded credentials are reviewed before activation so clients work with vetted personnel.',
  },
  {
    code: 'GPS',
    codeClass: 'bg-teal-100 text-teal-900',
    title: 'Location & Shift Attendance',
    text: 'Daily check-ins, site codes, leave logs, and work-order updates stay tied to each shift for accurate billing and payroll runs.',
  },
  {
    code: 'GST',
    codeClass: 'bg-slate-900 text-amber-400',
    title: 'Work Orders & GST Invoicing',
    text: 'Approved quotations convert into structured work orders with attendance-backed invoices, receivables tracking, and clear payment records.',
  },
];

const FAQS = [
  {
    q: 'Can we hire both individual technicians and larger crews?',
    a: 'Yes. You can request single specialists for focused tasks or larger multi-worker teams for ongoing commercial, industrial, or facility operations.',
  },
  {
    q: 'How are technicians verified before deployment?',
    a: 'Registrations and uploaded documents go through verification checks before activation so clients receive vetted field personnel.',
  },
  {
    q: 'How does shift attendance connect to billing and payroll?',
    a: 'Shift check-ins and attendance records are reviewed and approved against active work orders, forming the basis for client invoicing and payout processing.',
  },
  {
    q: 'Do you support GST-compliant billing across states?',
    a: 'Yes. Work orders and invoices are structured for GST-compliant billing across India’s states and union territories.',
  },
];

function scrollToStep(num: string) {
  document.getElementById(`step-${num}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}

/** How It Works page (approved BijliWala360 design). */
export default function HowItWorksPage() {
  usePageMeta(TITLE, DESCRIPTION);
  const [track, setTrack] = useState<Track>('client');
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const data = TRACKS[track];

  return (
    <div className="bg-white text-slate-900">
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white py-12 lg:py-16">
        <div className={container}>
          <div className="max-w-3xl">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3.5 py-1.5 text-xs font-bold text-teal-900">
              <span>Transparent Field Execution</span>
              <span aria-hidden="true">·</span>
              <span>From Enquiry to GST Billing &amp; Payroll</span>
            </div>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
              How BijliWala360 Deploys Verified Manpower &amp; Field Teams
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
              Whether you are mobilizing technical crews for commercial sites or onboarding as a verified
              technician, every step is tracked with digital work orders, GPS check-ins, and clear billing.
            </p>
            <div
              role="group"
              aria-label="Choose a workflow"
              className="mt-7 inline-flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1.5"
            >
              {(Object.keys(TRACKS) as Track[]).map((t) => {
                const active = t === track;
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTrack(t)}
                    className={
                      active
                        ? `rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm transition sm:text-sm ${t === 'client' ? 'bg-slate-900' : 'bg-teal-800'}`
                        : 'rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:text-slate-950 sm:text-sm'
                    }
                  >
                    {TRACKS[t].pill}
                  </button>
                );
              })}
            </div>
          </div>

          <nav aria-label="Steps" className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {data.steps.map((s) => (
              <a
                key={s.num}
                href={`#step-${s.num}`}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToStep(s.num);
                }}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 transition hover:border-amber-400 hover:bg-amber-50/30"
              >
                <span className="block text-[11px] font-extrabold text-amber-800">STEP {s.num}</span>
                <span className="mt-0.5 line-clamp-1 block text-xs font-bold text-slate-900">{s.title}</span>
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className="py-14 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">{data.badge}</span>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {data.heading}
              </h2>
            </div>
            <Link
              to={track === 'client' ? '/#quote-section' : '/login/technician'}
              className="inline-flex items-center gap-2 self-start rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 sm:self-auto"
            >
              <span>Start With Step 01</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="mt-8 space-y-6">
            {data.steps.map((s) => (
              <div
                key={`${track}-${s.num}`}
                id={`step-${s.num}`}
                className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-slate-300 sm:p-8"
              >
                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-sm font-extrabold text-amber-400">
                        {s.num}
                      </span>
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                        {s.tag}
                      </span>
                    </div>
                    <h3 className="mt-4 text-xl font-extrabold text-slate-900">{s.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-5 lg:col-span-5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Key Highlights
                    </h4>
                    <ul className="mt-3 space-y-2.5 text-xs font-medium text-slate-700">
                      {s.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2.5">
                          <span aria-hidden="true" className="mt-0.5 font-bold text-teal-800">
                            ✓
                          </span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-slate-200 bg-slate-50/80 py-14 lg:py-20">
        <div className={container}>
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-teal-800">
              Operational Safeguards
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Built-In Controls Across Every Site &amp; Shift
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Standardized checks keep site deployment predictable for facility teams and fair for
              technicians.
            </p>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {SAFEGUARDS.map((g) => (
              <div key={g.code} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl text-sm font-extrabold ${g.codeClass}`}
                >
                  {g.code}
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{g.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{g.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="faqs" className="py-14 lg:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-800">Quick Answers</span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Frequently Asked Questions
            </h2>
          </div>
          <div className="mt-8 space-y-3">
            {FAQS.map((f, i) => {
              const isOpen = openFaq === i;
              return (
                <div key={f.q} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <button
                    type="button"
                    id={`hiw-faq-q-${i}`}
                    aria-expanded={isOpen}
                    aria-controls={`hiw-faq-a-${i}`}
                    onClick={() => setOpenFaq(isOpen ? null : i)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-slate-900 transition hover:bg-slate-50"
                  >
                    <span>{f.q}</span>
                    <span aria-hidden="true" className="text-base font-extrabold text-slate-500">
                      {isOpen ? '−' : '+'}
                    </span>
                  </button>
                  <div
                    id={`hiw-faq-a-${i}`}
                    role="region"
                    aria-labelledby={`hiw-faq-q-${i}`}
                    hidden={!isOpen}
                    className="border-t border-slate-100 bg-slate-50/50 px-5 py-4 text-xs leading-relaxed text-slate-600 sm:text-sm"
                  >
                    {f.a}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-10 flex flex-col justify-between gap-5 rounded-3xl border border-slate-200 bg-slate-900 p-6 text-white sm:flex-row sm:items-center sm:p-8">
            <div>
              <h3 className="text-lg font-extrabold text-white">
                Ready to deploy crew or join as a technician?
              </h3>
              <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                Request a site quotation or connect with our operations desk for onboarding assistance.
              </p>
            </div>
            <Link
              to="/#quote-section"
              className="shrink-0 rounded-xl bg-amber-500 px-5 py-3 text-center text-xs font-bold text-slate-950 transition hover:bg-amber-400 sm:text-sm"
            >
              Request Quotation →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
