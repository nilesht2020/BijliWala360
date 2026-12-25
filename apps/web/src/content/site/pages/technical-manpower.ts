/** Starting text of the Technical manpower page, shown until an admin saves it in Website › Site content. */
export const TECHNICAL_MANPOWER_TONES = ['dark', 'teal', 'amber'] as const;
export const TECHNICAL_MANPOWER_ROLE_GROUPS = ['mep', 'mgmt'] as const;

export const TECHNICAL_MANPOWER_DEFAULT = {
  seo: {
    title: 'Technical manpower',
    description:
      'Multi-trade technicians, MEP specialists, BMS operators and facility engineers for commercial sites. Daily, weekly and monthly shift deployments.',
    keywords: '',
  },
  hero: {
    breadcrumbParent: 'Our services',
    breadcrumbCurrent: 'Technical manpower services',
    title: 'Technical manpower',
    lead: 'Multi-trade technicians, MEP specialists, BMS operators and facility engineers for **offices, hospitals, malls, data centres and commercial sites**. Daily, weekly and monthly shift deployments supported.',
    hireButton: 'Hire now',
    secondaryCta: { label: 'Join as a technician', href: '/login/technician' },
    highlights: [
      {
        title: 'MEP & Multi-Trade',
        tone: 'dark',
        text: 'Electrical, plumbing, HVAC & general maintenance',
      },
      {
        title: 'Site & BMS Operations',
        tone: 'teal',
        text: 'DG, UPS, STP/WTP, fire panels & BMS desk',
      },
      {
        title: 'Daily Attendance',
        tone: 'amber',
        text: 'Tracked daily & approved before billing',
      },
    ],
    cardTitle: '{count} Technical Roles Supplied',
    cardBadge: 'Daily · Weekly · Monthly',
  },
  sponsoredBar: {
    label: 'Ad · Technical Partner',
    text: '**CMMS Tools, Diagnostic Meters, PPE Kits & Utility Spares** — ready for facility and MEP teams across India.',
    link: { label: 'Advertise', href: '/advertise' },
  },
  roles: {
    eyebrow: 'Technical Workforce',
    title: 'Roles we supply',
    intro: 'Select a role to request a quotation tailored to your headcount, dates, and shift schedule.',
    allFilter: 'All Roles ({count})',
    /** The filter buttons after "All roles": each shows the roles of its group. */
    groupFilters: [
      { group: 'mep', label: 'MEP & Utilities' },
      { group: 'mgmt', label: 'BMS & Engineering' },
    ],
    searchLabel: 'Search roles',
    searchPlaceholder: 'Search roles…',
    noMatch: 'No roles match your search.',
    hireLabel: 'Hire now →',
    /** Group "mep" or "mgmt" decides which filter shows the role. */
    items: [
      {
        role: 'Multi-Skilled Technician (MST)',
        group: 'mep',
        badge: 'Core MEP',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail:
          'Day-to-day electrical, plumbing, carpentry and basic HVAC troubleshooting for commercial sites.',
      },
      {
        role: 'BMS Operator',
        group: 'mgmt',
        badge: 'Automation',
        engagements: ['Monthly'],
        detail: 'Building management system monitoring, alarm response, trend logs and energy scheduling.',
      },
      {
        role: 'DG & Utility Operator',
        group: 'mep',
        badge: 'Utilities',
        engagements: ['Weekly', 'Monthly'],
        detail: 'Diesel generator, UPS, transformer checks, fuel logsheets and changeover operations.',
      },
      {
        role: 'STP / WTP Operator',
        group: 'mep',
        badge: 'Water Plant',
        engagements: ['Monthly'],
        detail: 'Sewage and water treatment plant dosing, pump monitoring, backwashing and daily readings.',
      },
      {
        role: 'Facility / Site Engineer',
        group: 'mgmt',
        badge: 'Engineering',
        engagements: ['Monthly'],
        detail:
          'Preventive maintenance planning, contractor and supplier coordination, snag lists and shift handovers.',
      },
      {
        role: 'Technical Site Coordinator',
        group: 'mgmt',
        badge: 'Coordination',
        engagements: ['Weekly', 'Monthly'],
        detail: 'Ticket dispatch, spares tracking, attendance verification and daily reporting to clients.',
      },
    ],
  },
  staffingBanner: {
    badge: 'AD SLOT',
    eyebrow: 'Sponsored · Multi-Site Facility Staffing & Shift Relievers',
    title: 'Need Dedicated MEP Engineers, BMS Desk or Utility Operators?',
    text: 'Combine multi-trade technicians under one work order with daily attendance approval and transparent monthly billing.',
    hireButton: 'Hire now',
    secondaryCta: { label: 'Book Ad Slot', href: '/advertise' },
  },
  steps: {
    eyebrow: 'Simple 4-Step Process',
    title: 'How it works',
    intro: 'From sharing your technical manpower requirement to daily attendance approval and billing.',
    items: [
      {
        title: 'Share your requirement',
        text: 'Skill mix, headcount, shifts, site and start date—whether short-term relief or monthly site staffing.',
      },
      {
        title: 'Quotation & work order',
        text: 'We send a quotation and a work order for sign-off, usually within one working day.',
      },
      {
        title: 'Matched & deployed',
        text: 'Verified technicians and engineers are matched, briefed and deployed to your site on schedule.',
      },
      {
        title: 'Daily attendance & billing',
        text: 'Attendance is tracked daily; you approve it before billing.',
      },
    ],
  },
  faq: {
    eyebrow: 'Technical Manpower FAQs',
    title: 'Questions',
    faqs: [
      {
        q: 'Can I hire multi-skilled technicians (MST) for commercial sites?',
        a: 'Yes. Our MSTs cover day-to-day electrical, plumbing, carpentry and basic HVAC troubleshooting across offices, malls and campuses.',
      },
      {
        q: 'Do you provide shift relievers and monthly contracts?',
        a: 'Yes. Daily relievers, weekly cover and full monthly facility deployments are all supported.',
      },
    ],
  },
  cta: {
    eyebrow: 'Technical Manpower Desk',
    title: 'Need technical manpower on site?',
    text: 'Tell us the roles, headcount, shift schedule and site location, and we send an itemised quotation and deployment plan, usually within one working day.',
    button: 'Hire now',
  },
};

export const TECHNICAL_MANPOWER_CHOICES = {
  tone: TECHNICAL_MANPOWER_TONES,
  group: TECHNICAL_MANPOWER_ROLE_GROUPS,
};
