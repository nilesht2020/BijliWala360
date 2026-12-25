/** Starting text of the Home page, shown until an admin saves it in Website › Site content. */
export const HOME_TONES = ['amber', 'teal', 'dark', 'indigo', 'emerald'] as const;

export const HOME_DEFAULT = {
  seo: {
    title: 'BijliWala360 — On-Demand Technical Manpower & On-Site Field Services',
    description:
      'Hire document-verified electricians, HVAC specialists, carpenters and security staff across 36 States & UTs, with GPS attendance, digital work orders and GST-ready billing.',
    keywords: '',
  },
  hero: {
    badge: 'Verified Technical Workforce · 36 States & UTs · 130+ Cities',
    title: 'On-Demand Technical Manpower & Field Services Across India',
    lead: 'Hire document-verified **Electricians, HVAC Specialists, Carpenters & Security Personnel** for commercial sites, projects, and facility operations—backed by GPS attendance, digital work orders, and GST-ready billing.',
    manpowerTab: 'Hire Site Manpower',
    manpowerNote: 'Multi-day / Monthly site deployment',
    visitTab: 'On-Demand Service Visit',
    visitNote: 'Single-visit or urgent inspection',
    tradeLabel: 'Select Trade / Skill',
    cityLabel: 'City or PIN Code',
    cityPlaceholder: 'e.g. Mumbai or 400001',
    teamLabel: 'Team Size / Shift',
    formNote: 'Instant matching within **15–50 km travel radius** · GST invoice ready',
    manpowerButton: 'Sign In',
    visitButton: 'Get Instant Quotation',
    trust: [
      'Document & Skill Verified',
      'GPS & Site QR Attendance',
      'Digital Work Orders',
      'CGST/SGST & IGST Ready',
    ],
  },
  heroSlides: {
    electrical: {
      photo: '/images/hero/electrical-panel.webp',
      photoAlt: 'Verified electrical technician inspecting panel',
      tag: 'BWE Verified ID',
      status: 'Active',
      caption: 'Licensed Electrical & Panel Crew',
      smallPhoto: '/images/hero/hvac-technician.webp',
      smallPhotoAlt: 'HVAC technician servicing commercial system',
      smallCaption: 'HVAC & VRF Specialists',
      statBadge: 'Live Geo-Match',
      statValue: '15–50 km',
      statText: 'Radius-matched professionals & teams ready for shift check-in.',
    },
    industrial: {
      photo: '/images/hero/industrial-crew.webp',
      photoAlt: 'Industrial maintenance and mechanical specialists',
      tag: 'Multi-Shift Crew',
      status: '24×7 Ready',
      caption: 'Technical & Industrial Manpower',
      smallPhoto: '/images/hero/carpentry-tools.webp',
      smallPhotoAlt: 'Carpentry and commercial fit-out tools',
      smallCaption: 'Fit-Out & Carpentry',
      statBadge: 'GPS Logs',
      statValue: '130+ Cities',
      statText: 'Shift check-ins, work orders & attendance-linked GST billing.',
    },
  },
  sponsoredBar: {
    label: 'Ad · Featured Partner',
    text: '**Industrial Switchgear, MCBs & Safety Gear** — Bulk supply & site delivery across active service states.',
    button: 'Explore Offer →',
    link: { label: 'Your Ad Here', href: '/advertise' },
  },
  stats: [
    { value: '36 States & UTs', text: 'Complete GST state-code & PIN directory', tone: 'dark' },
    { value: '130+ Major Cities', text: 'Geo-coordinate site & technician matching', tone: 'dark' },
    { value: '4 Unified Portals', text: 'Company, Provider, Advertiser & Operations', tone: 'teal' },
    {
      value: '100% GST Ready',
      text: 'Digital work orders, attendance billing & payouts',
      tone: 'amber',
    },
  ],
  services: {
    eyebrow: 'Starter & Enterprise Catalogue',
    title: 'Explore Technical Trades & Field Services',
    intro:
      'Book verified individual specialists and crews by shift, day, or monthly contract across core facility trades.',
    showAll: 'View All Services',
    showFewer: 'Show Fewer',
    noMatch: 'No matching services. Try a different search term.',
    empty: 'Our service catalogue is being set up. Request a quote and our team will help you directly.',
    adSlot: {
      label: 'Sponsored',
      title: 'Your brand could appear here',
      text: 'Reach facility managers, site engineers and contractors while they browse technical trades.',
      link: { label: 'Advertise with us →', href: '/advertise' },
    },
  },
  budgetPlanner: {
    eyebrow: 'Quick Budget Planner',
    title: 'Estimate Your Manpower Requirement',
    intro:
      'Get an indicative estimate based on trade category, headcount, billing unit (Day, Hour, or Month), and duration. Final commercial quotes are tailored to site shift rules, travel radius, and applicable GST.',
    points: [
      'Supports per-day, per-hour, and monthly billing structures',
      'Advance milestone & credit-period terms configured per account',
      'Send your estimate directly into the official quote form',
    ],
    tradeLabel: 'Trade / Skill Category',
    unitLabel: 'Billing Unit',
    peopleLabel: 'Number of People:',
    daysLabel: 'Duration (Days):',
    subtotalLabel: 'Indicative subtotal (excl. GST)',
    button: 'Use in Quote Request →',
  },
  whyChooseUs: {
    eyebrow: 'Built for operational control',
    title: 'Why Businesses & Facility Teams **Choose Us**',
    intro:
      'More than a directory: we connect matching, attendance verification, SLA resolution, and GST-compliant billing in one workflow.',
    attendance: {
      tag: 'GPS & Site QR Attendance',
      title: 'Verified On-Site Check-In, Late Tracking & Daily Client Sign-Off',
      text: "Technicians check in at your site using GPS geofencing or your site's unique QR code. Companies review daily presence, confirm valid shifts, or raise attendance disputes directly from Daily Operations.",
      cards: [
        { title: 'Present & Verified', text: 'Geofenced & timestamped', tone: 'emerald' },
        { title: 'Supervisor Logs', text: 'Tagged & auditable', tone: 'amber' },
        { title: '1-Click Billing', text: 'Only confirmed days billed', tone: 'dark' },
      ],
    },
    matching: {
      tag: 'Smart Geo-Matching',
      title: 'Precision Skill & Radius Allocation',
      text: 'Every candidate is scored against trade skill verification, travel radius, shift calendar, approved leave, and existing commitments—preventing no-shows and double bookings.',
      checksTitle: 'Exclusion & Clash Checks',
      checksBadge: '9 Automated Filters',
      checks: ['Distance', 'Verified Docs', 'Calendar', 'Leave', 'Shift Overlap'],
    },
    features: [
      {
        tag: 'GST & Commercial Rigor',
        tone: 'emerald',
        title: 'Indian Tax-Compliant Billing & Credit Controls',
        text: 'Automatic PAN & GSTIN state-code validation, intra-state CGST+SGST or IGST calculation, milestone or attendance-based invoicing, credit notes, and online/bank payment reconciliation.',
      },
      {
        tag: 'Governance & Privacy',
        tone: 'amber',
        title: 'Role-Based Team Access, SLA Support & Data Privacy',
        text: 'Assign Company Users to specific sites without exposing financial tabs, track complaints with live SLA countdowns, and manage personal data exports and consent from every portal header.',
      },
    ],
  },
  howItWorks: {
    eyebrow: 'Streamlined Execution',
    title: 'How It Works',
    intro:
      'From requirement submission to GPS shift attendance and GST invoicing—built for clarity across sites and teams.',
    steps: [
      {
        tone: 'amber',
        title: 'Share Site & Manpower Scope',
        text: 'Select required skills, headcount, city/PIN, shift timing, and billing model. Receive a transparent quotation with applicable GST terms.',
      },
      {
        tone: 'teal',
        title: 'Deploy Verified Technicians & Crews',
        text: 'Matched BWE-verified technicians and crews mobilize with digital work orders, site codes, and clear shift responsibilities.',
      },
      {
        tone: 'dark',
        title: 'Track Attendance & GST Billing',
        text: 'Daily GPS check-ins, leave approvals, and shift logs connect cleanly to attendance-backed invoices, ledger tracking, and payouts.',
      },
    ],
  },
  partners: {
    eyebrow: 'Partner & Growth Ecosystem',
    title: 'Join as a Technician or Advertiser',
    intro:
      'Dedicated workflows for individual professionals and for brands reaching facility & site decision-makers.',
    cards: [
      {
        anchor: '',
        tag: 'Individual Professionals',
        tagTone: 'teal',
        title: 'Verified Technician Onboarding',
        text: 'Register with your trade skills and documents, activate your BWE ID, receive nearby job offers, mark shift attendance, and track payslips.',
        points: [
          'Radius-matched assignments in your city',
          'Transparent shift attendance & leave logs',
          'Clear payout & payslip visibility',
        ],
        cta: 'Register as Technician →',
        href: '/login/technician',
        ctaTone: 'teal',
      },
      {
        anchor: 'advertise',
        tag: 'Brand & Trade Placements',
        tagTone: 'indigo',
        title: 'Advertise With Us',
        text: 'Promote electrical gear, HVAC equipment, tools, or services to facility managers, site engineers, and contractors across India.',
        points: [
          'Banner & spotlight placement slots',
          'City & trade-relevant visibility',
          'GST-compliant campaign invoicing',
        ],
        cta: 'Book Ad Placement →',
        href: '/advertise',
        ctaTone: 'amber',
      },
    ],
  },
  testimonials: {
    eyebrow: 'Trusted across field operations',
    title: 'Stories From the Job Site',
    intro:
      'Real feedback from facility managers deploying technical crews, business clients managing multi-site teams, and verified specialists.',
    rating: '4.9/5 Average Deployment Rating',
    items: [
      {
        tag: 'Facility Client',
        tagTone: 'amber',
        quote:
          'We mobilized 14 licensed electricians and HVAC technicians across two Mumbai commercial sites in under 48 hours. GPS check-ins and attendance-linked GST billing saved our ops team hours every week.',
        name: 'Raghavendra Kulkarni',
        role: 'Facilities Head · Western Commercial Hub',
        location: 'Mumbai, MH',
      },
      {
        tag: 'Business Client',
        tagTone: 'indigo',
        quote:
          'Managing worker allocations, shift verification, and monthly payouts used to mean endless spreadsheets. Having work orders and approved attendance in one place keeps our crew utilization high.',
        name: 'Harpreet Gill',
        role: 'Director · Apex Technical Services',
        location: 'Chandigarh & NCR',
      },
      {
        tag: 'Verified Technician',
        tagTone: 'emerald',
        quote:
          'Once my documents and trade credentials were verified, I got steady assignments near my pin code with clear shift details, easy mobile check-ins, and transparent payslips right in my dashboard.',
        name: 'Dinesh Nair',
        role: 'Senior Panel & HVAC Technician',
        location: 'Bengaluru, KA',
      },
    ],
  },
  blog: {
    eyebrow: 'Insights & Field Playbooks',
    title: 'Recent From the Blog',
    allLink: { label: 'Explore all articles →', href: '/blog' },
    readLabel: 'Read guide →',
    posts: [
      {
        title: 'How GPS & Site-Code Attendance Improves Multi-Site Accountability',
        excerpt:
          'Practical steps to reduce attendance disputes, manage shift leaves, and align field check-ins with work-order billing.',
        category: 'Workforce Ops',
        image: '/images/hero/industrial-crew.webp',
        imageAlt: 'Industrial workforce planning',
        href: '/blog/gps-site-attendance',
      },
      {
        title: 'Preventive Electrical & HVAC Checklists Before Peak Load',
        excerpt:
          'Keep commercial cooling, switchgear, and distribution panels reliable with scheduled inspection routines.',
        category: 'Preventive AMC',
        image: '/images/blog/preventive-amc.webp',
        imageAlt: 'Electrical panel safety inspection',
        href: '/blog/hvac-amc-checklists',
      },
      {
        title: 'Structuring Work Orders for Smooth GST Invoicing & Payouts',
        excerpt:
          'How clear rate cards, approved shift days, and state GST records speed up finance approvals.',
        category: 'Billing & Compliance',
        image: '/images/blog/billing-compliance.webp',
        imageAlt: 'GST invoicing and work order management',
        href: '/blog/gst-work-orders-billing',
      },
    ],
  },
  advertiserBanner: {
    badge: 'BijliWala360 Brand & Supplier Ads',
    title: 'Promote Your Electrical Goods, Tools & Safety Gear to Active Buyers',
    text: 'Launch targeted desktop and mobile ad campaigns across high-intent service pages and portals. Choose standard or exclusive placements by state, track campaign schedules, and download GST invoices automatically.',
    features: ['State & Device Targeting', 'Exclusive Slot Packages', 'Self-Serve Advertiser Portal'],
    primaryCta: { label: 'Explore Ad Packages', href: '/advertise#packages' },
    secondaryCta: { label: 'Register as Advertiser', href: '/login/advertiser?mode=register' },
  },
  quoteDesk: {
    eyebrow: 'Direct Work-Order & Quote Desk',
    title: 'Request Manpower or Site Callback',
    intro:
      'Share your site details, skill requirement, and preferred schedule. Our operations team prepares structured quotes with clear shift terms and GST invoicing.',
    nextTitle: 'What happens after you submit?',
    nextSteps: [
      'Requirement is mapped to verified professionals and crews in your city/PIN radius.',
      'Commercial quote & work-order terms are shared with transparent billing milestones.',
      'Once approved, shift check-ins, attendance logs, and GST invoices stay organized in one place.',
    ],
    nameLabel: 'Full Name *',
    namePlaceholder: 'Your name',
    companyLabel: 'Company / Organization',
    companyPlaceholder: 'Company or site name',
    mobileLabel: 'Phone / WhatsApp *',
    mobilePlaceholder: '+91 98XXX XXXXX',
    emailLabel: 'Work Email *',
    tradeLabel: 'Primary Trade',
    cityLabel: 'City & PIN Code *',
    headcountLabel: 'Estimated Headcount',
    notesLabel: 'Scope, Shift Timings & Duration',
    notesPlaceholder: 'Describe site location, number of shifts, start date, or AMC requirements...',
    button: 'Submit Quotation Request',
    footnote:
      'Next, confirm the start date and shift on the full request form. Nothing is sent until you submit it.',
  },
  faq: {
    title: 'Frequently Asked Questions',
    faqs: [
      {
        q: 'How does BijliWala360 match technicians and vendors to a site?',
        a: 'Matching evaluates verified skills, site coordinates and provider travel radius, scheduled working days, approved leave, and existing assignment commitments.',
      },
      {
        q: 'Can companies manage multiple sites, team members, and GST billing?',
        a: 'Yes. Work orders, shift attendance approvals, and GST-ready invoices are structured to support single or multi-site commercial deployments.',
      },
      {
        q: 'How do professionals and vendors onboard onto the platform?',
        a: 'Professionals register their profile, trade skills, and verification documents for review before activating assignments and attendance tracking.',
      },
    ],
  },
};

export const HOME_CHOICES = { tone: HOME_TONES, tagTone: HOME_TONES, ctaTone: HOME_TONES };
