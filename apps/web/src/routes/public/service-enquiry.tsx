import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { usePageMeta } from '@/components/cms/blocks';
import { useActiveCity } from '@/components/marketing/city-picker';
import { quoteHandoffUrl, toE164India } from '@/components/marketing/home/quote-desk';
import type { CategoryCardData } from '@/components/marketing/service-category-card';
import { ELECTRICAL_CATEGORY_SLUG, ELECTRICAL_ROLES, ENGAGEMENT_DURATIONS } from '@/content/electrical';
import { FALLBACK_CATEGORIES } from '@/content/home';
import { INDUSTRIES } from '@/content/industries';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-client';

const INDIAN_MOBILE = /^\+91[6-9]\d{9}$/;
const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none';
const labelClass = 'mb-1 block text-xs font-semibold text-slate-700';

/** Which page sent the visitor here (`?for=`); it decides the heading, fields and wording. */
type Variant = 'service' | 'industry' | 'electrical';

interface VariantCopy {
  title: string;
  description: string;
  eyebrow: string;
  heading: string;
  intro?: string;
  back: { label: string; href: string };
  namePlaceholder: string;
  locationLabel: string;
  headcountLabel: string;
  defaultHeadcount: string;
  notesLabel: string;
  notesPlaceholder: string;
  submit: string;
}

const COPY: Record<Variant, VariantCopy> = {
  service: {
    title: 'Request a Quote for Your Site',
    description:
      'Tell us the trade, site location, headcount and start date to get a quotation for verified technical manpower.',
    eyebrow: 'Service Enquiry',
    heading: 'Request a Quote for Your Site',
    back: { label: 'All services', href: '/services' },
    namePlaceholder: 'e.g. Metro Commercial Sites',
    locationLabel: 'Site Location / City & PIN *',
    headcountLabel: 'People Needed',
    defaultHeadcount: '2',
    notesLabel: 'Shift Timings, Working Days & Work Scope',
    notesPlaceholder: 'Share shift hours, working days, or specific technical skills required...',
    submit: 'Continue to Quotation →',
  },
  industry: {
    title: 'Industry Quote Request',
    description: 'Share your sector, trade roles, headcount and site location to get a quotation.',
    eyebrow: 'Industry Quote Request',
    heading: 'Need Technical Manpower for Your Industry?',
    intro: 'Share your sector, trade roles, headcount, and site location to get started.',
    back: { label: 'All industries', href: '/industries' },
    namePlaceholder: 'e.g. Western Industrial & Facilities',
    locationLabel: 'Site City / PIN *',
    headcountLabel: 'Estimated Headcount',
    defaultHeadcount: '4',
    notesLabel: 'Required Trades & Shift Details',
    notesPlaceholder: 'e.g. Electricians, panel technicians, plumbers, HVAC or shift support...',
    submit: 'Submit Industry Quote Request',
  },
  electrical: {
    title: 'Electrical Manpower Enquiry',
    description: 'Tell us the electrical role, headcount and dates to get a quotation.',
    eyebrow: 'Electrical Manpower Enquiry',
    heading: 'Need skilled people on site?',
    intro:
      'Tell us the trade, headcount and dates. Our team sends a quotation, usually within one working day.',
    back: { label: 'Electrical services', href: '/electrical-services' },
    namePlaceholder: 'e.g. Bharat Electrical & Infra',
    locationLabel: 'Site Location *',
    headcountLabel: 'Headcount Needed *',
    defaultHeadcount: '2',
    notesLabel: 'Site Scope, Shift Timings or Licence Requirements',
    notesPlaceholder: 'Mention LT/MCC panel details, shift hours, working days, or licence requirements...',
    submit: 'Request a quote',
  },
};

function variantOf(value: string | null): Variant {
  return value === 'industry' || value === 'electrical' ? value : 'service';
}

/**
 * The separate quote request page (approved BijliWala360 design). It adapts to the page that opened it:
 * - `/service-enquiry?trade=<slug>` from Services: trade, location, people, start date.
 * - `?for=industry&industry=<id>` from Industries: industry sector instead of a trade.
 * - `?for=electrical&role=<role>` from Electrical services: electrical role and engagement duration.
 * Every variant hands the details to the full quotation form at /request-a-quote, which creates the enquiry.
 */
export default function ServiceEnquiryPage() {
  const [params] = useSearchParams();
  const variant = variantOf(params.get('for'));
  const copy = COPY[variant];
  usePageMeta(copy.title, copy.description);
  const navigate = useNavigate();
  const { city } = useActiveCity();
  const categories = useQuery({
    queryKey: queryKeys.categories.tree(),
    queryFn: () => api.get<CategoryCardData[]>('/public/categories', { level: 1 }),
    enabled: variant === 'service',
  });
  const services: CategoryCardData[] = useMemo(
    () => (categories.data?.length ? categories.data : categories.isLoading ? [] : FALLBACK_CATEGORIES),
    [categories.data, categories.isLoading],
  );

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [trade, setTrade] = useState(params.get('trade') ?? '');
  const [industry, setIndustry] = useState(() => {
    const id = params.get('industry');
    return INDUSTRIES.some((i) => i.id === id) ? id! : INDUSTRIES[0]!.id;
  });
  const [role, setRole] = useState(() => {
    const r = params.get('role');
    return ELECTRICAL_ROLES.some((x) => x.role === r) ? r! : ELECTRICAL_ROLES[0]!.role;
  });
  const [duration, setDuration] = useState<string>('Monthly');
  const [location, setLocation] = useState(city);
  const [people, setPeople] = useState(copy.defaultHeadcount);
  const [startDate, setStartDate] = useState('');
  const [notes, setNotes] = useState(() => (params.get('notes') ?? '').slice(0, 2000));
  const [mobileError, setMobileError] = useState('');
  const locationTouched = useRef(false);

  useEffect(() => {
    if (!locationTouched.current) setLocation(city);
  }, [city]);
  useEffect(() => {
    // Keep a ?trade= that exists in the catalogue; otherwise start with the first service.
    if (variant === 'service' && services.length && !services.some((s) => s.slug === trade)) {
      setTrade(services[0]!.slug);
    }
  }, [variant, services, trade]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const e164 = toE164India(mobile);
    if (!INDIAN_MOBILE.test(e164)) {
      setMobileError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setMobileError('');
    const context =
      variant === 'industry'
        ? [`Industry: ${INDUSTRIES.find((i) => i.id === industry)!.sector}`]
        : variant === 'electrical'
          ? [`Role: ${role}`, `Engagement: ${duration}`]
          : [];
    navigate(
      quoteHandoffUrl({
        name,
        company: '',
        mobile: e164,
        email: '',
        trade: variant === 'electrical' ? ELECTRICAL_CATEGORY_SLUG : variant === 'service' ? trade : '',
        city: location,
        headcount: Number(people) || 0,
        notes: [...context, startDate && `Start date: ${startDate}`, notes.trim()].filter(Boolean).join('\n'),
      }),
    );
  }

  return (
    <div className="bg-white text-slate-900">
      <section className="bg-gradient-to-b from-slate-50 via-white to-white py-12 lg:py-16">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <Link
            to={copy.back.href}
            className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <span aria-hidden="true">←</span> {copy.back.label}
          </Link>
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-md sm:p-10">
            <div className="flex flex-col justify-between gap-2 border-b border-slate-100 pb-5 sm:flex-row sm:items-center">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                  {copy.eyebrow}
                </span>
                <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">{copy.heading}</h1>
                {copy.intro && <p className="mt-1 text-xs text-slate-600 sm:text-sm">{copy.intro}</p>}
              </div>
              {variant === 'service' && (
                <span className="text-xs font-medium text-slate-500">
                  Next: confirm site details &amp; submit
                </span>
              )}
            </div>

            <form
              aria-label="Service enquiry"
              onSubmit={onSubmit}
              className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <div>
                <label htmlFor="sq-name" className={labelClass}>
                  Company / Full Name *
                </label>
                <input
                  id="sq-name"
                  required
                  maxLength={120}
                  placeholder={copy.namePlaceholder}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="sq-mobile" className={labelClass}>
                  Mobile Number (+91) *
                </label>
                <input
                  id="sq-mobile"
                  type="tel"
                  required
                  autoComplete="tel"
                  placeholder="+91 98XXXXXXXX"
                  value={mobile}
                  aria-invalid={Boolean(mobileError)}
                  aria-describedby={mobileError ? 'sq-mobile-error' : undefined}
                  onChange={(e) => setMobile(e.target.value)}
                  className={fieldClass}
                />
                {mobileError && (
                  <p id="sq-mobile-error" className="mt-1 text-xs font-medium text-red-700">
                    {mobileError}
                  </p>
                )}
              </div>

              {variant === 'service' && (
                <div>
                  <label htmlFor="sq-trade" className={labelClass}>
                    Trade / Service *
                  </label>
                  <select
                    id="sq-trade"
                    required
                    value={trade}
                    onChange={(e) => setTrade(e.target.value)}
                    className={fieldClass}
                  >
                    {services.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {variant === 'industry' && (
                <div>
                  <label htmlFor="sq-industry" className={labelClass}>
                    Industry Sector *
                  </label>
                  <select
                    id="sq-industry"
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className={fieldClass}
                  >
                    {INDUSTRIES.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.sector}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {variant === 'electrical' && (
                <>
                  <div>
                    <label htmlFor="sq-role" className={labelClass}>
                      Electrical Role Required *
                    </label>
                    <select
                      id="sq-role"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className={fieldClass}
                    >
                      {ELECTRICAL_ROLES.map((r) => (
                        <option key={r.role} value={r.role}>
                          {r.role} ({r.scope.replace(/\.$/, '')})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sq-duration" className={labelClass}>
                      Engagement Duration
                    </label>
                    <select
                      id="sq-duration"
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                      className={fieldClass}
                    >
                      {ENGAGEMENT_DURATIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div>
                <label htmlFor="sq-location" className={labelClass}>
                  {copy.locationLabel}
                </label>
                <input
                  id="sq-location"
                  required
                  maxLength={120}
                  value={location}
                  onChange={(e) => {
                    locationTouched.current = true;
                    setLocation(e.target.value);
                  }}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="sq-people" className={labelClass}>
                  {copy.headcountLabel}
                </label>
                <input
                  id="sq-people"
                  type="number"
                  min={1}
                  max={500}
                  required={variant === 'electrical'}
                  value={people}
                  onChange={(e) => setPeople(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="sq-date" className={labelClass}>
                  {variant === 'electrical' ? 'Start Date *' : 'Start Date'}
                </label>
                <input
                  id="sq-date"
                  type="date"
                  required={variant === 'electrical'}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="sq-notes" className={labelClass}>
                  {copy.notesLabel}
                </label>
                <textarea
                  id="sq-notes"
                  rows={3}
                  maxLength={2000}
                  placeholder={copy.notesPlaceholder}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div className="flex flex-col justify-between gap-4 pt-2 sm:col-span-2 sm:flex-row sm:items-center">
                <p className="text-xs text-slate-500">
                  By continuing, you agree to our{' '}
                  <Link to="/terms-and-conditions" className="underline hover:text-slate-800">
                    Terms &amp; Conditions
                  </Link>{' '}
                  and{' '}
                  <Link to="/privacy-policy" className="underline hover:text-slate-800">
                    Privacy Policy
                  </Link>
                  .
                </p>
                <button
                  type="submit"
                  className="rounded-xl bg-amber-500 px-7 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
                >
                  {copy.submit}
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
