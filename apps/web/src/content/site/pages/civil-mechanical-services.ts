import type { TECHNICAL_MANPOWER_DEFAULT } from './technical-manpower';

/** Starting text of the Civil & mechanical services page, shown until an admin saves it in Website › Site content. */
export const CIVIL_MECHANICAL_TONES = ['dark', 'teal', 'amber'] as const;
export const CIVIL_MECHANICAL_ROLE_GROUPS = ['civil', 'mechanical'] as const;

export const CIVIL_MECHANICAL_DEFAULT: typeof TECHNICAL_MANPOWER_DEFAULT = {
  seo: {
    title: 'Civil & mechanical services',
    description:
      'Masons, bar-benders, fabricators, fitters and site supervisors for structural fit-outs, repairs, fabrication and mechanical maintenance. Daily, weekly and monthly deployments.',
    keywords: '',
  },
  hero: {
    breadcrumbParent: 'Our services',
    breadcrumbCurrent: 'Civil & mechanical services',
    title: 'Civil & mechanical services',
    lead: 'Masons, bar-benders, fabricators, fitters and site supervisors for **structural fit-outs, repairs, fabrication and mechanical maintenance**. Daily, weekly and monthly deployments supported across your sites.',
    hireButton: 'Hire now',
    secondaryCta: { label: 'Join as a technician', href: '/login/technician' },
    highlights: [
      { title: 'Civil & Masonry', tone: 'dark', text: 'Blockwork, plastering, waterproofing & repairs' },
      {
        title: 'Fabrication & Fitters',
        tone: 'teal',
        text: 'Structural steel, welding, rigging & millwrights',
      },
      { title: 'Daily Attendance', tone: 'amber', text: 'Tracked daily & approved before billing' },
    ],
    cardTitle: '{count} Civil & Mechanical Roles Supplied',
    cardBadge: 'Daily · Weekly · Monthly',
  },
  sponsoredBar: {
    label: 'Ad · Site Partner',
    text: '**Rebar Couplers, Welding Consumables, Anchors & Rigging Gear** — supplied for commercial and industrial sites.',
    link: { label: 'Advertise', href: '/advertise' },
  },
  roles: {
    eyebrow: 'Civil & Mechanical Crew',
    title: 'Roles we supply',
    intro: 'Select a role to request a quotation tailored to your headcount, dates, and shift schedule.',
    allFilter: 'All Roles ({count})',
    /** The filter buttons after "All roles": each shows the roles of its group. */
    groupFilters: [
      { group: 'civil', label: 'Civil & Masonry' },
      { group: 'mechanical', label: 'Mechanical & Welding' },
    ],
    searchLabel: 'Search roles',
    searchPlaceholder: 'Search roles…',
    noMatch: 'No roles match your search.',
    hireLabel: 'Hire now →',
    /** Group "civil" or "mechanical" decides which filter shows the role. */
    items: [
      {
        role: 'Civil Mason',
        group: 'civil',
        badge: 'Masonry',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail: 'Brick/AAC blockwork, plastering, flooring, tile fixing and structural patch repairs.',
      },
      {
        role: 'Bar Bender & Shuttering Crew',
        group: 'civil',
        badge: 'RCC Work',
        engagements: ['Weekly', 'Monthly'],
        detail: 'Rebar cutting/bending, formwork erection, alignment and slab/column prep.',
      },
      {
        role: 'Structural Steel Fabricator',
        group: 'mechanical',
        badge: 'Fabrication',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail: 'Sheds, trusses, platforms, handrails, cutting/grinding and site erection.',
      },
      {
        role: 'Mechanical & Millwright Fitter',
        group: 'mechanical',
        badge: 'Equipment',
        engagements: ['Weekly', 'Monthly'],
        detail: 'Pump/motor alignment, bearing replacement, conveyor servicing and gearbox checks.',
      },
      {
        role: 'Certified Welder (ARC / MIG / TIG)',
        group: 'mechanical',
        badge: 'Welding',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail: 'Structural and process pipe welding, joint prep and shutdown repair support.',
      },
      {
        role: 'Civil & Mechanical Supervisor',
        group: 'civil',
        badge: 'Site Lead',
        engagements: ['Monthly'],
        detail:
          'Drawing reading, crew allocation, daily progress logs, safety checks and attendance sign-off.',
      },
    ],
  },
  staffingBanner: {
    badge: 'AD SLOT',
    eyebrow: 'Sponsored · Shutdown Fabrication, Retrofits & Civil Repairs',
    title: 'Need Masons, Fabricators or Millwright Fitters for a Site Window?',
    text: 'Pair verified civil and mechanical crews with structured daily attendance approval and clear work orders.',
    hireButton: 'Hire now',
    secondaryCta: { label: 'Book Ad Slot', href: '/advertise' },
  },
  steps: {
    eyebrow: 'Simple 4-Step Process',
    title: 'How it works',
    intro: 'From sharing your civil or mechanical requirement to daily attendance approval and billing.',
    items: [
      {
        title: 'Share your requirement',
        text: 'Trade, headcount, site and dates—whether for a single day, weekly shutdown, or monthly deployment.',
      },
      {
        title: 'Quotation & work order',
        text: 'We send a quotation and a work order for sign-off, usually within one working day.',
      },
      {
        title: 'Matched & deployed',
        text: 'Verified crews are matched, confirmed and deployed to your site on schedule.',
      },
      {
        title: 'Daily attendance & billing',
        text: 'Attendance is tracked daily; you approve it before billing.',
      },
    ],
  },
  faq: {
    eyebrow: 'Civil & Mechanical FAQs',
    title: 'Questions',
    faqs: [
      {
        q: 'Can I hire civil and mechanical trades together on one work order?',
        a: 'Yes. You can combine masons, fabricators, fitters and supervisors under a single quote and attendance log.',
      },
      {
        q: 'Do crews bring basic PPE and hand tools?',
        a: 'Standard personal gear and trade basics are coordinated upfront; heavy plant or specialised welding sets are noted in the quote.',
      },
    ],
  },
  cta: {
    eyebrow: 'Civil & Mechanical Desk',
    title: 'Need civil & mechanical crews on site?',
    text: 'Tell us the trade, headcount, shift schedule and site location, and we send an itemised quotation and work-order plan, usually within one working day.',
    button: 'Hire now',
  },
};

export const CIVIL_MECHANICAL_CHOICES = {
  tone: CIVIL_MECHANICAL_TONES,
  group: CIVIL_MECHANICAL_ROLE_GROUPS,
};
