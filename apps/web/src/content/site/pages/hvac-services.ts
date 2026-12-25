import type { TECHNICAL_MANPOWER_DEFAULT } from './technical-manpower';

/** Starting text of the HVAC services page, shown until an admin saves it in Website › Site content. */
export const HVAC_SERVICES_TONES = ['dark', 'teal', 'amber'] as const;
export const HVAC_SERVICES_ROLE_GROUPS = ['installation', 'maintenance'] as const;

export const HVAC_SERVICES_DEFAULT: typeof TECHNICAL_MANPOWER_DEFAULT = {
  seo: {
    title: 'HVAC services',
    description:
      'Certified HVAC technicians, VRV/VRF specialists and ducting crews for installation, commissioning, breakdowns and preventive AMC maintenance. Daily, weekly and monthly deployments.',
    keywords: '',
  },
  hero: {
    breadcrumbParent: 'Our services',
    breadcrumbCurrent: 'HVAC services',
    title: 'HVAC services',
    lead: 'Certified HVAC technicians, VRV/VRF specialists and ducting crews for **installation, commissioning, breakdowns and preventive AMC maintenance**. Daily, weekly and monthly engagements supported across your sites.',
    hireButton: 'Hire now',
    secondaryCta: { label: 'Join as a technician', href: '/login/technician' },
    highlights: [
      {
        title: 'Installation & Ducting',
        tone: 'dark',
        text: 'VRV/VRF, split/cassette AC, GI ducting & piping',
      },
      {
        title: 'Chillers & Shift Ops',
        tone: 'teal',
        text: 'Preventive AMC, gas charging & breakdown shifts',
      },
      { title: 'Daily Attendance', tone: 'amber', text: 'Tracked daily & approved before billing' },
    ],
    cardTitle: '{count} HVAC Roles Supplied',
    cardBadge: 'Daily · Weekly · Monthly',
  },
  sponsoredBar: {
    label: 'Ad · HVAC Partner',
    text: '**VRV/VRF Units, Insulated Ducts, Copper Piping & Refrigerants** — supplied for commercial fit-outs and AMC shutdowns.',
    link: { label: 'Advertise', href: '/advertise' },
  },
  roles: {
    eyebrow: 'HVAC Crew',
    title: 'Roles we supply',
    intro: 'Select a role to request a quotation tailored to your headcount, dates, and shift schedule.',
    allFilter: 'All Roles ({count})',
    /** The filter buttons after "All roles": each shows the roles of its group. */
    groupFilters: [
      { group: 'installation', label: 'Installation & Ducting' },
      { group: 'maintenance', label: 'Maintenance & Plant Ops' },
    ],
    searchLabel: 'Search roles',
    searchPlaceholder: 'Search roles…',
    noMatch: 'No roles match your search.',
    hireLabel: 'Hire now →',
    /** Group "installation" or "maintenance" decides which filter shows the role. */
    items: [
      {
        role: 'HVAC Technician',
        group: 'maintenance',
        badge: 'AC Service',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail:
          'Split, cassette and ductable AC servicing, gas charging, fault finding and breakdown repairs.',
      },
      {
        role: 'VRV/VRF Specialist',
        group: 'installation',
        badge: 'VRV/VRF',
        engagements: ['Weekly', 'Monthly'],
        detail:
          'Outdoor/indoor unit installation, refrigerant piping, brazing, pressure testing and commissioning.',
      },
      {
        role: 'Chiller Operator',
        group: 'maintenance',
        badge: 'Plant Ops',
        engagements: ['Weekly', 'Monthly'],
        detail:
          'Chiller plant and cooling tower operation, shift logs, water treatment checks and AHU rounds.',
      },
      {
        role: 'Ducting Fitter',
        group: 'installation',
        badge: 'Ducting',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail: 'GI duct fabrication and erection, insulation, diffusers, dampers and leak sealing.',
      },
      {
        role: 'BMS / Controls Technician',
        group: 'maintenance',
        badge: 'Controls',
        engagements: ['Monthly'],
        detail: 'BMS points, thermostats, VFDs and sensor calibration for air-side and plant equipment.',
      },
      {
        role: 'HVAC Helper',
        group: 'installation',
        badge: 'Support',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail: 'Material handling, unit shifting, support for installation crews and site housekeeping.',
      },
    ],
  },
  staffingBanner: {
    badge: 'AD SLOT',
    eyebrow: 'Sponsored · Air Balancing, Coil Flushing & Chiller AMC',
    title: 'Need Seasonal HVAC Servicing, Chiller Operators or Duct Crews?',
    text: 'Pair certified technicians and plant operators with structured daily attendance approval and clear work orders.',
    hireButton: 'Hire now',
    secondaryCta: { label: 'Book Ad Slot', href: '/advertise' },
  },
  steps: {
    eyebrow: 'Simple 4-Step Process',
    title: 'How it works',
    intro: 'From sharing your HVAC manpower requirement to daily attendance approval and billing.',
    items: [
      {
        title: 'Share your requirement',
        text: 'Trade, headcount, site and dates—whether for a single day, weekly coverage, or monthly AMC.',
      },
      {
        title: 'Quotation & work order',
        text: 'We send a quotation and a work order for sign-off, usually within one working day.',
      },
      {
        title: 'Matched & deployed',
        text: 'Verified HVAC specialists are matched, confirmed and deployed to your site on schedule.',
      },
      {
        title: 'Daily attendance & billing',
        text: 'Attendance is tracked daily; you approve it before billing.',
      },
    ],
  },
  faq: {
    eyebrow: 'HVAC Hiring FAQs',
    title: 'Questions',
    faqs: [
      {
        q: 'Do you supply VRV/VRF and chiller technicians?',
        a: 'Yes. We match technicians with trade experience across split/cassette ACs, VRV/VRF systems, AHUs and chiller plants.',
      },
      {
        q: 'Can I hire for a single day or shutdown?',
        a: 'Yes. Daily, weekly and monthly engagements are all supported.',
      },
    ],
  },
  cta: {
    eyebrow: 'HVAC Manpower Desk',
    title: 'Need skilled HVAC people on site?',
    text: 'Tell us the trade, headcount, shift schedule and site location, and we send an itemised quotation and work-order plan, usually within one working day.',
    button: 'Hire now',
  },
};

export const HVAC_SERVICES_CHOICES = {
  tone: HVAC_SERVICES_TONES,
  group: HVAC_SERVICES_ROLE_GROUPS,
};
