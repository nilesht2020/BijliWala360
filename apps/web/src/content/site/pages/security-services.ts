import type { TECHNICAL_MANPOWER_DEFAULT } from './technical-manpower';

/** Starting text of the Security services page, shown until an admin saves it in Website › Site content. */
export const SECURITY_SERVICES_TONES = ['dark', 'teal', 'amber'] as const;
export const SECURITY_SERVICES_ROLE_GROUPS = ['guarding', 'command'] as const;

export const SECURITY_SERVICES_DEFAULT: typeof TECHNICAL_MANPOWER_DEFAULT = {
  seo: {
    title: 'Security services',
    description:
      'Background-verified security guards, supervisors and access-control staff for construction sites, plants, offices and commercial properties. Daily, weekly and monthly shift deployments.',
    keywords: '',
  },
  hero: {
    breadcrumbParent: 'Our services',
    breadcrumbCurrent: 'Security services',
    title: 'Security services',
    lead: 'Background-verified security guards, supervisors and access-control staff for **construction sites, plants, offices and commercial properties**. Daily, weekly and monthly shift deployments supported.',
    hireButton: 'Hire now',
    secondaryCta: { label: 'Join as security staff', href: '/login/technician' },
    highlights: [
      {
        title: 'Gate & Perimeter',
        tone: 'dark',
        text: 'Visitor logs, material entry & night patrols',
      },
      {
        title: '24×7 Shift Coverage',
        tone: 'teal',
        text: 'Day, night & rotational post supervision',
      },
      {
        title: 'Daily Attendance',
        tone: 'amber',
        text: 'Tracked daily & approved before billing',
      },
    ],
    cardTitle: '{count} Security Roles Supplied',
    cardBadge: 'Daily · Weekly · Monthly',
  },
  sponsoredBar: {
    label: 'Ad · Security Partner',
    text: '**IP CCTV Kits, Boom Barriers, Biometric Turnstiles & Fire Gear** — deployed for plants, warehouses and active sites.',
    link: { label: 'Advertise', href: '/advertise' },
  },
  roles: {
    eyebrow: 'Security Trade Crew',
    title: 'Roles we supply',
    intro: 'Select a role to request a quotation tailored to your headcount, dates, and shift schedule.',
    allFilter: 'All Roles ({count})',
    /** The filter buttons after "All roles": each shows the roles of its group. */
    groupFilters: [
      { group: 'guarding', label: 'Gate & Guarding' },
      { group: 'command', label: 'Monitoring & Command' },
    ],
    searchLabel: 'Search roles',
    searchPlaceholder: 'Search roles…',
    noMatch: 'No roles match your search.',
    hireLabel: 'Hire now →',
    /** Group "guarding" or "command" decides which filter shows the role. */
    items: [
      {
        role: 'Security Guard',
        group: 'guarding',
        badge: 'Core Post',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail:
          'Gate duty, visitor logging, material verification and perimeter watch for residential, retail and site posts.',
      },
      {
        role: 'Security Supervisor',
        group: 'command',
        badge: 'Leadership',
        engagements: ['Weekly', 'Monthly'],
        detail:
          'Shift briefings, guard attendance audits, incident escalation and coordination with site managers.',
      },
      {
        role: 'CCTV & Control Room Operator',
        group: 'command',
        badge: 'Monitoring',
        engagements: ['Monthly'],
        detail: 'Live camera monitoring, alarm logs, NVR/VMS health checks and shift reporting.',
      },
      {
        role: 'Gate & Access Control Officer',
        group: 'guarding',
        badge: 'Entry Ops',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail:
          'Vehicle screening, contractor pass issuance, boom-barrier handling and dock entry discipline.',
      },
      {
        role: 'Patrolling & Night Guard',
        group: 'guarding',
        badge: 'Night Shift',
        engagements: ['Daily', 'Weekly', 'Monthly'],
        detail: 'Scheduled checkpoint rounds, lighting/fence checks and after-hours asset protection.',
      },
      {
        role: 'Fire & Safety Marshal',
        group: 'command',
        badge: 'Compliance',
        engagements: ['Weekly', 'Monthly'],
        detail: 'Hot-work watch, extinguisher checks, evacuation readiness and HSE support on active sites.',
      },
    ],
  },
  staffingBanner: {
    badge: 'AD SLOT',
    eyebrow: 'Sponsored · Perimeter Audits, Night Patrols & Shift Guards',
    title: 'Need Multi-Shift Guards, Control Room Staff or Site Supervisors?',
    text: 'Pair verified security personnel with structured daily attendance approval and clear post instructions.',
    hireButton: 'Hire now',
    secondaryCta: { label: 'Book Ad Slot', href: '/advertise' },
  },
  steps: {
    eyebrow: 'Simple 4-Step Process',
    title: 'How it works',
    intro: 'From sharing your security post requirement to daily attendance approval and billing.',
    items: [
      {
        title: 'Share your requirement',
        text: 'Post count, headcount, shift hours and dates—whether for short-term site cover or monthly deployment.',
      },
      {
        title: 'Quotation & work order',
        text: 'We send a quotation and post deployment plan for sign-off, usually within one working day.',
      },
      {
        title: 'Matched & deployed',
        text: 'Verified guards and supervisors are briefed and deployed to your site on schedule.',
      },
      {
        title: 'Daily attendance & billing',
        text: 'Shift attendance is tracked daily; you approve it before billing.',
      },
    ],
  },
  faq: {
    eyebrow: 'Security Hiring FAQs',
    title: 'Questions',
    faqs: [
      {
        q: 'Are your security guards verified?',
        a: 'Identity, address and prior deployment records are checked during onboarding before assignment.',
      },
      {
        q: 'Can you cover 24×7 rotating shifts?',
        a: 'Yes. Day, night and 24×7 multi-post rotations are supported with supervisor oversight.',
      },
    ],
  },
  cta: {
    eyebrow: 'Security Manpower Desk',
    title: 'Need verified security staff on site?',
    text: 'Tell us the post count, headcount, shift schedule and site location, and we send an itemised quotation and deployment plan, usually within one working day.',
    button: 'Hire now',
  },
};

export const SECURITY_SERVICES_CHOICES = {
  tone: SECURITY_SERVICES_TONES,
  group: SECURITY_SERVICES_ROLE_GROUPS,
};
