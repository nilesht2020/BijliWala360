/** Starting text of the Advertise page, shown until an admin saves it in Website › Site content. */
export const ADVERTISE_TONES = ['amber', 'teal', 'slate', 'dark'] as const;
export const ADVERTISE_STEP_ICONS = ['register', 'book', 'pay', 'track'] as const;

export const ADVERTISE_DEFAULT = {
  seo: {
    title: 'Advertise with us',
    description:
      'Put your equipment, switchgear, pumps, HVAC systems, safety supplies or trade services in front of decision-makers, facility teams and technical crews across India.',
    keywords: '',
  },
  hero: {
    badge: 'B2B & Trade Advertising',
    title: 'Advertise on **BijliWala360**',
    lead: 'Put your equipment, switchgear, pumps, HVAC systems, safety supplies, or trade services in front of **decision-makers, facility teams, and technical crews** across India.',
    formButton: 'Request Media Kit & Quote',
    signUpLabel: 'Start advertising',
    stats: [
      { value: '36 States', tone: 'dark', text: '& UTs coverage' },
      { value: '130+ Cities', tone: 'teal', text: 'City & hub targeting' },
      { value: 'GST Ready', tone: 'amber', text: 'Instant GST invoice' },
    ],
  },
  preview: {
    title: 'Live Placement Preview',
    badge: 'Interactive Mockup',
    adLabel: 'Ad · Sponsored',
    enquireLabel: 'Enquire Now →',
    slots: [
      {
        label: 'Strip Banner',
        tag: 'Top Announcement / Strip Banner',
        headline: 'Heavy-Duty LT/HT Switchgear, VFD Panels & Industrial Cables',
        copy: 'Direct B2B supply for manufacturing plants, commercial campuses, and contractor crews across India.',
        target: 'Target: Electrical · Manufacturing · Pan-India',
      },
      {
        label: 'In-Feed Card',
        tag: 'In-Section Sponsored Card',
        headline: 'Commercial HVAC Chillers, VRF Systems & Annual Maintenance',
        copy: 'Energy-efficient cooling solutions and preventive servicing for offices, hospitals, and retail hubs.',
        target: 'Target: HVAC · Commercial & Healthcare',
      },
      {
        label: 'Sector Spotlight',
        tag: 'City & Industry Takeover',
        headline: 'Industrial Pumps, Pipe Fittings & Site Safety Equipment',
        copy: 'Fast regional dispatch for plant shutdowns, utility upgrades, and active construction sites.',
        target: 'Target: Plumbing & Civil · Chennai, Mumbai, Pune',
      },
    ],
  },
  steps: {
    eyebrow: 'Advertiser Onboarding',
    title: 'How it works',
    intro: 'From registration and creative review to live delivery and dashboard analytics.',
    items: [
      {
        title: '1. Register your business',
        text: 'Sign up with your mobile number and tell us what you sell. Our team approves new advertisers.',
        icon: 'register',
      },
      {
        title: '2. Book your placements',
        text: 'Pick a package, the pages and dates for your banner, and the states and devices to reach.',
        icon: 'book',
      },
      {
        title: '3. Get approved and pay',
        text: 'We check every ad. Once approved, pay online and get a GST invoice straight away.',
        icon: 'pay',
      },
      {
        title: '4. Track results',
        text: 'Your ad goes live on its start date. See views, clicks and spend in your dashboard.',
        icon: 'track',
      },
    ],
  },
  placements: {
    eyebrow: 'Placement Formats',
    title: 'Where Your Brand Appears',
    intro:
      'Clean, high-visibility placements integrated across service, industry, location, and hiring pages.',
    items: [
      {
        name: 'Top & Mid-Page Banners',
        tag: 'High Visibility',
        tone: 'amber',
        text: 'Full-width sponsored strips placed above or between core sections on trade, location, and hiring pages.',
        points: [
          'Clear "Ad" label and direct CTA link',
          'Mobile and desktop responsive layout',
          'Ideal for equipment, tools & trade brands',
        ],
        cta: 'Select Banner Placement →',
      },
      {
        name: 'In-Section Sponsored Cards',
        tag: 'Contextual',
        tone: 'teal',
        text: 'Dedicated spotlight cards inside service grids, industry listings, and city hub pages for targeted recall.',
        points: [
          'Aligned with active trade or city context',
          'Supports lead or enquiry routing',
          'Great for facility suppliers & service brands',
        ],
        cta: 'Select Card Placement →',
      },
      {
        name: 'City & Industry Takeovers',
        tag: 'Dedicated',
        tone: 'slate',
        text: 'Focused presence across specific metro hubs (such as Mumbai, Chennai, Bengaluru, Pune) or industrial sectors.',
        points: [
          'Regional or sector-specific campaign focus',
          'Custom campaign duration & reporting',
          'Suitable for launches & regional drives',
        ],
        cta: 'Select Regional Placement →',
      },
    ],
    /** Extra choice on the inquiry form, after the placements above. */
    extraOption: 'Multi-Placement Package',
  },
  targeting: {
    eyebrow: 'Audience & Targeting',
    title: 'Target by Trade, Industry & City',
    intro: 'Align your message with the exact trades, industries, and locations your business serves.',
    groups: [
      {
        title: 'Trades & Categories',
        text: 'Reach buyers and crews across core technical categories:',
        tone: 'amber',
        chips: [
          'Electrical',
          'HVAC',
          'Security',
          'Civil & Mechanical',
          'Technical Manpower',
          'Industrial Manpower',
        ],
      },
      {
        title: 'Industry Sectors',
        text: 'Connect with organizations operating in:',
        tone: 'slate',
        chips: [
          'Manufacturing & Plants',
          'Commercial Offices',
          'Construction & Infra',
          'Retail & Warehousing',
          'Healthcare & Hospitality',
        ],
      },
      {
        title: 'Cities & Regions',
        text: 'Run pan-India campaigns or focus on key city hubs:',
        tone: 'teal',
        chips: ['Mumbai', 'Chennai', 'Bengaluru', 'Hyderabad', 'New Delhi', 'Pune'],
      },
    ],
  },
  packages: {
    eyebrow: 'Pricing',
    title: 'Packages',
    note: 'Prices are before GST.',
    loading: 'Loading packages…',
    empty: 'New packages are coming soon. Register now and we will let you know.',
    minBudgetLabel: 'Minimum budget',
    exclusiveNote: 'Exclusive: no other advertiser on your days.',
    signUpLabel: 'Create your advertiser account',
  },
  form: {
    eyebrow: 'Advertiser Inquiry',
    title: 'Plan Your Campaign on BijliWala360',
    intro:
      'Share your business details, preferred placement, and target regions to receive a media proposal with GST billing details.',
    nameLabel: 'Your Name *',
    namePlaceholder: 'e.g. Rajesh Kulkarni',
    companyLabel: 'Company / Brand Name *',
    companyPlaceholder: 'e.g. Bharat Switchgear & Controls',
    contactLabel: 'Work Email or Mobile (+91) *',
    contactPlaceholder: 'name@company.com or +91 98XXXXXXXX',
    placementLabel: 'Preferred Placement *',
    targetingLabel: 'Target States, Cities & Devices',
    defaultTargeting: 'Pan-India Targeting · Web & Mobile',
    durationLabel: 'Campaign Dates & Duration',
    durations: ['1 Month', '3 Months (Quarterly)', '6 Months', '12 Months (Annual)'],
    defaultDuration: '3 Months (Quarterly)',
    notesLabel: 'What You Sell, Target Pages & Notes',
    notesPlaceholder:
      'Tell us what you sell, preferred pages/dates, target states or devices, and desired landing URL...',
    note: 'GST-compliant invoices issued upon approval and payment.',
    button: 'Submit Campaign Inquiry',
    signUpLabel: 'Create your advertiser account →',
  },
};

export const ADVERTISE_CHOICES = { tone: ADVERTISE_TONES, icon: ADVERTISE_STEP_ICONS };
