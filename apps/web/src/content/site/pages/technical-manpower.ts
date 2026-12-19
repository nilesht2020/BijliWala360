/** Starting text of the Technical manpower page, shown until an admin saves it in Website › Site content. */
export const TECHNICAL_MANPOWER_TONES = ['amber', 'teal', 'slate'] as const;

export const TECHNICAL_MANPOWER_DEFAULT = {
  seo: {
    title: 'Hire technical manpower',
    description:
      'Share your technical manpower requirement. We reply with an itemised quotation including GST, usually within one working day.',
  },
  hero: {
    badge: 'Direct Requirement Intake',
    title: 'Hire technical manpower',
    lead: 'Share your requirement. We reply with a quotation, usually within one working day.',
    highlights: [
      {
        tone: 'amber',
        title: 'No Account Needed Upfront',
        text: 'Send your requirement directly; your company account is created when you accept the quotation.',
      },
      {
        tone: 'teal',
        title: 'Itemized Quotation Including GST',
        text: 'Rates reflect trade, city, shift, and duration—with every charge, including GST, shown clearly.',
      },
      {
        tone: 'slate',
        title: 'Fast Turnaround',
        text: 'Our team reviews your scope and sends a quotation, usually within one working day.',
      },
    ],
  },
  sidebarAd: {
    label: 'Ad',
    link: { label: 'Advertise here', href: '/advertise' },
    title: 'Industrial Switchgear, Pumps, HVAC & Site Safety Suppliers',
    text: 'Reach businesses hiring technical crews across India.',
  },
  form: {
    eyebrow: 'Requirement Form',
    title: 'Share your requirement',
    badge: 'No account required to start',
    nameLabel: 'Your Name / Company *',
    namePlaceholder: 'e.g. Apex Engineering & Facilities',
    mobileLabel: 'Mobile / WhatsApp (+91) *',
    mobilePlaceholder: '+91 98XXXXXXXX',
    tradeLabel: 'Trade / Service *',
    cityLabel: 'City & Site Location *',
    shiftLabel: 'Shift *',
    shifts: ['General / Day Shift', 'Night Shift', 'Rotational / Multi-Shift'],
    durationLabel: 'Duration & Headcount *',
    durations: ['Daily', 'Weekly', 'Monthly', 'Shutdown / Project'],
    defaultDuration: 'Monthly',
    detailsLabel: 'Requirement Details & Start Date',
    detailsPlaceholder:
      'Describe required skills, start date, shift timings, or work scope so we can prepare an accurate quotation...',
    note: 'Quotation includes all charges, including GST. Company account created upon acceptance.',
    button: 'Send Requirement',
  },
  faq: {
    eyebrow: 'Hiring FAQs',
    title: 'Before you ask',
    intro: 'Clear answers on getting started and how quotations are structured.',
    faqs: [
      {
        tone: 'amber',
        q: 'Do I need an account?',
        a: 'No. Send the requirement now; we create your company account when you accept the quotation.',
      },
      {
        tone: 'teal',
        q: 'What does it cost?',
        a: 'Rates depend on trade, city, shift and duration. The quotation shows every charge, including GST.',
      },
    ],
  },
  partnerBanner: {
    badge: 'ADS',
    eyebrow: 'Trade & Industrial Partner Spotlight',
    title: 'Supply Equipment, Tools, or Site Materials to Businesses?',
    text: 'Feature your brand on BijliWala360 hiring, industry, and location pages.',
    formButton: 'Send Requirement',
    secondaryCta: { label: 'Book Ad Slot', href: '/advertise' },
  },
};

export const TECHNICAL_MANPOWER_CHOICES = { tone: TECHNICAL_MANPOWER_TONES };
