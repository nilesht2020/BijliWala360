/** Starting text of the Service enquiry page, shown until an admin saves it in Website › Site content. */
export const SERVICE_ENQUIRY_DEFAULT = {
  seo: {
    title: 'Request a Quote for Your Site',
    description:
      'Tell us the trade, site location, headcount and start date to get a quotation for verified technical manpower.',
    keywords: '',
  },
  /**
   * Wording per page that opens the enquiry: from Services (service), Industries (industry) or
   * Electrical services (electrical). Each has its own browser title and description.
   */
  variants: {
    service: {
      title: 'Request a Quote for Your Site',
      description:
        'Tell us the trade, site location, headcount and start date to get a quotation for verified technical manpower.',
      eyebrow: 'Service Enquiry',
      heading: 'Request a Quote for Your Site',
      intro: '',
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
  },
  common: {
    serviceNextNote: 'Next: confirm site details & submit',
    nameLabel: 'Company / Full Name *',
    mobileLabel: 'Mobile Number (+91) *',
    mobilePlaceholder: '+91 98XXXXXXXX',
    tradeLabel: 'Trade / Service *',
    industryLabel: 'Industry Sector *',
    roleLabel: 'Electrical Role Required *',
    durationLabel: 'Engagement Duration',
    durations: ['Daily', 'Weekly', 'Monthly'],
    defaultDuration: 'Monthly',
    startDateLabel: 'Start Date',
    startDateRequiredLabel: 'Start Date *',
    agreementBefore: 'By continuing, you agree to our',
    termsLabel: 'Terms & Conditions',
    agreementJoin: 'and',
    privacyLabel: 'Privacy Policy',
  },
};
