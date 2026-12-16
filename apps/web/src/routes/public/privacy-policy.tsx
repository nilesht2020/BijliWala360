import { usePageMeta } from '@/components/cms/blocks';
import {
  LEGAL_ADDRESS,
  LEGAL_EMAIL,
  LEGAL_ENTITY,
  legalLink,
  LegalPage,
  LegalSideCard,
  type LegalSection,
} from '@/components/legal/legal-page';

const TITLE = 'Privacy policy';
const DESCRIPTION =
  'How DDLP Private Limited collects, uses, shares and protects personal data on BijliWala360, under Indian data protection law.';

const Entity = () => <strong>{LEGAL_ENTITY}</strong>;
const list = 'list-disc space-y-2.5 pl-5';

const DATA_CATEGORIES: Array<[string, string]> = [
  [
    'A. Identity & Contact Information',
    'Full name, mobile phone number, email address, residential or commercial site address, city, state, PIN code, company name, GSTIN, and emergency contact details.',
  ],
  [
    'B. Service Booking & Order Details',
    'Requested trade category (Electrical, Plumbing, HVAC, Civil & Mechanical, Technical or Industrial Manpower), preferred dates/shifts, site instructions, work order history, ratings, reviews, and support tickets.',
  ],
  [
    'C. KYC, Verification & Workforce Records',
    'For technicians and contractors: government ID proofs (such as PAN, Voter ID, Driving Licence, or Masked Aadhaar where permitted), trade certificates, wireman/contractor licences, experience records, and site check-in/check-out attendance logs.',
  ],
  [
    'D. Payment, Billing & Financial Records',
    'Transaction reference IDs, payment status, UPI/bank settlement details for payouts, and GST invoices. Card or UPI credentials are processed directly by PCI-DSS compliant payment gateways; we do not store full card numbers or CVV.',
  ],
  [
    'E. Location & Device Information',
    'Approximate or precise GPS location (with device permission) to match nearby technicians, verify service location, and capture geo-tagged site attendance, along with IP address, browser type, OS, and device identifiers.',
  ],
  [
    'F. Communications & Feedback',
    'In-app chat logs, customer support emails, WhatsApp/SMS notifications, call recordings (where notified for quality and safety), and survey responses.',
  ],
];

const RIGHTS = [
  'Access Summary',
  'Correction & Update',
  'Erasure',
  'Withdraw Consent',
  'Grievance Redressal',
];

const SECTIONS: LegalSection[] = [
  {
    id: 'sec-scope',
    toc: 'Scope & Consent',
    heading: 'Scope, Applicability & User Consent',
    body: (
      <>
        <p>
          This Privacy Policy applies to all users accessing or using the <Entity /> website, mobile
          applications, customer portals, contractor dashboards, and field services across India
          (collectively, the <strong>&quot;Platform&quot;</strong>).
        </p>
        <p>
          By accessing the Platform, registering an account, submitting a service booking, onboarding as a
          technician or contractor, or otherwise providing your information to us, you acknowledge that you
          have read and understood this Privacy Policy and consent to the collection, use, storage,
          processing, and disclosure of your personal data in accordance with the terms set out herein and
          applicable Indian data protection laws.
        </p>
        <p>
          If you provide personal data on behalf of another person (such as a site supervisor, family member,
          or company representative), you confirm that you have obtained their valid authorization to share
          those details with {LEGAL_ENTITY}.
        </p>
      </>
    ),
  },
  {
    id: 'sec-data-we-collect',
    toc: 'Personal Data We Collect',
    heading: 'Personal Data We Collect',
    body: (
      <>
        <p>
          Depending on whether you use {LEGAL_ENTITY} as a household customer, commercial/industrial client,
          or registered service professional/vendor, we collect the following categories of information:
        </p>
        <div className="!mt-5 grid grid-cols-1 gap-3.5 text-xs sm:grid-cols-2 sm:text-sm">
          {DATA_CATEGORIES.map(([title, text]) => (
            <div key={title} className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
              <div className="font-bold text-slate-900">{title}</div>
              <p className="mt-1.5 leading-relaxed text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </>
    ),
  },
  {
    id: 'sec-collection-methods',
    toc: 'How We Collect Information',
    heading: 'How We Collect Information',
    body: (
      <ul className={list}>
        <li>
          <strong>Direct Interactions:</strong> When you create an account, verify your mobile via OTP,
          request a quote, book a service, complete provider onboarding, upload KYC documents, or contact
          customer support.
        </li>
        <li>
          <strong>Automated Platform Technologies:</strong> When you browse pages, search trades, or use
          mobile apps, our servers and analytics tools automatically log technical diagnostics, session
          activity, and cookie preferences.
        </li>
        <li>
          <strong>Field Operations &amp; Partners:</strong> Through site attendance check-ins, payment gateway
          confirmations, background/credential verification agencies, and enterprise client work-order
          uploads.
        </li>
      </ul>
    ),
  },
  {
    id: 'sec-purpose',
    toc: 'How We Use Your Data',
    heading: 'How We Use Your Personal Data',
    body: (
      <>
        <p>
          We process your personal data strictly for lawful, specific, and transparent purposes connected with
          our services in India:
        </p>
        <ul className={list}>
          <li>
            <strong>Service Delivery &amp; Technician Dispatch:</strong> To register your account, validate
            service addresses, assign verified technicians or manpower crews, and manage scheduling,
            rescheduling, or cancellations.
          </li>
          <li>
            <strong>Verification, Safety &amp; Quality Assurance:</strong> To verify technician identity and
            trade qualifications, record site check-in/check-out attendance, prevent unauthorized access, and
            investigate safety or service-quality complaints.
          </li>
          <li>
            <strong>Payments, Settlements &amp; GST Invoicing:</strong> To process customer payments,
            calculate technician/vendor payouts, issue tax-compliant GST invoices, and handle refunds or
            billing disputes.
          </li>
          <li>
            <strong>Transactional &amp; Service Alerts:</strong> To send OTPs, booking confirmations,
            technician arrival alerts, attendance summaries, and policy updates via SMS, WhatsApp, email, or
            push notifications.
          </li>
          <li>
            <strong>Platform Improvement &amp; Analytics:</strong> To analyze service demand across Indian
            cities, improve app reliability, personalize trade recommendations, and conduct customer
            satisfaction surveys.
          </li>
          <li>
            <strong>Legal &amp; Regulatory Compliance:</strong> To comply with applicable Indian tax, labour,
            accounting, and law-enforcement obligations and enforce our Terms &amp; Conditions.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'sec-cookies',
    toc: 'Cookies & Tracking Technologies',
    heading: 'Cookies & Similar Tracking Technologies',
    body: (
      <>
        <p>
          We use cookies, local storage, and similar technologies to keep you signed in, remember your
          selected city or PIN code, maintain booking cart details, measure traffic performance, and
          understand how users interact with our services.
        </p>
        <p>
          <strong>Types of Cookies We Use:</strong> (i) <em>Essential Cookies</em> required for login
          authentication, security, and checkout; (ii) <em>Preference Cookies</em> that save your city hub and
          language settings; and (iii) <em>Analytics &amp; Performance Cookies</em> that help us improve page
          speed and user experience. You can modify or block non-essential cookies anytime through your
          browser settings, though disabling essential cookies may affect Platform functionality.
        </p>
      </>
    ),
  },
  {
    id: 'sec-sharing',
    toc: 'Disclosure & Sharing of Data',
    heading: 'Disclosure & Sharing of Information',
    body: (
      <>
        <p>
          <strong>{LEGAL_ENTITY} does not sell or rent your personal data to third parties.</strong> We share
          personal data only on a need-to-know basis with appropriate confidentiality and security safeguards:
        </p>
        <ul className={list}>
          <li>
            <strong>Assigned Technicians, Contractors &amp; Clients:</strong> When a booking or work order is
            confirmed, relevant details (such as customer name, site address, contact number, and scope of
            work—or technician name, photo, trade badge, and verification status) are shared to fulfill the
            job.
          </li>
          <li>
            <strong>Trusted Service Providers (Data Processors):</strong> Cloud hosting providers, payment
            gateways, SMS/OTP/email communication vendors, mapping/location APIs, and KYC verification
            partners operating under contractual data-protection obligations.
          </li>
          <li>
            <strong>Legal, Regulatory &amp; Law Enforcement Authorities:</strong> When required under Indian
            law, court orders, tax audits, or to protect the rights, property, and physical safety of our
            users, technicians, or the public.
          </li>
          <li>
            <strong>Corporate Restructuring:</strong> In connection with any merger, acquisition, financing,
            or transfer of business assets, subject to continued protection of your personal data under this
            Policy.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'sec-your-rights',
    toc: 'Your Rights & Choices (India)',
    heading: 'Your Rights & Choices Under Indian Law',
    body: (
      <>
        <p>
          In accordance with the <strong>Digital Personal Data Protection Act, 2023</strong> and applicable
          Indian rules, you have the following rights regarding your personal data:
        </p>
        <ul className={list}>
          <li>
            <strong>Right to Access Information:</strong> Request a summary of the personal data we hold about
            you, the processing activities undertaken, and the categories of third parties with whom it has
            been shared.
          </li>
          <li>
            <strong>Right to Correction &amp; Updating:</strong> Update or correct inaccurate, incomplete, or
            outdated profile, address, or contact details via your account dashboard or by contacting support.
          </li>
          <li>
            <strong>Right to Erasure:</strong> Request deletion of your personal data once the purpose for
            which it was collected is no longer served, subject to mandatory legal, tax, and audit retention
            requirements in India.
          </li>
          <li>
            <strong>Right to Withdraw Consent:</strong> Withdraw consent for optional processing (such as
            promotional communications or location access) at any time. Withdrawal does not affect the
            lawfulness of prior processing, though certain services may become unavailable if core consent is
            withdrawn.
          </li>
          <li>
            <strong>Right to Grievance Redressal &amp; Nomination:</strong> Lodge a complaint with our
            Grievance Officer or nominate another individual to exercise your rights in the event of death or
            incapacity as provided under Indian law.
          </li>
        </ul>
        <div className="!mt-5 flex flex-wrap gap-2 text-xs font-bold">
          {RIGHTS.map((r) => (
            <span
              key={r}
              className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-slate-800"
            >
              {r}
            </span>
          ))}
        </div>
      </>
    ),
  },
  {
    id: 'sec-security',
    toc: 'Data Security Practices',
    heading: 'Data Security Practices & Safeguards',
    body: (
      <>
        <p>
          We implement reasonable administrative, technical, and physical security controls aligned with
          Indian SPDI Rules and industry standards to protect personal data against unauthorized access,
          alteration, disclosure, or destruction.
        </p>
        <p>
          These safeguards include HTTPS/TLS encryption in transit, encryption of sensitive government
          identity numbers at rest, private access-controlled buckets for uploaded KYC documents, OTP-based
          authentication, role-based staff access controls, and immutable audit logging of sensitive account
          and payment actions. However, no internet transmission is completely risk-free; you are responsible
          for keeping your OTPs, passwords, and login credentials confidential.
        </p>
      </>
    ),
  },
  {
    id: 'sec-retention',
    toc: 'Data Retention & Deletion',
    heading: 'Data Retention & Storage Location',
    body: (
      <p>
        Your personal data is stored on secure servers located in India (or compliant cloud regions permitted
        under Indian law). We retain personal data only for as long as your account remains active or as
        necessary to fulfill the services you requested, resolve disputes, enforce agreements, and comply with
        statutory retention periods under Indian GST, income tax, labour, and corporate laws (typically up to
        8 years for financial and invoicing records). Once retention periods expire, data is securely deleted
        or irreversibly anonymized.
      </p>
    ),
  },
  {
    id: 'sec-third-party',
    toc: 'Third-Party Links & Children',
    heading: "Third-Party Links & Children's Privacy",
    body: (
      <>
        <p>
          <strong>Third-Party Websites &amp; Services:</strong> The Platform may contain links to third-party
          payment gateways, map services, or partner websites. We are not responsible for the privacy
          practices or content of external websites, and we encourage you to review their respective privacy
          policies.
        </p>
        <p>
          <strong>Children&apos;s Privacy:</strong> {LEGAL_ENTITY} services and workforce onboarding are
          intended solely for individuals aged <strong>18 years and above</strong>. We do not knowingly
          collect personal data from minors under 18 years of age. If you believe a minor has submitted
          personal data to us without verifiable parental consent, please contact us immediately so we can
          delete such records.
        </p>
      </>
    ),
  },
  {
    id: 'sec-updates',
    toc: 'Changes to This Policy',
    heading: 'Changes & Updates to This Privacy Policy',
    body: (
      <p>
        We may revise this Privacy Policy periodically to reflect changes in our operations, technology, or
        Indian legal and regulatory requirements. Any updates will be posted on this page with a revised{' '}
        <strong>&quot;Effective Date&quot;</strong>. For material changes affecting how we process your
        personal data, we will notify you via email, SMS, or an in-app notice prior to the changes taking
        effect.
      </p>
    ),
  },
  {
    id: 'sec-grievance',
    toc: 'Grievance Officer (India)',
    heading: 'Grievance Officer & Contact Details (India)',
    body: (
      <>
        <p>
          In accordance with the Information Technology Act, 2000 and the Digital Personal Data Protection
          Act, 2023, if you have any questions, privacy concerns, consent withdrawal requests, or grievances
          regarding the processing of your personal data, please contact our designated Grievance Officer:
        </p>
        <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-xs text-slate-700 sm:p-5 sm:text-sm">
          <div>
            <strong className="text-slate-900">Entity Name:</strong> {LEGAL_ENTITY}
          </div>
          <div>
            <strong className="text-slate-900">Designation:</strong> Grievance &amp; Data Protection Officer
          </div>
          <div>
            <strong className="text-slate-900">Address:</strong> {LEGAL_ADDRESS}
          </div>
          <div>
            <strong className="text-slate-900">Email:</strong>{' '}
            <a href={`mailto:${LEGAL_EMAIL}`} className={legalLink}>
              {LEGAL_EMAIL}
            </a>
          </div>
          <div>
            <strong className="text-slate-900">Jurisdiction:</strong> India (Governed by the Laws of India)
          </div>
        </div>
      </>
    ),
  },
];

/**
 * Privacy policy (approved BijliWala360 design), linked from the footer's legal links and from the
 * registration consents. Shadows the CMS "privacy-policy" starter page.
 */
export default function PrivacyPolicyPage() {
  usePageMeta(TITLE, DESCRIPTION);
  return (
    <LegalPage
      badge="Legal & Data Protection · India"
      effectiveDate="15 December 2026"
      title="Privacy policy"
      intro={
        <>
          Welcome to <Entity />. This Privacy Policy explains how {LEGAL_ENTITY} (&quot;we&quot;,
          &quot;us&quot;, or &quot;our&quot;) collects, uses, processes, stores, shares, and protects personal
          data of customers, enterprise clients, technicians, and service partners across India through our
          website, mobile applications, and field service operations.
        </>
      }
      noticeIcon="info"
      notice={
        <>
          This policy is published in compliance with the <strong>Information Technology Act, 2000</strong>,
          the{' '}
          <strong>
            Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data
            or Information) Rules, 2011
          </strong>
          , and the <strong>Digital Personal Data Protection Act, 2023 (DPDP Act)</strong> applicable in
          India.
        </>
      }
      indexLabel="Privacy policy sections"
      sections={SECTIONS}
      sideCard={
        <LegalSideCard
          badge="Grievance Redressal · India"
          title="Data & Privacy Requests"
          actions={
            <a
              href={`mailto:${LEGAL_EMAIL}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
            >
              Email Grievance Officer <span aria-hidden>→</span>
            </a>
          }
        >
          For access, correction, erasure, or withdrawal of consent under the DPDP Act, 2023, contact our
          Grievance Officer at{' '}
          <a href={`mailto:${LEGAL_EMAIL}`} className={legalLink}>
            {LEGAL_EMAIL}
          </a>
          . Complaints are acknowledged promptly and resolved within statutory timelines in India.
        </LegalSideCard>
      }
    />
  );
}
