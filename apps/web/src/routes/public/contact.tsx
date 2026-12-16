import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePageMeta } from '@/components/cms/blocks';
import { quoteHandoffUrl, toE164India } from '@/components/marketing/home/quote-desk';
import { FALLBACK_TRADES, type TradeOption } from '@/components/marketing/home/quote-state';
import { useSite } from '@/features/cms/api';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-client';

const TITLE = 'Contact us';
const DESCRIPTION = 'Call, email or message BijliWala360.';

type InquiryType = 'QUOTE' | 'TECHNICIAN' | 'ADVERTISING' | 'GENERAL';

const INQUIRY_TYPES: { value: InquiryType; label: string; badge: string }[] = [
  { value: 'QUOTE', label: 'Need skilled people on site (Request a quote)', badge: 'Manpower Quotation' },
  { value: 'TECHNICIAN', label: 'Technician registration & verification', badge: 'Technician Support' },
  { value: 'ADVERTISING', label: 'Advertising & promotions', badge: 'Advertising' },
  { value: 'GENERAL', label: 'General question / support', badge: 'General Support' },
];

/** Where each non-quote enquiry type can be handled directly on the site. */
const SHORTCUTS: Partial<Record<InquiryType, { label: string; href: string }>> = {
  TECHNICIAN: { label: 'Register as a technician', href: '/login/technician' },
  ADVERTISING: { label: 'Advertise with us', href: '/advertise' },
};

const INDIAN_MOBILE = /^\+91[6-9]\d{9}$/;

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none';
const smallInputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none';
const labelClass = 'mb-1.5 block text-xs font-bold text-slate-800';
const smallLabelClass = 'mb-1 block text-[11px] font-semibold text-slate-700';

const icons = {
  phone:
    'M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z',
  chat: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z',
  mail: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  pin: 'M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z',
  clock: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
};

function ContactCard({
  icon,
  label,
  value,
  href,
  wide,
}: {
  icon: keyof typeof icons;
  label: string;
  value: string;
  href?: string;
  wide?: boolean;
}) {
  const body: ReactNode = (
    <>
      <svg
        aria-hidden="true"
        className="mt-0.5 h-5 w-5 shrink-0 text-slate-800"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        viewBox="0 0 24 24"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d={icons[icon]} />
      </svg>
      <div>
        <div className="text-xs font-medium text-slate-500">{label}</div>
        <div className="mt-0.5 break-all text-sm font-bold text-slate-900">{value}</div>
      </div>
    </>
  );
  const base = `flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm ${wide ? 'sm:col-span-2' : ''}`;
  if (!href) return <div className={base}>{body}</div>;
  const external = href.startsWith('http');
  return (
    <a
      href={href}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={`${base} transition hover:border-amber-400/90 hover:shadow`}
    >
      {body}
    </a>
  );
}

interface Sent {
  title: string;
  text: string;
  shortcut?: { label: string; href: string };
}

/** Contact page (approved BijliWala360 design). Contact details come from Admin → Website → Site settings. */
export default function ContactPage() {
  usePageMeta(TITLE, DESCRIPTION);
  const navigate = useNavigate();
  const site = useSite();
  const contact = site.data?.contact;
  const categories = useQuery({
    queryKey: queryKeys.categories.tree(),
    queryFn: () => api.get<TradeOption[]>('/public/categories', { level: 1 }),
  });
  const trades: TradeOption[] = useMemo(
    () =>
      categories.data?.length
        ? categories.data.map((c) => ({ slug: c.slug, name: c.name }))
        : FALLBACK_TRADES,
    [categories.data],
  );

  const formCard = useRef<HTMLDivElement>(null);
  const tradeSelect = useRef<HTMLSelectElement>(null);
  const [type, setType] = useState<InquiryType>('QUOTE');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [trade, setTrade] = useState('');
  const [headcount, setHeadcount] = useState('');
  const [dates, setDates] = useState('');
  const [message, setMessage] = useState('');
  const [mobileError, setMobileError] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);

  const badge = INQUIRY_TYPES.find((t) => t.value === type)!.badge;
  const isQuote = type === 'QUOTE';

  function presetQuote() {
    setType('QUOTE');
    formCard.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => tradeSelect.current?.focus(), 250);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const e164 = toE164India(mobile);
    if (!INDIAN_MOBILE.test(e164)) {
      setMobileError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setMobileError('');

    if (isQuote) {
      // The full quotation form collects the rest (site, shift, dates) and creates the enquiry.
      const notes = [dates.trim() && `Dates: ${dates.trim()}`, message.trim()].filter(Boolean).join('\n');
      navigate(
        quoteHandoffUrl({
          name,
          company: '',
          mobile: e164,
          email,
          trade,
          city,
          headcount: Number(headcount) || 0,
          notes,
        }),
      );
      return;
    }

    const shortcut = SHORTCUTS[type];
    if (contact?.email) {
      const subject = `${badge} — ${name.trim()}`;
      const body = [
        message.trim(),
        '',
        `Name: ${name.trim()}`,
        `Mobile: ${e164}`,
        `Email: ${email.trim()}`,
        `City: ${city.trim()}`,
      ].join('\n');
      window.location.href = `mailto:${contact.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      setSent({
        title: `${badge} — ready to send`,
        text: `Thank you, ${name.trim()}. Your email app has opened with your message to ${contact.email}. Press send there to reach our team.`,
        shortcut,
      });
    } else {
      setSent({
        title: `${badge}`,
        text: contact?.phone
          ? `Thank you, ${name.trim()}. Please call us on ${contact.phone} and our team will help you.`
          : `Thank you, ${name.trim()}. Please use the options on this page to reach our team.`,
        shortcut,
      });
    }
  }

  const cards = contact
    ? [
        contact.phone && {
          icon: 'phone' as const,
          label: 'Phone',
          value: contact.phone,
          href: `tel:${contact.phone.replace(/\s+/g, '')}`,
        },
        contact.whatsapp && {
          icon: 'chat' as const,
          label: 'WhatsApp',
          value: contact.whatsapp,
          href: `https://wa.me/${contact.whatsapp.replace(/\D/g, '')}`,
        },
        contact.email && {
          icon: 'mail' as const,
          label: 'Email',
          value: contact.email,
          href: `mailto:${contact.email}`,
        },
        contact.address && { icon: 'pin' as const, label: 'Address', value: contact.address },
        contact.hours && { icon: 'clock' as const, label: 'Hours', value: contact.hours },
      ].filter((c): c is Exclude<typeof c, '' | undefined> => Boolean(c))
    : [];

  return (
    <section className="bg-gradient-to-b from-slate-50 via-white to-slate-50/60 py-12 text-slate-900 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-900">
            Get in Touch
          </div>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Contact us
          </h1>
          <p className="mt-2 text-base text-slate-600 sm:text-lg">
            We are here to help businesses, technicians and advertisers.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
              <span className="inline-flex rounded-full border border-teal-200/80 bg-teal-50 px-3 py-0.5 text-[11px] font-bold text-teal-900">
                On-Site Manpower
              </span>
              <h2 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900">
                Need skilled people on site?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Tell us the trade, headcount and dates. Our team sends a quotation, usually within one working
                day.
              </p>
              <button
                type="button"
                onClick={presetQuote}
                className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
              >
                <span>Request a quote</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>

            {cards.length > 0 && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {cards.map((c, i) => (
                  <ContactCard key={c.label} {...c} wide={i === cards.length - 1 && cards.length % 2 === 1} />
                ))}
              </div>
            )}
          </div>

          <div
            ref={formCard}
            id="contact-form-card"
            className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">Send a message</h2>
                <p className="text-xs text-slate-500">
                  Fill out the details below and our team will respond promptly.
                </p>
              </div>
              <span className="rounded-full border border-amber-200/80 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-900">
                {badge}
              </span>
            </div>

            <form aria-label="Contact form" onSubmit={onSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="contact-type" className={labelClass}>
                  Inquiry Type *
                </label>
                <select
                  id="contact-type"
                  required
                  value={type}
                  onChange={(e) => {
                    setType(e.target.value as InquiryType);
                    setSent(null);
                  }}
                  className={`${inputClass} font-medium`}
                >
                  {INQUIRY_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-name" className={labelClass}>
                    Full Name *
                  </label>
                  <input
                    id="contact-name"
                    required
                    maxLength={120}
                    autoComplete="name"
                    placeholder="Enter your name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="contact-mobile" className={labelClass}>
                    Mobile Number *
                  </label>
                  <div className="flex overflow-hidden rounded-xl border border-slate-300 bg-white transition focus-within:border-slate-900 focus-within:ring-1 focus-within:ring-slate-900">
                    <span className="inline-flex select-none items-center border-r border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-700">
                      +91
                    </span>
                    <input
                      id="contact-mobile"
                      type="tel"
                      required
                      inputMode="numeric"
                      autoComplete="tel-national"
                      placeholder="98765 43210"
                      value={mobile}
                      aria-invalid={Boolean(mobileError)}
                      aria-describedby={mobileError ? 'contact-mobile-error' : undefined}
                      onChange={(e) => setMobile(e.target.value)}
                      className="w-full bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none"
                    />
                  </div>
                  {mobileError && (
                    <p id="contact-mobile-error" className="mt-1 text-xs font-medium text-red-700">
                      {mobileError}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="contact-email" className={labelClass}>
                    Email Address *
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    maxLength={254}
                    autoComplete="email"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="contact-city" className={labelClass}>
                    City / Site Location *
                  </label>
                  <input
                    id="contact-city"
                    required
                    maxLength={120}
                    placeholder="e.g. Mumbai, Pune, Chennai"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              {isQuote && (
                <fieldset className="space-y-3 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4">
                  <legend className="sr-only">Site quotation details</legend>
                  <p className="text-xs font-bold text-slate-900">Site Quotation Details (Optional)</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor="contact-trade" className={smallLabelClass}>
                        Trade
                      </label>
                      <select
                        id="contact-trade"
                        ref={tradeSelect}
                        value={trade}
                        onChange={(e) => setTrade(e.target.value)}
                        className={smallInputClass}
                      >
                        <option value="">Choose a trade</option>
                        {trades.map((t) => (
                          <option key={t.slug} value={t.slug}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="contact-headcount" className={smallLabelClass}>
                        Headcount
                      </label>
                      <input
                        id="contact-headcount"
                        type="number"
                        min={1}
                        max={500}
                        placeholder="e.g. 10"
                        value={headcount}
                        onChange={(e) => setHeadcount(e.target.value)}
                        className={smallInputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-dates" className={smallLabelClass}>
                        Start Date / Dates
                      </label>
                      <input
                        id="contact-dates"
                        maxLength={80}
                        placeholder="e.g. 15 Dec - 30 Dec"
                        value={dates}
                        onChange={(e) => setDates(e.target.value)}
                        className={smallInputClass}
                      />
                    </div>
                  </div>
                </fieldset>
              )}

              <div>
                <label htmlFor="contact-message" className={labelClass}>
                  Message / Requirement *
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  required
                  maxLength={2000}
                  placeholder="Share your trade requirements, headcount, dates, or how we can help..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div className="flex flex-col justify-between gap-3 pt-1 sm:flex-row sm:items-center">
                <span className="text-xs text-slate-500">
                  {isQuote
                    ? 'Next, confirm your site details. Quotations are typically sent within one working day.'
                    : 'Our team usually replies within one working day.'}
                </span>
                <button
                  type="submit"
                  className="rounded-xl bg-slate-900 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800"
                >
                  {isQuote ? 'Continue to quotation' : 'Send message'}
                </button>
              </div>
            </form>

            {sent && (
              <div
                role="status"
                className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 sm:text-sm"
              >
                <div className="font-bold">{sent.title}</div>
                <p className="mt-1 text-xs text-emerald-900">{sent.text}</p>
                {sent.shortcut && (
                  <Link
                    to={sent.shortcut.href}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-emerald-900 underline"
                  >
                    {sent.shortcut.label} →
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
