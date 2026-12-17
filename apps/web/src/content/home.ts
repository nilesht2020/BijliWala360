/**
 * Static marketing content for the home page (copy from the approved BijliWala360 design).
 *
 * PLACEHOLDER: the testimonials and blog posts are sample copy. Replace them with real client
 * testimonials (with their permission) and real articles before going live.
 */

/* ------------------------------------------------------------------ mobile apps */

/** Store listings for the footer badges; a badge is hidden while its URL is empty. */
export const APP_STORE_URL: string = '';
export const PLAY_STORE_URL: string = '';

/* ------------------------------------------------------------------ location */

export interface CityHub {
  label: string;
  short: string;
}

/** Major city hubs offered in the city picker and the locations section. */
export const MAJOR_CITIES: CityHub[] = [
  { label: 'Mumbai, MH (400001)', short: 'Mumbai' },
  { label: 'Delhi NCR (110001)', short: 'Delhi NCR' },
  { label: 'Bengaluru, KA (560001)', short: 'Bengaluru' },
  { label: 'Hyderabad, TS (500001)', short: 'Hyderabad' },
  { label: 'Chennai, TN (600001)', short: 'Chennai' },
  { label: 'Pune, MH (411001)', short: 'Pune' },
  { label: 'Ahmedabad, GJ (380001)', short: 'Ahmedabad' },
  { label: 'Kolkata, WB (700001)', short: 'Kolkata' },
  { label: 'Jaipur, RJ (302001)', short: 'Jaipur' },
  { label: 'Chandigarh (160017)', short: 'Chandigarh' },
  { label: 'Indore, MP (452001)', short: 'Indore' },
  { label: 'Kochi, KL (682001)', short: 'Kochi' },
];

export const DEFAULT_CITY = MAJOR_CITIES[0]!.label;

/** Used when the geography API is unavailable. */
export const ALL_STATES_UTS = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
  'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman & Nicobar Islands', 'Chandigarh', 'Dadra & Nagar Haveli and Daman & Diu',
  'Delhi (NCT)', 'Jammu & Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
]; // prettier-ignore

/* ------------------------------------------------------------------ hero */

export const HEADCOUNT_OPTIONS = [
  { value: 1, label: '1 Specialist (Day Shift)' },
  { value: 2, label: '2–5 Technicians' },
  { value: 10, label: '6–20 Site Crew' },
  { value: 25, label: '20+ Enterprise Deployment' },
];

export const HERO_TRUST = [
  'Document & Skill Verified',
  'GPS & Site QR Attendance',
  'Digital Work Orders',
  'CGST/SGST & IGST Ready',
];

/* ------------------------------------------------------------------ services carousel */

export interface ServiceCardExtra {
  badge: string;
}

/** Badge shown on a category card, by category slug. */
export const SERVICE_CARD_EXTRAS: Record<string, ServiceCardExtra> = {
  electrical: { badge: 'High Demand' },
  hvac: { badge: 'AMC & On-Site' },
  carpentry: { badge: 'Project Crew' },
  security: { badge: '24×7 Shifts' },
  plumbing: { badge: 'On-Call' },
  housekeeping: { badge: 'Facility Crew' },
  'industrial-manpower': { badge: 'Industrial Crew' },
};

/**
 * Starter cards (from the approved design) shown when the live catalogue is empty or the API cannot be
 * reached, so the carousel is never blank.
 */
export const FALLBACK_CATEGORIES = [
  {
    slug: 'electrical',
    name: 'Electrical & Panel Maintenance',
    description:
      'LT/HT panels, distribution boards, earthing checks, cabling, and commercial fault diagnostics.',
    imageUrl: '/images/hero/electrical-panel.webp',
  },
  {
    slug: 'hvac',
    name: 'HVAC & Cooling Systems',
    description:
      'Split, cassette, ductable & VRF servicing, refrigerant top-ups, airflow balancing, and preventive AMC.',
    imageUrl: '/images/hero/hvac-technician.webp',
  },
  {
    slug: 'carpentry',
    name: 'Carpentry & Interior Fit-Out',
    description:
      'Workstation installation, modular partitions, hardware alignment, door/lock fittings, and site touch-ups.',
    imageUrl: '/images/hero/carpentry-tools.webp',
  },
  {
    slug: 'security',
    name: 'Security & Site Safety',
    description:
      'Gate access control, visitor logs, night watch patrols, and commercial site safety compliance.',
    imageUrl: '/images/hero/security-guard.webp',
  },
  {
    slug: 'industrial-manpower',
    name: 'Industrial & Technical Manpower',
    description:
      'Skilled plant technicians, preventive maintenance helpers, and multi-shift workforce deployments.',
    imageUrl: '/images/hero/industrial-crew.webp',
  },
];

export const DEFAULT_SERVICE_EXTRA: ServiceCardExtra = { badge: 'Verified Crew' };

/* ------------------------------------------------------------------ stats */

export const STATS = [
  { value: '36 States & UTs', text: 'Complete GST state-code & PIN directory', tone: 'text-slate-900' },
  { value: '130+ Major Cities', text: 'Geo-coordinate site & technician matching', tone: 'text-slate-900' },
  { value: '4 Unified Portals', text: 'Company, Provider, Advertiser & Operations', tone: 'text-teal-800' },
  {
    value: '100% GST Ready',
    text: 'Digital work orders, attendance billing & payouts',
    tone: 'text-amber-600',
  },
];

/* ------------------------------------------------------------------ how it works */

export const STEPS = [
  {
    no: '01',
    tone: 'bg-amber-500 text-slate-950',
    title: 'Share Site & Manpower Scope',
    text: 'Select required skills, headcount, city/PIN, shift timing, and billing model. Receive a transparent quotation with applicable GST terms.',
  },
  {
    no: '02',
    tone: 'bg-teal-800 text-white',
    title: 'Deploy Verified Technicians & Crews',
    text: 'Matched BWE-verified technicians and crews mobilize with digital work orders, site codes, and clear shift responsibilities.',
  },
  {
    no: '03',
    tone: 'bg-slate-900 text-amber-400',
    title: 'Track Attendance & GST Billing',
    text: 'Daily GPS check-ins, leave approvals, and shift logs connect cleanly to attendance-backed invoices, ledger tracking, and payouts.',
  },
];

/* ------------------------------------------------------------------ partners */

export const PARTNERS = [
  {
    id: undefined as string | undefined,
    tag: 'Individual Professionals',
    tagTone: 'bg-teal-50 border-teal-200 text-teal-900',
    title: 'Verified Technician Onboarding',
    text: 'Register with your trade skills and documents, activate your BWE ID, receive nearby job offers, mark shift attendance, and track payslips.',
    points: [
      'Radius-matched assignments in your city',
      'Transparent shift attendance & leave logs',
      'Clear payout & payslip visibility',
    ],
    cta: 'Register as Technician →',
    href: '/login/technician',
    ctaTone: 'bg-teal-800 text-white hover:bg-teal-900',
  },
  {
    id: 'advertise',
    tag: 'Brand & Trade Placements',
    tagTone: 'bg-indigo-50 border-indigo-200 text-indigo-900',
    title: 'Advertise With Us',
    text: 'Promote electrical gear, HVAC equipment, tools, or services to facility managers, site engineers, and contractors across India.',
    points: [
      'Banner & spotlight placement slots',
      'City & trade-relevant visibility',
      'GST-compliant campaign invoicing',
    ],
    cta: 'Book Ad Placement →',
    href: '/advertise',
    ctaTone: 'bg-amber-500 text-slate-950 hover:bg-amber-400',
  },
];

/* ------------------------------------------------------------------ testimonials */

export type Testimonial = {
  tag: string;
  tagTone: string;
  quote: string;
  name: string;
  role: string;
  location: string;
};

export const TESTIMONIALS: Testimonial[] = [
  {
    tag: 'Facility Client',
    tagTone: 'bg-amber-100/90 text-amber-900',
    quote:
      'We mobilized 14 licensed electricians and HVAC technicians across two Mumbai commercial sites in under 48 hours. GPS check-ins and attendance-linked GST billing saved our ops team hours every week.',
    name: 'Raghavendra Kulkarni',
    role: 'Facilities Head · Western Commercial Hub',
    location: 'Mumbai, MH',
  },
  {
    tag: 'Business Client',
    tagTone: 'bg-indigo-100/90 text-indigo-800',
    quote:
      'Managing worker allocations, shift verification, and monthly payouts used to mean endless spreadsheets. Having work orders and approved attendance in one place keeps our crew utilization high.',
    name: 'Harpreet Gill',
    role: 'Director · Apex Technical Services',
    location: 'Chandigarh & NCR',
  },
  {
    tag: 'Verified Technician',
    tagTone: 'bg-emerald-100/90 text-emerald-800',
    quote:
      'Once my documents and trade credentials were verified, I got steady assignments near my pin code with clear shift details, easy mobile check-ins, and transparent payslips right in my dashboard.',
    name: 'Dinesh Nair',
    role: 'Senior Panel & HVAC Technician',
    location: 'Bengaluru, KA',
  },
];

/* ------------------------------------------------------------------ blog */

export type BlogPost = {
  title: string;
  excerpt: string;
  category: string;
  image: string;
  imageAlt: string;
  href: string;
};

/** `href` opens the matching article on /blog (Admin › Website › Site content › Blog). */
export const BLOG_POSTS: BlogPost[] = [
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
    excerpt: 'How clear rate cards, approved shift days, and state GST records speed up finance approvals.',
    category: 'Billing & Compliance',
    image: '/images/blog/billing-compliance.webp',
    imageAlt: 'GST invoicing and work order management',
    href: '/blog/gst-work-orders-billing',
  },
];

/* ------------------------------------------------------------------ FAQ */

export const FAQS = [
  {
    question: 'How does BijliWala360 match technicians and vendors to a site?',
    answer:
      'Matching evaluates verified skills, site coordinates and provider travel radius, scheduled working days, approved leave, and existing assignment commitments.',
  },
  {
    question: 'Can companies manage multiple sites, team members, and GST billing?',
    answer:
      'Yes. Work orders, shift attendance approvals, and GST-ready invoices are structured to support single or multi-site commercial deployments.',
  },
  {
    question: 'How do professionals and vendors onboard onto the platform?',
    answer:
      'Professionals register their profile, trade skills, and verification documents for review before activating assignments and attendance tracking.',
  },
];
