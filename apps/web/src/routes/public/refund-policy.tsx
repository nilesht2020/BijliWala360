import { Link } from 'react-router-dom';
import { usePageMeta } from '@/components/cms/blocks';
import { usePlans } from '@/features/providers/api';
import { formatMoney } from '@/lib/format';

const TITLE = 'Refund & Cancellation Policy';
const DESCRIPTION =
  'Technician registration fees, KYC verification charges, refund eligibility and processing timelines on BijliWala360.';

const ELIGIBLE = [
  {
    title: 'Duplicate Payment',
    text: 'You were charged more than once for the same registered mobile number or technician application due to a payment gateway or network error.',
  },
  {
    title: 'Technical Failure Before Verification',
    text: 'Payment was deducted from your account, but the application failed to register in our system and KYC verification could not be initiated.',
  },
  {
    title: 'Platform-Initiated Cancellation',
    text: 'BijliWala360 discontinues or cancels onboarding in your city or trade category prior to reviewing your application.',
  },
];

const NON_REFUNDABLE = [
  {
    title: 'Verification Initiated or Completed',
    text: 'Government ID, background, or trade certificate checks have already been initiated or completed by our verification team.',
  },
  {
    title: 'Invalid or Mismatched Documents',
    text: 'Rejection resulting from incorrect government ID numbers, forged documents, or unverifiable trade credentials submitted by the applicant.',
  },
  {
    title: 'Voluntary Withdrawal or Policy Breach',
    text: 'Voluntary account deactivation, change of mind after onboarding, or suspension due to site safety and conduct violations.',
  },
];

const STEPS = [
  {
    when: 'Step 1 · Within 7 Days',
    title: 'Submit Refund Request',
    text: (
      <>
        Contact 24×7 Site Support within <strong>7 calendar days</strong> of payment with your registered
        mobile number and Payment Transaction ID.
      </>
    ),
  },
  {
    when: 'Step 2 · 48 Hours',
    title: 'Verification & Approval',
    text: (
      <>
        Our billing team verifies gateway logs and KYC status within <strong>2 business days</strong> and
        sends confirmation via SMS/email.
      </>
    ),
  },
  {
    when: 'Step 3 · 5–7 Business Days',
    title: 'Original Source Credit',
    text: (
      <>
        Approved refunds are credited back to the original{' '}
        <strong>UPI ID, Credit/Debit Card, Net Banking, or Wallet</strong> within 5–7 working days.
      </>
    ),
  },
];

/** The technician registration fee from the live plans: one amount, "from" the lowest, or none. */
function useRegistrationFee(): string | null {
  const plans = usePlans('PROFESSIONAL');
  const totals = (plans.data ?? []).map((p) => p.totalPaise).filter((t) => t > 0);
  if (totals.length === 0) return null;
  const min = Math.min(...totals);
  return totals.every((t) => t === min) ? formatMoney(min) : `from ${formatMoney(min)}`;
}

/**
 * Technician refund & cancellation policy (approved BijliWala360 design), linked from the footer's
 * legal links. The fee shown is the live registration plan price, not a fixed amount.
 */
export default function RefundPolicyPage() {
  usePageMeta(TITLE, DESCRIPTION);
  const fee = useRegistrationFee();

  return (
    <div className="bg-slate-50/60 text-slate-900">
      {/* Header */}
      <section className="border-b border-slate-200/80 bg-white py-8 lg:py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
                Technician &amp; Service Provider Policy
              </div>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                Refund &amp; Cancellation Policy
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
                Clear guidelines on technician registration fees, KYC verification charges, refund
                eligibility, and processing timelines.
              </p>
            </div>
            <div className="shrink-0">
              <Link
                to="/provider/onboarding"
                className="inline-flex items-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                ← Back to Registration
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="py-10 lg:py-12">
        <div className="mx-auto max-w-5xl space-y-6 px-4 sm:px-6 lg:px-8">
          {/* 01 Scope */}
          <section
            aria-labelledby="refund-scope"
            className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
              <div className="flex items-center gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100/90 text-sm font-extrabold text-amber-950 ring-1 ring-amber-200">
                  01
                </span>
                <div>
                  <h2 id="refund-scope" className="text-lg font-extrabold text-slate-900">
                    Scope of Technician Registration Fee
                  </h2>
                  <p className="text-xs text-slate-500">
                    Effective Date: January 1, 2026 · Applicable across all BijliWala360 technician accounts
                  </p>
                </div>
              </div>
              {fee && (
                <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800 sm:inline-flex">
                  {fee} Fee
                </span>
              )}
            </div>
            <p className="mt-5 text-sm leading-relaxed text-slate-600">
              The one-time technician registration and onboarding fee
              {fee && (
                <>
                  {' '}
                  of <strong>{fee}</strong>
                </>
              )}{' '}
              (inclusive of applicable GST) covers profile creation, government ID (Aadhaar / PAN / Voter ID /
              Driving Licence) verification, trade credential screening, and workforce portal activation on{' '}
              <strong>BijliWala360</strong>.
            </p>
          </section>

          {/* Eligible vs non-refundable */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <section
              aria-labelledby="refund-eligible"
              className="rounded-3xl border border-emerald-200/90 bg-white p-6 shadow-sm sm:p-7"
            >
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                <span
                  aria-hidden
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-sm font-extrabold text-emerald-900"
                >
                  ✓
                </span>
                <div>
                  <h3 id="refund-eligible" className="text-base font-extrabold text-slate-900">
                    Eligible for 100% Refund
                  </h3>
                  <p className="text-xs text-slate-500">Full refund to original payment method</p>
                </div>
              </div>
              <ul className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700">
                {ELIGIBLE.map((item, i) => (
                  <li key={item.title} className="rounded-xl bg-emerald-50/60 p-3">
                    <strong className="block text-slate-900">
                      {i + 1}. {item.title}
                    </strong>
                    {item.text}
                  </li>
                ))}
              </ul>
            </section>
            <section
              aria-labelledby="refund-not"
              className="rounded-3xl border border-rose-200/90 bg-white p-6 shadow-sm sm:p-7"
            >
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                <span
                  aria-hidden
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 text-sm font-extrabold text-rose-900"
                >
                  ✕
                </span>
                <div>
                  <h3 id="refund-not" className="text-base font-extrabold text-slate-900">
                    Non-Refundable Scenarios
                  </h3>
                  <p className="text-xs text-slate-500">Once KYC screening has started or completed</p>
                </div>
              </div>
              <ul className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700">
                {NON_REFUNDABLE.map((item, i) => (
                  <li key={item.title} className="rounded-xl bg-rose-50/60 p-3">
                    <strong className="block text-slate-900">
                      {i + 1}. {item.title}
                    </strong>
                    {item.text}
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* 02 Timeline */}
          <section
            aria-labelledby="refund-timeline"
            className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8"
          >
            <div className="flex items-center gap-3.5 border-b border-slate-100 pb-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100/90 text-sm font-extrabold text-amber-950 ring-1 ring-amber-200">
                02
              </span>
              <div>
                <h2 id="refund-timeline" className="text-lg font-extrabold text-slate-900">
                  Refund Request &amp; Settlement Timeline
                </h2>
                <p className="text-xs text-slate-500">How to raise a claim and when funds are credited</p>
              </div>
            </div>
            <ol className="mt-5 grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
              {STEPS.map((s) => (
                <li key={s.title} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="text-[11px] font-extrabold uppercase text-amber-800">{s.when}</div>
                  <div className="mt-1 font-bold text-slate-900">{s.title}</div>
                  <p className="mt-1 text-slate-600">{s.text}</p>
                </li>
              ))}
            </ol>
            <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/60 px-5 py-4 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="text-slate-700">
                Need help with a duplicate transaction or failed onboarding payment? Keep your{' '}
                <strong>Transaction Reference ID</strong> handy.
              </div>
              <Link
                to="/contact"
                className="shrink-0 rounded-xl bg-[#F59E0B] px-5 py-2.5 text-center font-extrabold text-slate-950 transition hover:bg-[#D97706]"
              >
                Contact Billing Support
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
