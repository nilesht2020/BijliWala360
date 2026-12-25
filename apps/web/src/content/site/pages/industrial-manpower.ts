import type { TECHNICAL_MANPOWER_DEFAULT } from './technical-manpower';

/** Starting text of the Industrial manpower page, shown until an admin saves it in Website › Site content. */
export const INDUSTRIAL_MANPOWER_TONES = ['dark', 'teal', 'amber'] as const;
export const INDUSTRIAL_MANPOWER_ROLE_GROUPS = ['plant', 'warehouse'] as const;

export const INDUSTRIAL_MANPOWER_DEFAULT: typeof TECHNICAL_MANPOWER_DEFAULT = {
  seo: {
    title: 'Industrial manpower',
    description:
      'Shift operators, forklift drivers, loaders, packers, helpers and line supervisors for factories, warehouses and logistics hubs. Daily, weekly and monthly deployments.',
    keywords: '',
  },
  hero: {
    breadcrumbParent: 'Our services',
    breadcrumbCurrent: 'Industrial manpower services',
    title: 'Industrial manpower',
    lead: 'Shift operators, forklift drivers, loaders, packers, helpers and line supervisors for **factories, warehouses, logistics hubs and manufacturing plants**. Daily, weekly and monthly deployments supported.',
    hireButton: 'Hire now',
    secondaryCta: { label: 'Join as a worker', href: '/login/technician' },
    highlights: [
      {
        title: 'Plant & Line Crews',
        tone: 'dark',
        text: 'Machine operators, helpers & assembly support',
      },
      {
        title: 'Warehouse & MHE',
        tone: 'teal',
        text: 'Forklift, loading/unloading, dispatch & QA',
      },
      {
        title: 'Daily Attendance',
        tone: 'amber',
        text: 'Tracked daily & approved before billing',
      },
    ],
    cardTitle: '{count} Industrial Roles Supplied',
    cardBadge: 'Daily · Weekly · Monthly',
  },
  sponsoredBar: {
    label: 'Ad · Industrial Partner',
    text: '**Safety Shoes, High-Vis Vests, Pallets & Stretch Wrap** — supplied for plants, hubs and peak-season dispatches.',
    link: { label: 'Advertise', href: '/advertise' },
  },
  roles: {
    eyebrow: 'Industrial Workforce',
    title: 'Roles we supply',
    intro: 'Select a role to request a quotation tailored to your headcount, dates, and shift schedule.',
    allFilter: 'All Roles ({count})',
    /** The filter buttons after "All roles": each shows the roles of its group. */
    groupFilters: [
      { group: 'plant', label: 'Plant & Production' },
      { group: 'warehouse', label: 'Warehouse & Dispatch' },
    ],
    searchLabel: 'Search roles',
    searchPlaceholder: 'Search roles…',
    noMatch: 'No roles match your search.',
    hireLabel: 'Hire now →',
    /** Group "plant" or "warehouse" decides which filter shows the role. */
    items: [
      {
        role: 'Machine & Line Operator',
        group: 'plant',
        badge: 'Production',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail: 'Press, CNC, packaging and assembly line operation with shift logsheets and safety checks.',
      },
      {
        role: 'Forklift & MHE Operator',
        group: 'warehouse',
        badge: 'Material Handling',
        engagements: ['Weekly', 'Monthly'],
        detail:
          'Pallet stacking, racking, loading dock transfers and battery/fuel checks in hubs and plants.',
      },
      {
        role: 'Loader & Unloader Crew',
        group: 'warehouse',
        badge: 'Dispatch',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail:
          'Container/truck stuffing, destuffing, carton sorting and staging for peak-season dispatches.',
      },
      {
        role: 'Production & Packing Helper',
        group: 'plant',
        badge: 'Line Support',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail: 'Kitting, labelling, shrink-wrapping, feeding lines and housekeeping on shop floors.',
      },
      {
        role: 'Quality & Tally Checker',
        group: 'warehouse',
        badge: 'QC / Inventory',
        engagements: ['Weekly', 'Monthly'],
        detail: 'Batch counts, damage inspection, GRN/ASN verification and dispatch sign-offs.',
      },
      {
        role: 'Shift & Floor Supervisor',
        group: 'plant',
        badge: 'Operations',
        engagements: ['Monthly'],
        detail:
          'Multi-shift attendance tracking, target monitoring, PPE enforcement and escalation handling.',
      },
    ],
  },
  staffingBanner: {
    badge: 'AD SLOT',
    eyebrow: 'Sponsored · Peak-Season Ramp-Ups & 3-Shift Plant Coverage',
    title: 'Need Bulk Operators, Loaders or Shift Supervisors on Short Notice?',
    text: 'Deploy verified industrial crews with daily attendance sign-off and consolidated work-order billing.',
    hireButton: 'Hire now',
    secondaryCta: { label: 'Book Ad Slot', href: '/advertise' },
  },
  steps: {
    eyebrow: 'Simple 4-Step Process',
    title: 'How it works',
    intro: 'From sharing your industrial manpower requirement to daily attendance approval and billing.',
    items: [
      {
        title: 'Share your requirement',
        text: 'Roles, headcount, shifts, plant/hub location and dates—for peak surges or monthly contracts.',
      },
      {
        title: 'Quotation & work order',
        text: 'We send a quotation and a work order for sign-off, usually within one working day.',
      },
      {
        title: 'Matched & deployed',
        text: 'Verified workers are matched, briefed on safety and deployed to your facility on schedule.',
      },
      {
        title: 'Daily attendance & billing',
        text: 'Attendance is tracked daily; you approve it before billing.',
      },
    ],
  },
  faq: {
    eyebrow: 'Industrial Hiring FAQs',
    title: 'Questions',
    faqs: [
      {
        q: 'Can you support seasonal or peak-season warehouse ramps?',
        a: 'Yes. Daily, weekly and monthly deployments allow you to scale loaders, packers and MHE operators up or down.',
      },
      {
        q: 'Are forklift operators experience-checked?',
        a: 'Yes. Licence validity and prior warehouse/plant handling experience are verified during onboarding.',
      },
    ],
  },
  cta: {
    eyebrow: 'Industrial Manpower Desk',
    title: 'Need industrial manpower on site?',
    text: 'Tell us the roles, headcount, shift schedule and facility location, and we send an itemised quotation and deployment plan, usually within one working day.',
    button: 'Hire now',
  },
};

export const INDUSTRIAL_MANPOWER_CHOICES = {
  tone: INDUSTRIAL_MANPOWER_TONES,
  group: INDUSTRIAL_MANPOWER_ROLE_GROUPS,
};
