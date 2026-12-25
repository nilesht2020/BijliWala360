/** Starting text of the Industries page, shown until an admin saves it in Website › Site content. */
export const INDUSTRY_GROUPS = ['industrial', 'commercial'] as const;
export const INDUSTRY_ICON_NAMES = [
  'manufacturing',
  'commercial',
  'construction',
  'retail-warehousing',
  'healthcare',
  'hospitality',
] as const;

export const INDUSTRIES_DEFAULT = {
  seo: {
    title: 'Industries we serve',
    description:
      'Electrical, plumbing, HVAC, civil/mechanical and shift manpower for manufacturing plants, offices, construction sites, healthcare, hospitality and retail.',
    keywords: '',
  },
  hero: {
    badge: 'Sectors We Serve',
    title: 'Industries & On-Site Environments',
    lead: 'Tailored electrical, plumbing, HVAC, civil/mechanical, and shift manpower deployments for **manufacturing plants, commercial offices, construction sites, healthcare, hospitality, and retail**.',
    searchLabel: 'Filter by Sector or Trade',
    searchPlaceholder: 'e.g. Manufacturing, Commercial, Hospital...',
    hubLabel: 'Active hub:',
    changeLabel: 'Change',
  },
  sponsoredBar: {
    label: 'Ad · Featured Partner',
    text: '**Your brand could appear here** — reach plant, facility and site managers across every sector we serve.',
    link: { label: 'Advertise with us →', href: '/advertise' },
  },
  sectors: {
    eyebrow: 'Sector Coverage',
    title: 'Industries We Support',
    allFilter: 'All Industries ({count})',
    industrialFilter: 'Industrial & Construction',
    commercialFilter: 'Commercial & Facilities',
    empty: 'No industries match your filter.',
    cardFooter: 'Single or crew deployment',
    cardButton: 'Request Quote →',
    /**
     * Also the sector list of the industry enquiry form. "id" is the sector's link name; group
     * "industrial" or "commercial" decides the filter; "img" is an image address.
     */
    items: [
      {
        id: 'manufacturing',
        group: 'industrial',
        title: 'Manufacturing & Plants',
        sector: 'Manufacturing & Industrial Plants',
        badge: 'Industrial & Shift Ops',
        description:
          'Shift electricians, panel & MCC technicians, pipe fitters, and helpers for continuous plant maintenance, shutdowns, and utility lines.',
        trades: ['Electrical & Panels', 'Pipe Fitters', 'Shift Manpower'],
        img: '/images/industries/manufacturing.webp',
        imgAlt: 'Manufacturing plant floor',
        icon: 'manufacturing',
      },
      {
        id: 'commercial',
        group: 'commercial',
        title: 'Commercial & Corporate',
        sector: 'Commercial Offices & Campuses',
        badge: 'Offices & Campuses',
        description:
          'Preventive HVAC servicing, electrical upkeep, interior carpentry/fit-outs, and security crews for office buildings and tech parks.',
        trades: ['HVAC & Cooling', 'Electrical', 'Carpentry & Security'],
        img: '/images/industries/commercial.webp',
        imgAlt: 'Commercial building',
        icon: 'commercial',
      },
      {
        id: 'construction',
        group: 'industrial',
        title: 'Construction & Infra',
        sector: 'Construction & Infrastructure Sites',
        badge: 'Project & Site Crews',
        description:
          'Wiremen, plumbers, pipe fitters, civil & mechanical crews, and site helpers for active build-outs, cabling, and water/drainage lines.',
        trades: ['Wiremen & Cabling', 'Plumbing & Piping', 'Civil & Helpers'],
        img: '/images/industries/construction.webp',
        imgAlt: 'Construction site',
        icon: 'construction',
      },
      {
        id: 'retail-warehousing',
        group: 'commercial',
        title: 'Retail & Warehousing',
        sector: 'Retail, Logistics & Warehousing',
        badge: 'Stores & Hubs',
        description:
          'Store electrical & lighting maintenance, racking/carpentry repairs, pump/water care, and shift security across retail and logistics hubs.',
        trades: ['Lighting & Wiring', 'Security & Shifts', 'Maintenance Crews'],
        img: '/images/industries/retail-warehousing.webp',
        imgAlt: 'Warehouse aisles in a distribution centre',
        icon: 'retail-warehousing',
      },
      {
        id: 'healthcare',
        group: 'commercial',
        title: 'Healthcare & Labs',
        sector: 'Healthcare & Critical Facilities',
        badge: 'Critical Facilities',
        description:
          'Reliable HVAC climate control, backup electrical & panel checks, plumbing & pump upkeep, and round-the-clock shift coverage.',
        trades: ['Climate & HVAC', 'Power & Pumps', '24×7 Shift Support'],
        img: '/images/industries/healthcare.webp',
        imgAlt: 'Healthcare facility',
        icon: 'healthcare',
      },
      {
        id: 'hospitality',
        group: 'commercial',
        title: 'Hospitality & Real Estate',
        sector: 'Hospitality & Residential Communities',
        badge: 'Properties & Complexes',
        description:
          'On-call plumbers, AC & cooling technicians, electricians, carpentry touch-ups, and security staff for hotels and residential complexes.',
        trades: ['Plumbing & Pumps', 'HVAC & Electrical', 'Security & Fit-Out'],
        img: '/images/industries/hospitality.webp',
        imgAlt: 'Hospitality property',
        icon: 'hospitality',
      },
    ],
  },
  multiSite: {
    badge: 'MULTI SITE',
    eyebrow: 'Multi-Site Facility & Plant Operations',
    title: 'Operating Across Multiple Locations or Shifts?',
    text: 'Consolidate trade technicians, daily attendance approval, and work-order billing under one workflow.',
    quoteButton: 'Request Multi-Site Quote',
    secondaryCta: { label: 'Book Ad Slot', href: '/advertise' },
  },
  steps: {
    eyebrow: 'Sector Onboarding',
    title: 'How Deployment Works',
    intro: 'Consistent execution across plants, offices, retail spaces, and active job sites.',
    items: [
      {
        title: 'Share Site & Trade Scope',
        text: 'Specify industry, roles, headcount, shifts, and start dates.',
      },
      {
        title: 'Quotation & Work Order',
        text: 'Review clear rates, billing units, and terms before deployment begins.',
      },
      { title: 'Verified Crew Matching', text: 'Matched technicians are confirmed for your location.' },
      {
        title: 'Attendance & Billing',
        text: 'Daily attendance logs are reviewed and approved prior to invoicing.',
      },
    ],
  },
};

export const INDUSTRIES_CHOICES = { group: INDUSTRY_GROUPS, icon: INDUSTRY_ICON_NAMES };
