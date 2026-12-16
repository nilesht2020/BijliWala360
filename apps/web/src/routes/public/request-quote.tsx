import { CheckCircle2 } from 'lucide-react';
import { mobileSchema } from '@bijliwala/contracts';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePageMeta } from '@/components/cms/blocks';
import { useActiveCity } from '@/components/marketing/city-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/primitives';
import { usePublicEnquiry } from '@/features/demand/api';
import { EnquiryForm, requirementFieldsOf, type EnquiryPrefill } from '@/features/demand/enquiry-form';

/** Query parameters the home page quote desk hands over. Values that would fail validation are dropped. */
export function prefillFromSearch(search: URLSearchParams): EnquiryPrefill | undefined {
  const text = (key: string, min: number, max: number) => {
    const v = search.get(key)?.trim();
    return v && v.length >= min && v.length <= max ? v : undefined;
  };
  const mobile = search.get('mobile')?.trim();
  const email = text('email', 3, 200);
  const headcount = Number(search.get('headcount'));
  const lead = {
    ...(text('name', 2, 100) ? { name: text('name', 2, 100)! } : {}),
    ...(text('company', 2, 150) ? { companyName: text('company', 2, 150)! } : {}),
    ...(mobile && mobileSchema.safeParse(mobile).success ? { mobile } : {}),
    ...(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { email } : {}),
    ...(text('city', 2, 100) ? { city: text('city', 2, 100)! } : {}),
  };
  const prefill: EnquiryPrefill = {
    ...(text('trade', 1, 100) ? { categorySlug: text('trade', 1, 100)! } : {}),
    ...(Number.isInteger(headcount) && headcount >= 1 && headcount <= 500 ? { headcount } : {}),
    ...(text('notes', 1, 2000) ? { description: text('notes', 1, 2000)! } : {}),
    ...(Object.keys(lead).length ? { lead } : {}),
  };
  return Object.keys(prefill).length ? prefill : undefined;
}

/**
 * The public enquiry form with its thank-you state. Also embedded in CMS pages (REQUEST_QUOTE_FORM).
 * `header` renders inside the card above the fields; `descriptionPrefix` is put in front of the
 * work description sent to the API; `beforeSubmit` can veto a submit (return false).
 */
export function RequestQuoteForm({
  prefill,
  header,
  descriptionPrefix,
  beforeSubmit,
}: {
  prefill?: EnquiryPrefill;
  header?: ReactNode;
  descriptionPrefix?: string;
  beforeSubmit?: () => boolean;
} = {}) {
  const submit = usePublicEnquiry();

  if (submit.isSuccess)
    return (
      <div className="rounded-3xl border border-emerald-200 bg-emerald-50/60 px-6 py-10 text-center">
        <CheckCircle2 className="mx-auto mb-4 size-12 text-success" aria-hidden />
        <h2 className="text-2xl font-bold">Quotation request submitted</h2>
        <p className="mt-2 text-muted-foreground">
          Your reference is <strong>{submit.data.enquiryNo}</strong>. Our team will call you, set up your
          company account and send a quotation.
        </p>
        <Button asChild className="mt-6">
          <Link to="/">Back to home</Link>
        </Button>
      </div>
    );

  return (
    <Card className="rounded-3xl shadow-md">
      <CardContent className="pt-6 sm:p-8">
        {header}
        <EnquiryForm
          mode="public"
          submitLabel="Request quote"
          pending={submit.isPending}
          error={submit.error}
          {...(prefill ? { prefill } : {})}
          onSubmit={(v, setError) => {
            if (beforeSubmit && !beforeSubmit()) return;
            submit.mutate(
              {
                categoryId: v.categoryId,
                lines: v.lines,
                schedule: v.schedule,
                description: descriptionPrefix ? `${descriptionPrefix}\n${v.description}` : v.description,
                lead: v.lead as NonNullable<typeof v.lead>,
                ...(v.budgetPaise !== undefined ? { budgetPaise: v.budgetPaise } : {}),
                ...(v.website ? { website: v.website } : {}),
                ...requirementFieldsOf(v),
              } as Parameters<typeof submit.mutate>[0],
              { onError: setError },
            );
          }}
        />
      </CardContent>
    </Card>
  );
}

const TITLE = 'Request a quote';
const DESCRIPTION =
  'Share your site location, trade, headcount and shift schedule. We reply with an itemised quotation including GST.';

const ENGAGEMENTS = [
  { value: 'Daily / Shift Manpower', hint: 'Per-day shift deployment' },
  { value: 'Monthly Contract', hint: '26-day monthly roster' },
  { value: 'Project / AMC Scope', hint: 'Shutdowns & preventive AMC' },
];

const NEXT_STEPS = [
  {
    title: 'Radius & Skill Matching',
    text: 'We shortlist verified technicians near your site by trade credentials and availability.',
  },
  {
    title: 'Formal Quote & Work Order',
    text: 'You receive an itemised quotation with shift rates and GST, and approve the work order online.',
  },
  {
    title: 'GPS Check-In & Approved Billing',
    text: 'Daily site attendance is verified by GPS or QR before GST invoices are generated.',
  },
];

/** Public lead intake (FR-ENQ-01/04), laid out to the approved BijliWala360 "Request a quote" design. */
export default function RequestQuotePage() {
  usePageMeta(TITLE, DESCRIPTION);
  const [search] = useSearchParams();
  const { city, openPicker } = useActiveCity();
  const prefill = useMemo(() => {
    const p = prefillFromSearch(search);
    // Start the City field from the visitor's chosen site hub when the link did not name one.
    return p?.lead?.city ? p : { ...p, lead: { ...p?.lead, city } };
    // Only on first render: the form reads its defaults once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  const [engagement, setEngagement] = useState('');
  const [engagementError, setEngagementError] = useState(false);

  const engagementPicker = (
    <div className="mb-6 border-b border-slate-100 pb-6">
      <div className="mb-5 flex flex-col justify-between gap-1 sm:flex-row sm:items-end">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
            Site Requirement Form
          </span>
          <h2 className="mt-0.5 text-xl font-extrabold text-slate-900">
            Tell Us About Your Project &amp; Manpower Need
          </h2>
        </div>
        <span className="text-[11px] font-medium text-slate-500">All * fields are required</span>
      </div>
      <fieldset aria-describedby={engagementError ? 'engagement-error' : undefined}>
        <legend className="mb-2 text-sm font-semibold text-slate-800">1. Select Engagement Type *</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {ENGAGEMENTS.map((e) => {
            const on = engagement === e.value;
            return (
              <label
                key={e.value}
                className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                  on
                    ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-400/40'
                    : 'border-slate-200 bg-white hover:border-amber-300'
                }`}
              >
                <input
                  type="radio"
                  name="engagement"
                  value={e.value}
                  checked={on}
                  onChange={() => {
                    setEngagement(e.value);
                    setEngagementError(false);
                  }}
                  className="sr-only"
                />
                <span className="block text-sm font-bold text-slate-900">{e.value}</span>
                <span className="mt-0.5 block text-xs text-slate-600">{e.hint}</span>
              </label>
            );
          })}
        </div>
        {engagementError && (
          <p id="engagement-error" role="alert" className="mt-2 text-xs font-medium text-red-700">
            Choose an engagement type.
          </p>
        )}
      </fieldset>
      <p className="mt-6 text-sm font-semibold text-slate-800">
        2. Contact, Trade, Site &amp; Shift Requirement
      </p>
    </div>
  );

  return (
    <div className="bg-white text-slate-900">
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white pb-8 pt-10 lg:pt-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1 text-xs font-semibold text-amber-900">
            Direct Quotation &amp; Site Deployment Desk
          </div>
          <h1 className="mt-4 max-w-3xl text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
            Request a Quote for Site Manpower &amp; Field Services
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-600 sm:text-lg">
            Share your project site location, the trade skills you need, headcount and shift schedule. We send
            a clear commercial quotation with signed work-order terms and GST-compliant billing. Already a
            customer?{' '}
            <Link className="font-semibold text-amber-700 underline" to="/login">
              Sign in
            </Link>{' '}
            to raise the enquiry from your company account.
          </p>

          <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Selected Site Hub
                </div>
                <div className="text-sm font-bold text-slate-900">📍 {city}</div>
              </div>
              <button
                type="button"
                onClick={openPicker}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50/40"
              >
                Change City / PIN
              </button>
            </div>
            <span className="self-start rounded-full border border-teal-200/70 bg-teal-50 px-3 py-1 text-[11px] font-semibold text-teal-800 sm:self-auto">
              Quotation usually within one working day
            </span>
          </div>
        </div>
      </section>

      <section className="py-10 lg:py-14">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div id="request-quote-form" className="scroll-mt-24 lg:col-span-8">
            <RequestQuoteForm
              prefill={prefill}
              header={engagementPicker}
              {...(engagement ? { descriptionPrefix: `Engagement: ${engagement}` } : {})}
              beforeSubmit={() => {
                if (engagement) return true;
                setEngagementError(true);
                document.getElementById('request-quote-form')?.scrollIntoView?.({ behavior: 'smooth' });
                return false;
              }}
            />
            <p className="mt-3 text-xs text-slate-500">
              By submitting, you agree to our{' '}
              <Link to="/terms-and-conditions" className="underline hover:text-slate-700">
                Terms &amp; Conditions
              </Link>{' '}
              and{' '}
              <Link to="/privacy-policy" className="underline hover:text-slate-700">
                Privacy Policy
              </Link>
              .
            </p>
          </div>

          <aside className="space-y-5 lg:col-span-4">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-base font-extrabold text-slate-900">What Happens Next</h3>
              <ol className="mt-4 space-y-4">
                {NEXT_STEPS.map((s, i) => (
                  <li key={s.title} className="flex gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-xs font-extrabold text-amber-900">
                      {i + 1}
                    </span>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{s.title}</div>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-3xl border border-amber-300 bg-gradient-to-br from-amber-50 to-white p-6">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                Priority Site Mobilization
              </span>
              <h3 className="mt-1 text-base font-extrabold text-slate-900">Urgent Shutdown / Bulk Crew?</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                Need 15+ technicians or immediate breakdown support? Write <strong>“Urgent”</strong> in the
                work description and we prioritise your dispatch.
              </p>
            </div>
          </aside>
        </div>
      </section>

      <section id="advertise" className="bg-slate-950 py-12 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="max-w-3xl">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Brand &amp; Product Visibility
            </span>
            <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
              Reach Businesses &amp; Technical Teams Across India
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Run targeted campaigns by placement, active dates and states, upload desktop and mobile
              creatives, and manage GST billing in the Advertiser portal.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <Link
              to="/advertise"
              className="inline-flex items-center rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
            >
              Start Advertising
            </Link>
            <a
              href="#request-quote-form"
              className="inline-flex items-center rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-amber-400 hover:text-amber-400"
            >
              Back to Quote Form
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
