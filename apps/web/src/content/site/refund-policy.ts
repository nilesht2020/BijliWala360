import type { RefundPolicyContent } from '@bijliwala/contracts';

/** Starting text of /refund-policy, shown until an admin saves it in Website › Site content. */
export const REFUND_POLICY_DEFAULT: RefundPolicyContent = {
  seo: {
    title: 'Refund & Cancellation Policy',
    description:
      'Technician registration fees, KYC verification charges, refund eligibility and processing timelines on BijliWala360.',
    keywords: '',
  },
  badge: 'Technician & Service Provider Policy',
  title: 'Refund & Cancellation Policy',
  subtitle:
    'Clear guidelines on technician registration fees, KYC verification charges, refund eligibility, and processing timelines.',
  headerAction: { label: '← Back to Registration', href: '/provider/onboarding' },
  scope: {
    heading: 'Scope of Technician Registration Fee',
    subline: 'Effective Date: January 1, 2026 · Applicable across all BijliWala360 technician accounts',
    html: '<p>The one-time technician registration and onboarding fee of <strong>{fee}</strong> (inclusive of applicable GST) covers profile creation, government ID (Aadhaar / PAN / Voter ID / Driving Licence) verification, trade credential screening, and workforce portal activation on <strong>BijliWala360</strong>.</p>',
  },
  eligible: {
    heading: 'Eligible for 100% Refund',
    subline: 'Full refund to original payment method',
    items: [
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
    ],
  },
  nonRefundable: {
    heading: 'Non-Refundable Scenarios',
    subline: 'Once KYC screening has started or completed',
    items: [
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
    ],
  },
  timeline: {
    heading: 'Refund Request & Settlement Timeline',
    subline: 'How to raise a claim and when funds are credited',
    steps: [
      {
        when: 'Step 1 · Within 7 Days',
        title: 'Submit Refund Request',
        html: 'Contact 24×7 Site Support within <strong>7 calendar days</strong> of payment with your registered mobile number and Payment Transaction ID.',
      },
      {
        when: 'Step 2 · 48 Hours',
        title: 'Verification & Approval',
        html: 'Our billing team verifies gateway logs and KYC status within <strong>2 business days</strong> and sends confirmation via SMS/email.',
      },
      {
        when: 'Step 3 · 5–7 Business Days',
        title: 'Original Source Credit',
        html: 'Approved refunds are credited back to the original <strong>UPI ID, Credit/Debit Card, Net Banking, or Wallet</strong> within 5–7 working days.',
      },
    ],
  },
  help: {
    html: 'Need help with a duplicate transaction or failed onboarding payment? Keep your <strong>Transaction Reference ID</strong> handy.',
    action: { label: 'Contact Billing Support', href: '/contact' },
  },
};
