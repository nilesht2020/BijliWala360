/** Starting text of the Request a quote page, shown until an admin saves it in Website › Site content. */
export const REQUEST_QUOTE_DEFAULT = {
  seo: {
    title: 'Request a quote',
    description:
      'Share your site location, trade, headcount and shift schedule. We reply with an itemised quotation including GST.',
    keywords: '',
  },
  hero: {
    badge: 'Direct Quotation & Site Deployment Desk',
    title: 'Request a Quote for Site Manpower & Field Services',
    lead: 'Share your project site location, the trade skills you need, headcount and shift schedule. We send a clear commercial quotation with signed work-order terms and GST-compliant billing.',
    signInBefore: 'Already a customer?',
    signInLabel: 'Sign in',
    signInAfter: 'to raise the enquiry from your company account.',
    hubLabel: 'Selected Site Hub',
    changeHubLabel: 'Change City / PIN',
    turnaround: 'Quotation usually within one working day',
  },
  form: {
    eyebrow: 'Site Requirement Form',
    title: 'Tell Us About Your Project & Manpower Need',
    requiredNote: 'All * fields are required',
    engagementLegend: '1. Select Engagement Type *',
    engagements: [
      { value: 'Daily / Shift Manpower', hint: 'Per-day shift deployment' },
      { value: 'Monthly Contract', hint: '26-day monthly roster' },
      { value: 'Project / AMC Scope', hint: 'Shutdowns & preventive AMC' },
    ],
    engagementError: 'Choose an engagement type.',
    detailsHeading: '2. Contact, Trade, Site & Shift Requirement',
    agreementBefore: 'By submitting, you agree to our',
    termsLabel: 'Terms & Conditions',
    agreementJoin: 'and',
    privacyLabel: 'Privacy Policy',
  },
  sidebar: {
    nextTitle: 'What Happens Next',
    nextSteps: [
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
    ],
    urgentEyebrow: 'Priority Site Mobilization',
    urgentTitle: 'Urgent Shutdown / Bulk Crew?',
    urgentText:
      'Need 15+ technicians or immediate breakdown support? Write **“Urgent”** in the work description and we prioritise your dispatch.',
  },
  advertise: {
    eyebrow: 'Brand & Product Visibility',
    title: 'Reach Businesses & Technical Teams Across India',
    text: 'Run targeted campaigns by placement, active dates and states, upload desktop and mobile creatives, and manage GST billing in the Advertiser portal.',
    primaryCta: { label: 'Start Advertising', href: '/advertise' },
    backLabel: 'Back to Quote Form',
  },
};
