import type { BlogContent } from '@bijliwala/contracts';

/**
 * Starting text of /blog, shown until an admin saves it in Website › Site content. Photos are the
 * site's own Unsplash copies (credited in public/images/hero/CREDITS.md).
 */
export const BLOG_DEFAULT: BlogContent = {
  seo: {
    title: 'Blog & Field Guides',
    description:
      'Field notes on crew mobilization, shift attendance tracking, GST work orders and technician verification from BijliWala360.',
    keywords: '',
  },
  eyebrow: 'Insights · Field Operations & Workforce',
  title: 'Guides for Technical Manpower, Site Ops & Billing',
  intro:
    'Actionable field notes on crew mobilization, shift attendance tracking, GST work orders, and technician verification.',
  categories: [
    { key: 'field-ops', label: 'Field Ops' },
    { key: 'billing', label: 'Billing & GST' },
    { key: 'trades', label: 'Trades & AMC' },
    { key: 'partners', label: 'Technicians & Crews' },
  ],
  posts: [
    {
      slug: 'gps-site-attendance',
      featured: true,
      category: 'field-ops',
      date: '12 Dec 2026',
      readTime: '5 min read',
      title: 'How GPS & Site-Code Attendance Keeps Multi-Site Crews Accountable',
      excerpt:
        'A practical breakdown of shift check-ins, leave tracking, and supervisor approvals across distributed commercial and industrial projects.',
      image: '/images/hero/electrical-panel.webp',
      imageAlt: 'Technician working on an electrical panel',
      html: '<p>For businesses running electricians, HVAC specialists and technical crews across several sites, attendance is not just an HR record. It decides whether work orders stay on schedule and whether invoices and payouts go out on time.</p><h2>1. Why Manual Timesheets Slow Down Multi-Site Operations</h2><p>Paper registers, chat messages and end-of-month spreadsheets leave operations leads guessing who actually reached which site, and when. Disputes surface only after the billing cycle has closed.</p><p>Every day an attendance sheet waits for correction is a day the client invoice and the technician payout also wait.</p><h2>2. Combining GPS Coordinates With Site Check-In Codes</h2><p>Pairing a mobile GPS check with a code that is only shown at the site gives each shift a record that is hard to dispute:</p><ul><li><strong>Verified Presence:</strong> the check-in is accepted only near the site and with that day&#39;s site code.</li><li><strong>Cleaner Leave &amp; Shift Logs:</strong> absences, half days and leave requests are recorded against the same shift, not in a separate chat.</li><li><strong>Multi-Worker Crew Clarity:</strong> supervisors see each crew member&#39;s arrival on one roster instead of a single headcount.</li></ul><h2>3. Connecting Approved Shifts to GST Invoicing &amp; Payroll</h2><p>Once a supervisor approves attendance against an active work order, the same approved days feed the client&#39;s GST invoice and the technician&#39;s payout, so finance never re-keys numbers.</p><blockquote><strong>Operational Takeaway:</strong> agree the check-in rules, shift timings and approval cut-offs with the client before the crew is mobilised, not after the first billing dispute.</blockquote><h2>4. Pre-Deployment Checklist for Site Supervisors</h2><p>Before the first shift, confirm the site PIN code and location, the shift timings, the reporting contact on site and the cut-off by which attendance must be approved each day.</p>',
      tags: '#FieldOps #GPSAttendance #WorkOrders #GSTBilling',
    },
    {
      slug: 'gst-work-orders-billing',
      featured: false,
      category: 'billing',
      date: '09 Dec 2026',
      readTime: '4 min read',
      title: 'Structuring Manpower Work Orders for Clean GST Invoicing & Reconciliation',
      excerpt:
        'Align shift rates, approved attendance days, and state-wise GST details upfront so finance teams close cycles without friction.',
      image: '/images/blog/billing-compliance.webp',
      imageAlt: 'GST invoicing and work order paperwork',
      html: '<p>Clear work-order terms eliminate ambiguity before a single technician steps onto a site. Specify shift timings, headcount rates, billing frequency, and applicable GST details early.</p><p>Linking approved attendance sheets directly to invoices ensures every billed day has a verifiable operational record.</p><p>Tracking receivables, partial settlements, and offline payment verifications in a unified ledger keeps finance and operations aligned.</p>',
      tags: '#GSTBilling #WorkOrders #Invoicing',
    },
    {
      slug: 'hvac-amc-checklists',
      featured: false,
      category: 'trades',
      date: '05 Dec 2026',
      readTime: '4 min read',
      title: 'Preventive HVAC & Electrical Maintenance Checklists for Peak Uptime',
      excerpt:
        'Reduce unexpected breakdowns in commercial offices, retail stores, and cooling plants with disciplined preventive routines.',
      image: '/images/hero/hvac-technician.webp',
      imageAlt: 'HVAC technician servicing a cooling unit',
      html: '<p>Emergency breakdowns cost significantly more than scheduled preventive checks—especially during peak summer cooling loads or continuous industrial shifts.</p><p>Standardizing inspection checklists across HVAC units, distribution panels, and cabling helps catch wear early and keeps maintenance logs structured.</p><p>Pairing recurring preventive visits with rapid on-demand dispatch ensures unexpected faults are handled before operations stall.</p>',
      tags: '#HVAC #PreventiveMaintenance #AMC',
    },
    {
      slug: 'technician-roster-verification',
      featured: false,
      category: 'partners',
      date: '01 Dec 2026',
      readTime: '4 min read',
      title: 'Onboarding Checklist: Getting Technicians & Crew Rosters Verified Faster',
      excerpt:
        'What contractors and individual professionals need ready so document review, BWE ID activation, and allocations move smoothly.',
      image: '/images/hero/carpentry-tools.webp',
      imageAlt: 'Trade tools laid out on a workbench',
      html: '<p>Complete, legible documentation and accurate trade/location details are the fastest way through verification queues.</p><p>Contractors bringing their own crews benefit from keeping active roster details organized so crew assignments match site headcount needs cleanly.</p><p>Once verified, professionals gain clear visibility into assigned work orders, shift attendance logs, and payout records.</p>',
      tags: '#Technicians #Verification #Onboarding',
    },
    {
      slug: 'radius-matching-cities',
      featured: false,
      category: 'field-ops',
      date: '26 Nov 2026',
      readTime: '3 min read',
      title: 'Why Local Radius Matching Matters Across 130+ Indian Cities',
      excerpt:
        'Matching nearby technicians and crews to site PIN codes cuts transit delays and improves on-time shift coverage.',
      image: '/images/industries/retail-warehousing.webp',
      imageAlt: 'Warehouse aisles in a distribution centre',
      html: '<p>Long commute times increase late arrivals, fatigue, and last-minute cancellations—especially on morning shifts or urgent field visits.</p><p>Filtering available professionals and contractor crews by city, PIN code, and travel radius keeps response times practical and sustainable across metro and tier-2 hubs.</p>',
      tags: '#FieldOps #CityCoverage #Dispatch',
    },
    {
      slug: 'industrial-technical-manpower',
      featured: false,
      category: 'trades',
      date: '20 Nov 2026',
      readTime: '5 min read',
      title: 'Choosing Between Technical Specialists & Industrial Crew Deployments',
      excerpt:
        'How to scope skilled trade technicians versus larger multi-shift crews for fit-outs, plant work, and facility AMCs.',
      image: '/images/hero/industrial-crew.webp',
      imageAlt: 'Industrial crew planning work on site',
      html: '<p>Focused diagnostics, panel servicing, and specialized fit-outs often call for targeted technical manpower, while high-volume site work may require larger crew allocations.</p><p>Defining expected headcount, shift duration, and skill mix upfront helps generate accurate quotations and smooth crew mobilization.</p>',
      tags: '#TechnicalManpower #IndustrialCrews #Planning',
    },
  ],
  cta: {
    badge: 'Need On-Site Execution?',
    heading: 'Turn Field Playbooks Into Verified Crew Deployment',
    text: 'Request a quotation for electrical, plumbing, HVAC, civil/mechanical, or technical/industrial manpower across 130+ cities.',
    actions: [
      { label: 'Request Quotation →', href: '/#quote-section' },
      { label: 'See How It Works', href: '/how-it-works' },
    ],
  },
};
