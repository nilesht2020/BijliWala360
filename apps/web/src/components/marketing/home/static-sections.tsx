import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BLOG_POSTS, FAQS, PARTNERS, STATS, STEPS, TESTIMONIALS } from '@/content/home';
import { cn } from '@/lib/utils';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const eyebrow = 'text-xs font-bold uppercase tracking-wider';

/* ------------------------------------------------------------------ stats strip */

export function StatsStrip() {
  return (
    <section aria-label="Platform coverage" className="border-b border-slate-200 bg-slate-50/70 py-8">
      <div className={container}>
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.value} className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <div className={cn('text-2xl font-extrabold', s.tone)}>{s.value}</div>
              <div className="mt-1 text-xs font-medium text-slate-500">{s.text}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ why choose us */

export function WhyChooseUs() {
  return (
    <section id="operational-control" className="scroll-mt-20 bg-white py-16 lg:py-24">
      <div className={container}>
        <div className="max-w-3xl">
          <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-amber-600">
            Built for operational control
          </div>
          <h2 className="mt-2 text-3xl font-extrabold leading-[1.12] tracking-tight text-slate-950 sm:text-4xl lg:text-[42px]">
            Why Businesses &amp; Facility Teams{' '}
            <span className="mt-1 inline-block bg-amber-300/80 px-2 py-0.5 text-slate-950">Choose Us</span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
            More than a directory: we connect matching, attendance verification, SLA resolution, and
            GST-compliant billing in one workflow.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-slate-50/60 p-6 shadow-sm sm:p-8 lg:col-span-7">
            <div>
              <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-sm">
                GPS &amp; Site QR Attendance
              </span>
              <h3 className="mt-4 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
                Verified On-Site Check-In, Late Tracking &amp; Daily Client Sign-Off
              </h3>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                Technicians check in at your site using GPS geofencing or your site&apos;s unique QR code.
                Companies review daily presence, confirm valid shifts, or raise attendance disputes directly
                from Daily Operations.
              </p>
            </div>
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { title: 'Present & Verified', text: 'Geofenced & timestamped', tone: 'text-emerald-700' },
                { title: 'Supervisor Logs', text: 'Tagged & auditable', tone: 'text-amber-700' },
                { title: '1-Click Billing', text: 'Only confirmed days billed', tone: 'text-slate-900' },
              ].map((c) => (
                <div key={c.title} className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className={cn('text-xs font-extrabold', c.tone)}>{c.title}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{c.text}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl bg-[#070B14] p-6 text-white shadow-xl sm:p-8 lg:col-span-5">
            <div>
              <span className="inline-flex items-center rounded-md border border-amber-400/30 bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold text-amber-400">
                Smart Geo-Matching
              </span>
              <h3 className="mt-4 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Precision Skill &amp; Radius Allocation
              </h3>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                Every candidate is scored against trade skill verification, travel radius, shift calendar,
                approved leave, and existing commitments—preventing no-shows and double bookings.
              </p>
            </div>
            <div className="mt-6 rounded-2xl border border-slate-800 bg-[#0E1525] p-4">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">Exclusion &amp; Clash Checks</span>
                <span className="font-bold text-amber-400">9 Automated Filters</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {['Distance', 'Verified Docs', 'Calendar', 'Leave', 'Shift Overlap'].map((t) => (
                  <span
                    key={t}
                    className="rounded-md border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold text-slate-200"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <FeatureCard
            tag="GST & Commercial Rigor"
            tagTone="border-emerald-200 bg-emerald-50 text-emerald-800"
            title="Indian Tax-Compliant Billing & Credit Controls"
            text="Automatic PAN & GSTIN state-code validation, intra-state CGST+SGST or IGST calculation, milestone or attendance-based invoicing, credit notes, and online/bank payment reconciliation."
          />
          <FeatureCard
            tag="Governance & Privacy"
            tagTone="border-amber-200 bg-amber-50 text-amber-800"
            title="Role-Based Team Access, SLA Support & Data Privacy"
            text="Assign Company Users to specific sites without exposing financial tabs, track complaints with live SLA countdowns, and manage personal data exports and consent from every portal header."
          />
        </div>
      </div>
    </section>
  );
}

function FeatureCard({
  tag,
  tagTone,
  title,
  text,
}: {
  tag: string;
  tagTone: string;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8">
      <span
        className={cn(
          'inline-flex items-center rounded-md border px-2.5 py-1 text-[11px] font-bold',
          tagTone,
        )}
      >
        {tag}
      </span>
      <h3 className="mt-4 text-lg font-extrabold tracking-tight text-slate-950 sm:text-xl">{title}</h3>
      <p className="mt-2.5 text-xs leading-relaxed text-slate-600 sm:text-sm">{text}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ how it works */

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 border-t border-slate-200 bg-slate-50/60 py-16 lg:py-20"
    >
      <div className={container}>
        <div className="max-w-2xl">
          <span className={cn(eyebrow, 'text-teal-800')}>Streamlined Execution</span>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            How It Works
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            From requirement submission to GPS shift attendance and GST invoicing—built for clarity across
            sites and teams.
          </p>
        </div>
        <ol className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.no} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div
                className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-xl text-sm font-extrabold',
                  s.tone,
                )}
                aria-hidden
              >
                {s.no}
              </div>
              <h3 className="mt-4 text-base font-bold text-slate-900">{s.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ partners */

export function PartnerEcosystem() {
  return (
    <section id="for-partners" className="scroll-mt-20 border-t border-slate-200 bg-white py-16 lg:py-20">
      <div className={container}>
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <span className={cn(eyebrow, 'text-amber-700')}>Partner &amp; Growth Ecosystem</span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Join as a Technician or Advertiser
            </h2>
          </div>
          <p className="max-w-md text-xs text-slate-500">
            Dedicated workflows for individual professionals and for brands reaching facility &amp; site
            decision-makers.
          </p>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {PARTNERS.map((p) => (
            <div
              key={p.title}
              {...(p.id ? { id: p.id } : {})}
              className="flex scroll-mt-20 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div>
                <span
                  className={cn('inline-flex rounded-full border px-3 py-1 text-[11px] font-bold', p.tagTone)}
                >
                  {p.tag}
                </span>
                <h3 className="mt-4 text-lg font-extrabold text-slate-900">{p.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{p.text}</p>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-700">
                  {p.points.map((pt) => (
                    <li key={pt}>• {pt}</li>
                  ))}
                </ul>
              </div>
              <Link
                to={p.href}
                className={cn(
                  'mt-6 inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-xs font-bold transition',
                  p.ctaTone,
                )}
              >
                {p.cta}
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ testimonials */

export function Testimonials() {
  return (
    <section
      id="testimonials"
      className="scroll-mt-20 border-t border-slate-200 bg-slate-50/50 py-16 lg:py-24"
    >
      <div className={container}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-amber-600">
              Trusted across field operations
            </div>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl lg:text-4xl">
              Stories From the Job Site
            </h2>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-600 sm:text-sm">
              Real feedback from facility managers deploying technical crews, business clients managing
              multi-site teams, and verified specialists.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-full border border-slate-200 bg-white px-4 py-2 shadow-sm lg:self-auto">
            <span className="text-xs font-bold tracking-tight text-amber-400" aria-hidden>
              ★★★★★
            </span>
            <span className="text-xs font-extrabold text-slate-900">4.9/5 Average Deployment Rating</span>
          </div>
        </div>
        <div className="mt-9 grid grid-cols-1 gap-6 md:grid-cols-3">
          {TESTIMONIALS.map((t) => (
            <figure
              key={t.name}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold',
                      t.tagTone,
                    )}
                  >
                    {t.tag}
                  </span>
                  <span
                    className="text-xs tracking-tight text-amber-400"
                    role="img"
                    aria-label="5 out of 5 stars"
                  >
                    ★★★★★
                  </span>
                </div>
                <blockquote className="mt-5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                  “{t.quote}”
                </blockquote>
              </div>
              <figcaption className="mt-6 flex items-end justify-between gap-2 border-t border-slate-100 pt-4">
                <div>
                  <div className="text-xs font-extrabold text-slate-950 sm:text-sm">{t.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{t.role}</div>
                </div>
                <span className="shrink-0 text-[11px] font-bold text-teal-700">{t.location}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ blog */

export function BlogPreview() {
  return (
    <section id="blog" className="scroll-mt-20 border-t border-slate-200 bg-white py-16 lg:py-20">
      <div className={container}>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className={cn(eyebrow, 'text-amber-700')}>Insights &amp; Field Playbooks</span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Recent From the Blog
            </h2>
          </div>
          <Link to="/blog" className="text-xs font-bold text-amber-700 hover:underline">
            Explore all articles →
          </Link>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          {BLOG_POSTS.map((b) => (
            <article
              key={b.title}
              className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              <div>
                <img src={b.image} alt={b.imageAlt} loading="lazy" className="h-44 w-full object-cover" />
                <div className="p-5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                    {b.category}
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-slate-900">{b.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{b.excerpt}</p>
                </div>
              </div>
              <div className="px-5 pb-5">
                <Link
                  to={b.href}
                  className="text-xs font-bold text-amber-700 hover:underline"
                  aria-label={`Read guide: ${b.title}`}
                >
                  Read guide →
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ FAQ */

export function HomeFaq() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section id="faq" className="scroll-mt-20 border-t border-slate-200 bg-white py-14 lg:py-16">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          Frequently Asked Questions
        </h2>
        <div className="mt-6 space-y-3">
          {FAQS.map((f, i) => {
            const isOpen = open === i;
            return (
              <div key={f.question} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <button
                  type="button"
                  id={`home-faq-q-${i}`}
                  aria-expanded={isOpen}
                  aria-controls={`home-faq-a-${i}`}
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-slate-900 hover:bg-slate-50"
                >
                  <span>{f.question}</span>
                  <span className="text-lg font-extrabold text-amber-600" aria-hidden>
                    {isOpen ? '−' : '+'}
                  </span>
                </button>
                <div
                  id={`home-faq-a-${i}`}
                  role="region"
                  aria-labelledby={`home-faq-q-${i}`}
                  hidden={!isOpen}
                  className="border-t border-slate-100 bg-slate-50/40 px-5 py-3.5 text-xs text-slate-600 sm:text-sm"
                >
                  {f.answer}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
