/** Starting text of the Electrical services page, shown until an admin saves it in Website › Site content. */
export const ELECTRICAL_TONES = ['dark', 'teal', 'amber'] as const;
export const ELECTRICAL_ROLE_GROUPS = ['core', 'ops'] as const;

export const ELECTRICAL_DEFAULT = {
  seo: {
    title: 'Electrical services',
    description:
      'Licensed electricians, wiremen and maintenance technicians for installation, breakdowns and preventive maintenance. Daily, weekly and monthly engagements.',
    keywords: '',
  },
  hero: {
    breadcrumbParent: 'Our services',
    breadcrumbCurrent: 'Electrical services',
    title: 'Electrical services',
    lead: 'Licensed electricians, wiremen and maintenance technicians for **installation, breakdowns and preventive maintenance**. Daily, weekly and monthly engagements supported across your sites.',
    hireButton: 'Hire now',
    hireRole: 'Electrician',
    secondaryCta: { label: 'Join as a technician', href: '/login/technician' },
    highlights: [
      {
        title: 'Installation & Fit-Out',
        tone: 'dark',
        text: 'Wiring, fittings, DB, panel & conduit work',
      },
      {
        title: 'Breakdowns & Shift Ops',
        tone: 'teal',
        text: 'Preventive & breakdown maintenance on shift',
      },
      {
        title: 'Daily Attendance',
        tone: 'amber',
        text: 'Tracked daily & approved before billing',
      },
    ],
    photo: '/images/hero/electrical-panel.webp',
    photoAlt: 'Electrical technician working on a distribution board and panels',
    photoTitle: '{count} Electrical Roles Supplied',
    photoBadge: 'Daily · Weekly · Monthly',
  },
  sponsoredBar: {
    label: 'Ad · Electrical Partner',
    text: '**Your brand could appear here** — reach site teams hiring electricians, panel technicians and wiremen.',
    link: { label: 'Advertise with us →', href: '/advertise' },
  },
  roles: {
    eyebrow: 'Electrical Trade Crew',
    title: 'Roles we supply',
    intro:
      'Select a role to prefill your site enquiry and request a quotation tailored to your headcount, dates, and shift schedule.',
    allFilter: 'All Roles ({count})',
    coreFilter: 'Wiring & Panels',
    opsFilter: 'Maintenance & Support',
    cardFooter: 'Daily · Weekly · Monthly',
    hireLabel: 'Hire {role} →',
    /** Also the role list of the electrical enquiry form. Group "core" or "ops" decides the filter. */
    items: [
      {
        role: 'Electrician',
        group: 'core',
        badge: 'Core Trade',
        scope: 'Wiring, fittings, DB and panel work.',
        detail:
          'Handles distribution board work, electrical fittings, wiring execution, and general site electrical tasks.',
      },
      {
        role: 'Maintenance electrician',
        group: 'ops',
        badge: 'Shift & AMC',
        scope: 'Preventive and breakdown maintenance on shift.',
        detail:
          'Keeps ongoing site operations running with scheduled preventive checks and rapid fault/breakdown response.',
      },
      {
        role: 'Panel technician',
        group: 'core',
        badge: 'Panels & MCC',
        scope: 'LT panels, MCCs and control wiring.',
        detail:
          'Focused on low-tension panels, motor control centres, control circuits, and panel commissioning/upkeep.',
      },
      {
        role: 'Wireman',
        group: 'core',
        badge: 'Cabling & Conduit',
        scope: 'Conduit, cabling and termination.',
        detail:
          'Executes conduit routing, cable laying, dressing, and terminations across commercial and site layouts.',
      },
      {
        role: 'Electrical supervisor',
        group: 'ops',
        badge: 'Site & Safety',
        scope: 'Site supervision and safety.',
        detail:
          'Coordinates electrical crew workflow, checks workmanship and site safety compliance, and supports daily operations.',
      },
      {
        role: 'Helper',
        group: 'ops',
        badge: 'Crew Support',
        scope: 'Support for electrical crews.',
        detail:
          'Assists electricians, wiremen, and panel technicians with material handling, shifting, and site prep.',
      },
    ],
  },
  auditBanner: {
    badge: 'AUDIT',
    eyebrow: 'Testing, Earthing & Electrical Safety',
    title: 'Need Periodic Electrical Audits, Earthing Checks or Shift Electricians?',
    text: 'Pair licensed electricians and supervisors with structured daily attendance approval and clear work orders.',
    hireButton: 'Hire Supervisor & Crew',
    hireRole: 'Electrical supervisor',
    secondaryCta: { label: 'Book Ad Slot', href: '/advertise' },
  },
  steps: {
    eyebrow: 'Simple 4-Step Process',
    title: 'How it works',
    intro: 'From sharing your electrical manpower requirement to daily attendance approval and billing.',
    items: [
      {
        title: 'Share your requirement',
        text: 'Trade, headcount, site and dates—whether you need a single day, weekly coverage, or monthly deployment.',
      },
      {
        title: 'Quotation & work order',
        text: 'We send a quotation and a work order for sign-off, usually within one working day.',
      },
      {
        title: 'Matched & deployed',
        text: 'Verified people are matched, confirmed and deployed to your site on schedule.',
      },
      {
        title: 'Daily attendance & billing',
        text: 'Attendance is tracked daily; you approve it before billing.',
      },
    ],
  },
  faq: {
    eyebrow: 'Electrical Hiring FAQs',
    title: 'Questions',
    faqs: [
      {
        q: 'Are your electricians licensed?',
        a: 'Licences and certificates are checked during verification where the job requires them.',
      },
      {
        q: 'Can I hire for a single day?',
        a: 'Yes. Daily, weekly and monthly engagements are all supported.',
      },
    ],
  },
};

export const ELECTRICAL_CHOICES = { tone: ELECTRICAL_TONES, group: ELECTRICAL_ROLE_GROUPS };
