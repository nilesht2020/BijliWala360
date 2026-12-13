/** Sectors shown on the Industries page and offered on its quote form (approved BijliWala360 design). */
export type IndustryGroup = 'all' | 'industrial' | 'commercial';

export interface Industry {
  id: string;
  group: Exclude<IndustryGroup, 'all'>;
  title: string;
  /** Sector name noted on the service enquiry page. */
  sector: string;
  badge: string;
  description: string;
  trades: string[];
  img: string;
  icon: string;
}

export const INDUSTRIES: Industry[] = [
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
    icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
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
    icon: 'M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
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
    icon: 'M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4',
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
    icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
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
    icon: 'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z',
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
    icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  },
];
