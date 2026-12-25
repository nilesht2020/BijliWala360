/** Starting text of the Services page, shown until an admin saves it in Website › Site content. */
export const SERVICES_TONES = ['amber', 'teal', 'slate'] as const;

export const SERVICES_DEFAULT = {
  seo: {
    title: 'Services',
    description:
      'Browse verified technical trades and on-site manpower services: electrical, HVAC, carpentry, security and more, with shift attendance and GST billing.',
    keywords: '',
  },
  hero: {
    badge: 'Service Catalogue & Trade Skills',
    title: 'Technical Trades & On-Site Manpower Services',
    lead: 'Browse verified service categories including **Electrical, HVAC, Carpentry, and Security**. Deploy single specialists or full site teams with radius matching, shift attendance, and GST billing.',
    searchLabel: 'Search Trade or Scope',
    searchPlaceholder: 'e.g. Electrician, VRF, Partitions, Guard...',
    locationLabel: 'Active location:',
    changeLabel: 'Change',
  },
  sponsoredBar: {
    label: 'Ad · Featured Partner',
    text: '**Your brand could appear here** — reach facility managers and site teams browsing our services.',
    link: { label: 'Advertise with us →', href: '/advertise' },
  },
  catalogue: {
    eyebrow: 'Starter Catalogue & Custom Trades',
    title: 'Available Trade Services',
    allFilter: 'All Services',
    loading: 'Loading services…',
    empty: 'No services match your filter. Try another category or clear the search box.',
    cardFooter: 'Radius & shift matched',
    cardButton: 'Request Quote →',
  },
  /** Card text per catalogue category, matched by the category's address name (slug). */
  categoryDetails: [
    {
      slug: 'electrical',
      tag: 'Electrical · Skill Verified',
      summary:
        'Licensed electricians and technical crews for LT/HT panels, distribution boards, industrial wiring, earthing, lighting systems, and fault diagnostics.',
      deliverables: [
        'Panel & switchboard maintenance',
        'Commercial & site wiring',
        'Earthing & safety checks',
        'Shift & breakdown support',
      ],
      scope: 'Panels, wiring, fault checks, lighting & electricians',
      billing: 'Day / Hour / Month',
    },
    {
      slug: 'hvac',
      tag: 'HVAC · Cooling & Climate',
      summary:
        'Certified HVAC technicians for split, cassette, ductable, and VRF systems, including preventive servicing, installation, gas charging, and airflow checks.',
      deliverables: [
        'AC installation & servicing',
        'VRF & commercial cooling care',
        'Refrigerant & filter checks',
        'Scheduled preventive AMC',
      ],
      scope: 'AC servicing, installation, cooling upkeep & repairs',
      billing: 'Day / Visit / Month',
    },
    {
      slug: 'carpentry',
      tag: 'Carpentry · Fit-Out & Repair',
      summary:
        'Skilled carpenters and site teams for office/retail fit-outs, modular workstations, partitions, door hardware, shelving, and ongoing maintenance.',
      deliverables: [
        'Partitions & workstation setup',
        'Doors, locks & hardware repair',
        'Retail & site interior upkeep',
        'Single or multi-person crews',
      ],
      scope: 'Site fit-outs, partitions, fixtures & woodwork repairs',
      billing: 'Day / Milestone / Month',
    },
    {
      slug: 'security',
      tag: 'Security · Site & Shift Ops',
      summary:
        'Shift-ready security personnel for commercial premises, sites, gates, and visitor/access monitoring with structured attendance and incident reporting.',
      deliverables: [
        'Day & night shift coverage',
        'Gate & access monitoring',
        'Site safety & patrol logs',
        'Multi-site team allocation',
      ],
      scope: 'Shift security, access control & site safety coverage',
      billing: 'Shift / Day / Month',
    },
  ],
  /** Card text for catalogue categories without their own entry above. */
  otherCategories: {
    tag: 'Verified Crew',
    deliverables: [
      'Document-verified technicians',
      'Daily, weekly or monthly deployment',
      'GPS / site-code attendance',
      'Attendance-backed GST invoices',
    ],
    scope: '',
    billing: 'Day / Month',
  },
  amcBanner: {
    badge: 'AMC',
    eyebrow: 'Facility Maintenance & Multi-Trade Crews',
    title: 'Need Scheduled Preventive Maintenance or Multi-Trade Site Crews?',
    text: 'Combine skilled technicians, shift coverage, and verified attendance logs under a single work order.',
    primaryCta: { label: 'Request AMC Quote', href: '/service-enquiry' },
    secondaryCta: { label: 'Book Ad Slot', href: '/advertise' },
  },
  deployment: {
    eyebrow: 'Flexible Fulfillment',
    title: 'How You Can Deploy Technical Talent',
    intro:
      'Choose individual verified professionals or full site crews depending on headcount, shift duration, and site scope.',
    models: [
      {
        tag: 'Individual Specialists',
        tagTone: 'amber',
        title: 'Verified Professionals',
        text: 'Document-verified technicians with declared skills, experience, travel radius, and working days. Ideal for targeted site roles and shift coverage.',
        bullets: [
          'Skill & document verification',
          'Radius & schedule availability checks',
          'GPS / QR check-in & leave tracking',
        ],
        primary: { label: 'Hire Professionals →', href: '/service-enquiry' },
        secondary: { label: 'Join as Pro', href: '/login/technician' },
      },
      {
        tag: 'Multi-Worker Teams',
        tagTone: 'teal',
        title: 'Site Crews',
        text: 'Several verified technicians assigned together under one work order for larger, multi-shift or multi-person site requirements.',
        bullets: [
          'Headcount-based allocation',
          'Attendance for every crew member',
          'One consolidated invoice',
        ],
        primary: { label: 'Request Crew Quote →', href: '/service-enquiry' },
        secondary: { label: 'How it works', href: '/how-it-works' },
      },
      {
        tag: 'Contract & Billing',
        tagTone: 'slate',
        title: 'Work Orders & GST Billing',
        text: 'Every engagement runs through structured quotations, signed work orders, confirmed attendance logs, and milestone or attendance-based invoicing.',
        bullets: [
          'Per-day, per-hour, or monthly rate units',
          'CGST + SGST or IGST tax handling',
          'SLA complaint tracking & post-job ratings',
        ],
        primary: { label: 'Start an Enquiry →', href: '/service-enquiry' },
        secondary: { label: 'See Matrix', href: '#comparison' },
      },
    ],
  },
  comparison: {
    eyebrow: 'Quick Reference',
    title: 'Service Scope & Billing Structure Overview',
    note: 'Rates & terms are finalized in formal quotations per site.',
    serviceColumn: 'Service / Trade',
    scopeColumn: 'Typical Scope',
    billingColumn: 'Billing Units',
    fulfilmentColumn: 'Fulfillment',
    actionColumn: 'Action',
    fulfilment: 'Professionals & Crews',
    button: 'Enquire',
  },
  advertise: {
    badge: 'Brand & Product Visibility',
    title: 'Reach Businesses & Technical Teams Across Service Categories',
    text: 'Run targeted campaigns across placements, select active dates & states, upload desktop and mobile creatives, and manage GST billing through the Advertiser portal.',
    primaryCta: { label: 'Start Advertising', href: '/advertise' },
    secondaryCta: { label: 'Request Service Quote', href: '/service-enquiry' },
  },
};

export const SERVICES_CHOICES = { tagTone: SERVICES_TONES };
