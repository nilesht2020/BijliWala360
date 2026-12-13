import { CheckCircle2 } from 'lucide-react';
import { mobileSchema } from '@bijliwala/contracts';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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

/** The public enquiry form with its thank-you state. Also embedded in CMS pages (REQUEST_QUOTE_FORM). */
export function RequestQuoteForm({ prefill }: { prefill?: EnquiryPrefill } = {}) {
  const submit = usePublicEnquiry();

  if (submit.isSuccess)
    return (
      <div className="py-6 text-center">
        <CheckCircle2 className="mx-auto mb-4 size-12 text-success" aria-hidden />
        <h2 className="text-2xl font-bold">Thanks, we have your request</h2>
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
    <Card>
      <CardContent className="pt-6">
        <EnquiryForm
          mode="public"
          submitLabel="Request quote"
          pending={submit.isPending}
          error={submit.error}
          {...(prefill ? { prefill } : {})}
          onSubmit={(v, setError) =>
            submit.mutate(
              {
                categoryId: v.categoryId,
                lines: v.lines,
                schedule: v.schedule,
                description: v.description,
                lead: v.lead as NonNullable<typeof v.lead>,
                ...(v.budgetPaise !== undefined ? { budgetPaise: v.budgetPaise } : {}),
                ...(v.website ? { website: v.website } : {}),
                ...requirementFieldsOf(v),
              } as Parameters<typeof submit.mutate>[0],
              { onError: setError },
            )
          }
        />
      </CardContent>
    </Card>
  );
}

/** Public lead intake (FR-ENQ-01/04). No account needed; we follow up and set up the company. */
export default function RequestQuotePage() {
  const [search] = useSearchParams();
  const prefill = useMemo(() => prefillFromSearch(search), [search]);
  return (
    <div className="container max-w-3xl py-10 sm:py-14">
      <h1 className="text-3xl font-bold tracking-tight">Request a quote</h1>
      <p className="mt-2 text-muted-foreground">
        Tell us who you need and when. Already a customer?{' '}
        <Link className="font-medium text-primary underline" to="/login">
          Sign in
        </Link>{' '}
        to raise the enquiry from your company account.
      </p>
      <div className="mt-6">
        <RequestQuoteForm {...(prefill ? { prefill } : {})} />
      </div>
    </div>
  );
}
