import { Link } from 'react-router-dom';
import { usePageMeta } from '@/components/cms/blocks';
import {
  LEGAL_EMAIL,
  LEGAL_ENTITY,
  legalLink,
  LegalPage,
  LegalSideCard,
  navyAction,
  type LegalSection,
} from '@/components/legal/legal-page';

const TITLE = 'Terms and conditions';
const DESCRIPTION =
  'The terms that govern use of the BijliWala360 website, apps, portals and field service operations by DDLP Private Limited.';
const ENTITY = LEGAL_ENTITY;

const Entity = () => <strong>{ENTITY}</strong>;

const SECTIONS: LegalSection[] = [
  {
    id: 'sec-using-platform',
    toc: 'Using the platform & eligibility',
    heading: 'Using the platform & eligibility',
    body: (
      <>
        <p>
          You must be at least <strong>18 years of age</strong> and legally capable of entering into a binding
          contract under Indian law to register an account, book services, or onboard as a service
          professional or business client on the platform operated by <Entity />.
        </p>
        <p>
          You agree to provide accurate, current, and complete registration, contact, address, and
          verification information, keep your account credentials and OTPs confidential, and notify us
          promptly of any unauthorized account access. You are responsible for all activity occurring under
          your account.
        </p>
      </>
    ),
  },
  {
    id: 'sec-bookings-payments',
    toc: 'Bookings, pricing & payments',
    heading: 'Bookings, pricing & payments',
    body: (
      <>
        <p>
          Service estimates, inspection charges, manpower rates, and registration fees displayed on the
          platform are subject to scope verification, site conditions, spare parts or materials required, and
          applicable Indian taxes (including GST). Where additional repair work or materials are needed beyond
          the initial scope, revised pricing will be communicated for approval before proceeding.
        </p>
        <p>
          Payments may be made through supported digital methods (such as UPI, cards, net banking, or approved
          billing arrangements) via authorized third-party payment gateways. By initiating a payment, you
          confirm that you are authorized to use the selected payment instrument and agree to pay all
          applicable charges and taxes.
        </p>
      </>
    ),
  },
  {
    id: 'sec-cancellations-refunds',
    toc: 'Cancellations & refunds',
    heading: 'Cancellations & refunds',
    body: (
      <>
        <p>
          You may cancel or reschedule a booking through the platform subject to the cancellation window and
          applicable terms shown at the time of booking. Late cancellations, technician dispatch/visit
          charges, or no-shows after a technician or crew has been assigned or dispatched may attract a
          cancellation or inspection fee.
        </p>
        <p>
          Where a refund or adjustment is approved—such as when a booking cannot be fulfilled or an
          overpayment is verified—it will be processed back to the original payment method or agreed
          settlement channel within a reasonable processing window, subject to payment gateway and bank
          timelines.
        </p>
      </>
    ),
  },
  {
    id: 'sec-clients',
    toc: 'Clients & work orders',
    heading: 'Clients & work orders',
    body: (
      <>
        <p>
          For commercial, industrial, or scheduled manpower assignments, work begins after the work order or
          booking terms are confirmed. Invoices, milestone billing, and payment timelines follow the agreed
          work order and applicable credit/commercial terms.
        </p>
        <p>
          Clients must ensure safe site access, necessary statutory/building permissions, accurate electrical
          or utility isolation where required, and a safe working environment free from harassment, hazards,
          or unlawful instructions for visiting technicians and crews.
        </p>
      </>
    ),
  },
  {
    id: 'sec-technicians-vendors',
    toc: 'Technicians & vendors',
    heading: 'Technicians and vendors',
    body: (
      <>
        <p>
          Registration or onboarding fees, where applicable, are governed by the plan or onboarding terms
          selected at registration. Submitting onboarding details or paying a registration fee does not by
          itself guarantee minimum job volume, and assignments are confirmed only through an approved
          allocation on the platform.
        </p>
        <p>
          Technicians and vendors must provide genuine identity, qualification, trade licence, and bank/tax
          details, adhere to Indian safety and statutory standards, follow site reporting and attendance
          procedures, and treat customers and site personnel with professionalism and courtesy.
        </p>
      </>
    ),
  },
  {
    id: 'sec-conduct-ip',
    toc: 'User conduct & intellectual property',
    heading: 'User conduct & intellectual property',
    body: (
      <>
        <p>
          You agree not to use the platform for any unlawful, fraudulent, abusive, or disruptive purpose,
          including submitting false bookings or credentials, scraping or copying platform data without
          authorization, introducing malicious code, or attempting to bypass platform booking and payment
          workflows.
        </p>
        <p>
          All logos, trademarks, software, text, layouts, and platform content belong to <Entity /> or its
          respective licensors. You may not copy, modify, distribute, or commercially exploit platform
          materials without prior written permission.
        </p>
      </>
    ),
  },
  {
    id: 'sec-advertisers',
    toc: 'Advertisers & listings',
    heading: 'Advertisers & listings',
    body: (
      <>
        <p>
          All advertisements, sponsored banners, and trade listings are subject to review and approval before
          going live and must comply with applicable Indian advertising standards, consumer protection laws,
          and platform policies.
        </p>
        <p>
          Advertisers represent and warrant that their ads, product claims, branding, and linked destinations
          are accurate, lawful, non-infringing, and safe. We reserve the right to reject, pause, or remove any
          ad or listing that is misleading, non-compliant, or harmful to users.
        </p>
      </>
    ),
  },
  {
    id: 'sec-disclaimers-liability',
    toc: 'Disclaimers, liability & indemnity',
    heading: 'Disclaimers, limitation of liability & indemnity',
    body: (
      <>
        <p>
          The platform is provided on an <strong>&quot;as is&quot;</strong> and{' '}
          <strong>&quot;as available&quot;</strong> basis to the fullest extent permitted by Indian law. While
          we take reasonable steps to onboard verified professionals and maintain platform uptime, we do not
          guarantee uninterrupted or error-free operation at all times or warrant that services will meet
          every specific expectation outside agreed work orders.
        </p>
        <p>
          To the maximum extent permitted by applicable law, <Entity /> shall not be liable for indirect,
          incidental, special, or consequential damages, loss of profits or business opportunity, or delays
          caused by circumstances beyond our reasonable control, and our aggregate liability in connection
          with a transaction shall not exceed the fees paid or payable to us for the relevant booking or
          service. You agree to indemnify and hold harmless {ENTITY} from claims, losses, or liabilities
          arising out of your breach of these Terms, violation of law, or negligent or unlawful conduct.
        </p>
      </>
    ),
  },
  {
    id: 'sec-suspension-changes',
    toc: 'Suspension & policy updates',
    heading: 'Account suspension & changes to terms',
    body: (
      <>
        <p>
          We may suspend or terminate access to an account, allocation, or listing—with or without prior
          notice where required for safety or compliance—if you breach these Terms, provide false information,
          engage in fraudulent or abusive behavior, or pose a security or operational risk.
        </p>
        <p>
          We may update these Terms and Conditions from time to time to reflect operational, commercial, or
          Indian legal changes. Updated terms take effect upon posting on this page (or on the effective date
          stated), and continued use of the platform constitutes acceptance of the revised Terms.
        </p>
      </>
    ),
  },
  {
    id: 'sec-contact-governing',
    toc: 'Governing law & contact details',
    heading: 'Governing law, jurisdiction & contact details',
    body: (
      <>
        <p>
          These Terms and Conditions are governed by and construed in accordance with the{' '}
          <strong>laws of India</strong>. Subject to applicable consumer or statutory provisions in India,
          disputes arising out of or in connection with these Terms shall be subject to the jurisdiction of
          the competent courts in India.
        </p>
        <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-xs text-slate-700 sm:p-5 sm:text-sm">
          <div>
            <strong className="text-slate-900">Entity Name:</strong> {ENTITY}
          </div>
          <div>
            <strong className="text-slate-900">Address:</strong> DSS 301, First Floor, Sector 20, Panchkula,
            Haryana – 134117, India.
          </div>
          <div>
            <strong className="text-slate-900">Email:</strong>{' '}
            <a href={`mailto:${LEGAL_EMAIL}`} className="font-semibold text-amber-700 hover:underline">
              {LEGAL_EMAIL}
            </a>
          </div>
          <div>
            <strong className="text-slate-900">Governing Law:</strong> Laws of India
          </div>
        </div>
      </>
    ),
  },
];

/**
 * Terms and conditions (approved BijliWala360 design), linked from the footer's legal links.
 * Shadows the CMS "terms-and-conditions" starter page.
 */
export default function TermsAndConditionsPage() {
  usePageMeta(TITLE, DESCRIPTION);
  return (
    <LegalPage
      badge="Legal & Platform Rules · India"
      effectiveDate="15 December 2026"
      title="Terms and conditions"
      intro={
        <>
          These Terms and Conditions govern your access to and use of the website, mobile applications,
          portals, and field service or workforce operations offered by <Entity /> (&quot;we&quot;,
          &quot;us&quot;, or &quot;our&quot;) across India.
        </>
      }
      noticeIcon="warning"
      notice={
        <>
          By accessing or using the platform, creating an account, booking a service, onboarding as a
          technician or vendor, or placing an advertisement, you agree to be bound by these Terms and
          Conditions and our{' '}
          <Link to="/privacy-policy" className="font-semibold underline">
            Privacy Policy
          </Link>
          .
        </>
      }
      indexLabel="Terms sections"
      sections={SECTIONS}
      sideCard={
        <LegalSideCard
          badge="Related Policy & Support"
          title="Privacy & Legal Inquiries"
          actions={
            <>
              <Link to="/privacy-policy" className={navyAction}>
                Privacy Policy <span aria-hidden>→</span>
              </Link>
              <a
                href={`mailto:${LEGAL_EMAIL}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
              >
                Email Us
              </a>
            </>
          }
        >
          Review how account, verification, attendance, and payment data is processed or write to{' '}
          <a href={`mailto:${LEGAL_EMAIL}`} className={legalLink}>
            {LEGAL_EMAIL}
          </a>
          .
        </LegalSideCard>
      }
    />
  );
}
