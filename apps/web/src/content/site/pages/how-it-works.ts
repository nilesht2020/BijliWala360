/** Starting text of the How It Works page, shown until an admin saves it in Website › Site content. */
export const HOW_IT_WORKS_TONES = ['amber', 'teal', 'dark'] as const;

export const HOW_IT_WORKS_DEFAULT = {
  seo: {
    title: 'How It Works',
    description:
      'How BijliWala360 deploys verified manpower and field teams, from enquiry and work order to GPS attendance, GST billing and payroll.',
    keywords: '',
  },
  hero: {
    badges: ['Transparent Field Execution', 'From Enquiry to GST Billing & Payroll'],
    title: 'How BijliWala360 Deploys Verified Manpower & Field Teams',
    lead: 'Whether you are mobilizing technical crews for commercial sites or onboarding as a verified technician, every step is tracked with digital work orders, GPS check-ins, and clear billing.',
  },
  steps: {
    stepLabel: 'STEP',
    highlightsTitle: 'Key Highlights',
    clientCta: { label: 'Start With Step 01', href: '/#quote-section' },
    providerCta: { label: 'Start With Step 01', href: '/login/technician' },
  },
  tracks: {
    client: {
      pill: '1. Hiring Businesses & Clients',
      badge: 'Client & Enterprise Workflow',
      heading: 'Four Stages from Site Requirement to GST Invoice',
      steps: [
        {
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
  },
  safeguards: {
    eyebrow: 'Operational Safeguards',
    title: 'Built-In Controls Across Every Site & Shift',
    intro:
      'Standardized checks keep site deployment predictable for facility teams and fair for technicians.',
    items: [
      {
        code: 'KYC',
        tone: 'amber',
        title: 'Document & Identity Verification',
        text: 'Registrations and uploaded credentials are reviewed before activation so clients work with vetted personnel.',
      },
      {
        code: 'GPS',
        tone: 'teal',
        title: 'Location & Shift Attendance',
        text: 'Daily check-ins, site codes, leave logs, and work-order updates stay tied to each shift for accurate billing and payroll runs.',
      },
      {
        code: 'GST',
        tone: 'dark',
        title: 'Work Orders & GST Invoicing',
        text: 'Approved quotations convert into structured work orders with attendance-backed invoices, receivables tracking, and clear payment records.',
      },
    ],
  },
  faq: {
    eyebrow: 'Quick Answers',
    title: 'Frequently Asked Questions',
    faqs: [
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
    ],
  },
  closing: {
    title: 'Ready to deploy crew or join as a technician?',
    text: 'Request a site quotation or connect with our operations desk for onboarding assistance.',
    cta: { label: 'Request Quotation →', href: '/#quote-section' },
  },
};

export const HOW_IT_WORKS_CHOICES = { tone: HOW_IT_WORKS_TONES };
