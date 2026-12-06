import type { CmsBlock, CmsMenuItem, CmsMenuKey, CmsPageType } from '@bijliwala/contracts';

/**
 * Starter content for every public page in SRS FR-WEB-01. Seeded once (by slug) on an empty
 * install, published, and fully editable in Admin → Website afterwards. `isSystem` pages are linked
 * from the menus and portals, so their slugs are fixed.
 *
 * Pages that the web app already builds in code (Home, Request a quote, Advertise With Us and the
 * catalogue category pages under /services/:slug) can be overridden by publishing a CMS page with the
 * same path. Home is seeded as a draft for that purpose.
 */
export interface SeedPage {
  slug: string;
  type: CmsPageType;
  title: string;
  description: string;
  blocks: CmsBlock[];
  publish: boolean;
  /** CITY pages: the city's name and GST state code, resolved to a geography id at seed time. */
  city?: { name: string; gstStateCode: string };
}

const quoteCta: CmsBlock = {
  type: 'cta',
  heading: 'Need skilled people on site?',
  text: 'Tell us the trade, headcount and dates. Our team sends a quotation, usually within one working day.',
  buttonLabel: 'Request a quote',
  buttonHref: '/hire-manpower',
};

const tradePage = (
  slug: string,
  title: string,
  intro: string,
  roles: Array<[string, string]>,
  faq: Array<[string, string]>,
): SeedPage => ({
  slug,
  type: 'SERVICE',
  title,
  description: intro.slice(0, 160),
  publish: true,
  blocks: [
    {
      type: 'hero',
      eyebrow: 'Our services',
      heading: title,
      subheading: intro,
      ctaLabel: 'Hire now',
      ctaHref: '/hire-manpower',
      secondaryCtaLabel: 'Join as a technician',
      secondaryCtaHref: '/register-as-technician',
    },
    {
      type: 'cardGrid',
      heading: 'Roles we supply',
      columns: 3,
      cards: roles.map(([t, text]) => ({ title: t, text })),
    },
    { type: 'adSlot', placementId: 'AD_CATEGORY_TOP' },
    {
      type: 'richText',
      html: '<h2>How it works</h2><ol><li>Share your requirement: trade, headcount, site and dates.</li><li>We send a quotation and a work order for sign-off.</li><li>Verified people are matched, confirmed and deployed.</li><li>Attendance is tracked daily; you approve it before billing.</li></ol>',
    },
    { type: 'faq', heading: 'Questions', items: faq.map(([question, answer]) => ({ question, answer })) },
    quoteCta,
  ],
});

const cityPage = (name: string, gstStateCode: string, stateName: string): SeedPage => {
  const slug = `locations/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return {
    slug,
    type: 'CITY',
    title: `Technical manpower in ${name}`,
    description: `Verified electricians, plumbers, HVAC and civil technicians in ${name}, ${stateName}, for factories, sites and facilities.`,
    publish: true,
    city: { name, gstStateCode },
    blocks: [
      {
        type: 'hero',
        eyebrow: stateName,
        heading: `Technical manpower in ${name}`,
        subheading: `Hire verified technicians in and around ${name} by the day, week or month: for maintenance, shutdowns, projects and facilities.`,
        ctaLabel: 'Hire in ' + name,
        ctaHref: '/hire-manpower',
        secondaryCtaLabel: 'Work in ' + name,
        secondaryCtaHref: '/register-as-technician',
      },
      { type: 'categoryList', heading: `Trades available in ${name}` },
      { type: 'adSlot', placementId: 'AD_CATEGORY_TOP' },
      quoteCta,
    ],
  };
};

export const SEED_PAGES: SeedPage[] = [
  {
    slug: 'home',
    type: 'STATIC',
    title: 'BijliWala360: technical manpower on demand',
    description:
      'Verified electricians, plumbers, HVAC and civil technicians for businesses across India, on demand.',
    publish: false,
    blocks: [
      {
        type: 'hero',
        eyebrow: 'Technical manpower across India',
        heading: 'Skilled, verified technicians for your sites',
        subheading:
          'Electrical, plumbing, HVAC, civil and industrial manpower by the day, week or month, with attendance and billing handled for you.',
        ctaLabel: 'Hire manpower',
        ctaHref: '/hire-manpower',
        secondaryCtaLabel: 'Find work',
        secondaryCtaHref: '/register-as-technician',
      },
      { type: 'adSlot', placementId: 'AD_HOME_TOP' },
      { type: 'categoryList', heading: 'What we supply' },
      { type: 'adSlot', placementId: 'AD_HOME_MIDDLE' },
      {
        type: 'cardGrid',
        heading: 'Why businesses choose us',
        columns: 3,
        cards: [
          {
            title: 'Verified people',
            text: 'Identity, documents and skills are checked before anyone is deployed.',
          },
          {
            title: 'Fast deployment',
            text: 'Matching by skill, distance and availability, with no double booking.',
          },
          {
            title: 'One invoice',
            text: 'Attendance you approve becomes a GST invoice. Pay online or offline.',
          },
        ],
      },
      quoteCta,
      { type: 'adSlot', placementId: 'AD_HOME_BOTTOM' },
    ],
  },
  {
    slug: 'about',
    type: 'STATIC',
    title: 'About BijliWala360',
    description: 'BijliWala360 connects businesses with verified technical manpower across India.',
    publish: true,
    blocks: [
      {
        type: 'hero',
        heading: 'About BijliWala360',
        subheading:
          'We connect businesses with verified technical manpower, and skilled people with steady, fairly paid work.',
      },
      {
        type: 'richText',
        html: '<h2>What we do</h2><p>BijliWala360 supplies electricians, plumbers, HVAC technicians, civil and mechanical workers and industrial manpower to factories, construction sites, facilities and offices. Every technician is registered, verified and tracked on one platform, from the first enquiry to the final invoice.</p><h2>How we work</h2><ul><li><strong>Verification first:</strong> identity, documents and skills are checked before deployment.</li><li><strong>Transparent pricing:</strong> a quotation and a signed work order before work starts.</li><li><strong>Daily attendance:</strong> GPS or site-code check-in, approved by you before billing.</li><li><strong>Fair pay:</strong> technicians see their assignments, attendance and earnings in their own dashboard.</li></ul>',
      },
      {
        type: 'cardGrid',
        columns: 3,
        cards: [
          {
            title: 'For businesses',
            text: 'Hire skilled people for maintenance, projects and shutdowns.',
            href: '/hire-manpower',
          },
          {
            title: 'For technicians',
            text: 'Register once, get verified and receive work near you.',
            href: '/register-as-technician',
          },
          {
            title: 'For vendors',
            text: 'Bring your team and respond to jobs with your capacity.',
            href: '/register-as-vendor',
          },
        ],
      },
    ],
  },
  {
    slug: 'services',
    type: 'STATIC',
    title: 'Our services',
    description: 'Electrical, plumbing, HVAC, civil, mechanical and industrial manpower for businesses.',
    publish: true,
    blocks: [
      {
        type: 'hero',
        heading: 'Our services',
        subheading: 'Skilled technical manpower for every kind of site, by the day, week or month.',
        ctaLabel: 'Request a quote',
        ctaHref: '/hire-manpower',
      },
      {
        type: 'cardGrid',
        columns: 3,
        cards: [
          {
            title: 'Electrical services',
            text: 'Electricians, wiremen, panel and maintenance technicians.',
            href: '/electrical-services',
          },
          {
            title: 'Plumbing services',
            text: 'Plumbers, pipe fitters and sanitation technicians.',
            href: '/plumbing-services',
          },
          {
            title: 'HVAC services',
            text: 'AC, chiller, ventilation and refrigeration technicians.',
            href: '/hvac-services',
          },
          {
            title: 'Civil and mechanical',
            text: 'Masons, carpenters, welders, fitters and helpers.',
            href: '/civil-mechanical-services',
          },
          {
            title: 'Technical manpower',
            text: 'Supervisors, engineers and skilled technicians on contract.',
            href: '/technical-manpower',
          },
          {
            title: 'Industrial manpower',
            text: 'Operators, maintenance crews and shutdown teams.',
            href: '/industrial-manpower',
          },
        ],
      },
      { type: 'categoryList', heading: 'Browse the full catalogue' },
      quoteCta,
    ],
  },
  tradePage(
    'electrical-services',
    'Electrical services',
    'Licensed electricians, wiremen and maintenance technicians for installation, breakdowns and preventive maintenance.',
    [
      ['Electrician', 'Wiring, fittings, DB and panel work.'],
      ['Maintenance electrician', 'Preventive and breakdown maintenance on shift.'],
      ['Panel technician', 'LT panels, MCCs and control wiring.'],
      ['Wireman', 'Conduit, cabling and termination.'],
      ['Electrical supervisor', 'Site supervision and safety.'],
      ['Helper', 'Support for electrical crews.'],
    ],
    [
      [
        'Are your electricians licensed?',
        'Licences and certificates are checked during verification where the job requires them.',
      ],
      ['Can I hire for a single day?', 'Yes. Daily, weekly and monthly engagements are all supported.'],
    ],
  ),
  tradePage(
    'plumbing-services',
    'Plumbing services',
    'Plumbers and pipe fitters for new installations, repairs, water systems and facility maintenance.',
    [
      ['Plumber', 'Fixtures, leaks, lines and drainage.'],
      ['Pipe fitter', 'GI, CPVC, HDPE and process piping.'],
      ['Pump technician', 'Pumps, tanks and water systems.'],
    ],
    [
      [
        'Do you handle industrial piping?',
        'Yes. Pipe fitters for process and utility lines are available in most cities.',
      ],
    ],
  ),
  tradePage(
    'hvac-services',
    'HVAC services',
    'AC, chiller, ventilation and refrigeration technicians for offices, plants, hospitals and retail.',
    [
      ['AC technician', 'Split, cassette and VRF systems.'],
      ['Chiller operator', 'Chiller plants and cooling towers.'],
      ['Refrigeration technician', 'Cold rooms and commercial refrigeration.'],
    ],
    [['Can technicians work night shifts?', 'Yes. Shifts, including overnight ones, are set per job.']],
  ),
  tradePage(
    'civil-mechanical-services',
    'Civil and mechanical services',
    'Masons, carpenters, welders, fitters and helpers for construction, fit-outs and plant maintenance.',
    [
      ['Mason', 'Brickwork, plaster and tiling.'],
      ['Carpenter', 'Shuttering, furniture and fit-outs.'],
      ['Welder', 'Arc, MIG and TIG welding.'],
      ['Fitter', 'Mechanical fitting and assembly.'],
    ],
    [['Do you supply complete crews?', 'Yes. Vendors on the platform supply teams with a supervisor.']],
  ),
  tradePage(
    'technical-manpower',
    'Technical manpower',
    'Skilled technicians, supervisors and engineers on contract, verified and ready to deploy.',
    [
      ['Site engineer', 'Planning and execution on site.'],
      ['Supervisor', 'Crew management and reporting.'],
      ['Skilled technician', 'Multi-trade technicians.'],
    ],
    [
      [
        'How fast can you deploy?',
        'Usually within a few days once the work order is signed, depending on headcount and city.',
      ],
    ],
  ),
  tradePage(
    'industrial-manpower',
    'Industrial manpower',
    'Operators, maintenance crews and shutdown teams for manufacturing plants and warehouses.',
    [
      ['Machine operator', 'CNC, press and line operators.'],
      ['Maintenance crew', 'Mechanical and electrical maintenance.'],
      ['Shutdown team', 'Short, intensive maintenance windows.'],
    ],
    [['Do you support shift work?', 'Yes. Attendance is recorded per shift, including overnight shifts.']],
  ),
  {
    slug: 'industries',
    type: 'STATIC',
    title: 'Industries we serve',
    description:
      'Technical manpower for manufacturing, construction, facilities, healthcare, retail and more.',
    publish: true,
    blocks: [
      {
        type: 'hero',
        heading: 'Industries we serve',
        subheading: 'From factories to hospitals, we supply the skills your sites run on.',
      },
      {
        type: 'cardGrid',
        columns: 3,
        cards: [
          { title: 'Manufacturing', text: 'Maintenance, operators and shutdown crews.' },
          {
            title: 'Construction and real estate',
            text: 'Electrical, plumbing and civil teams for projects.',
          },
          { title: 'Facility management', text: 'Technicians for offices, malls and campuses.' },
          { title: 'Healthcare', text: 'HVAC, electrical and plumbing for hospitals.' },
          { title: 'Retail and warehousing', text: 'Fit-outs, maintenance and refrigeration.' },
          { title: 'Hospitality', text: 'Round-the-clock maintenance technicians.' },
        ],
      },
      quoteCta,
    ],
  },
  {
    slug: 'locations',
    type: 'STATIC',
    title: 'Locations',
    description: 'Cities where BijliWala360 supplies technical manpower.',
    publish: true,
    blocks: [
      {
        type: 'hero',
        heading: 'Where we work',
        subheading: 'Technical manpower across India. Choose your city to see what is available near you.',
      },
      { type: 'cityList', heading: 'Cities' },
      quoteCta,
    ],
  },
  cityPage('Mumbai', '27', 'Maharashtra'),
  cityPage('Pune', '27', 'Maharashtra'),
  cityPage('New Delhi', '07', 'Delhi'),
  cityPage('Bengaluru', '29', 'Karnataka'),
  cityPage('Hyderabad', '36', 'Telangana'),
  cityPage('Chennai', '33', 'Tamil Nadu'),
  {
    slug: 'hire-manpower',
    type: 'STATIC',
    title: 'Hire manpower',
    description: 'Tell us what you need and get a quotation for verified technical manpower.',
    publish: true,
    blocks: [
      {
        type: 'hero',
        heading: 'Hire technical manpower',
        subheading: 'Share your requirement. We reply with a quotation, usually within one working day.',
      },
      { type: 'embed', embed: 'REQUEST_QUOTE_FORM' },
      {
        type: 'faq',
        heading: 'Before you ask',
        items: [
          {
            question: 'Do I need an account?',
            answer:
              'No. Send the requirement now; we create your company account when you accept the quotation.',
          },
          {
            question: 'What does it cost?',
            answer:
              'Rates depend on trade, city, shift and duration. The quotation shows every charge, including GST.',
          },
        ],
      },
    ],
  },
  {
    slug: 'register-as-technician',
    type: 'STATIC',
    title: 'Register as a technician',
    description: 'Register with your mobile number, get verified and receive work near you.',
    publish: true,
    blocks: [
      {
        type: 'hero',
        heading: 'Find steady work near you',
        subheading:
          'Register with your mobile number in a few minutes. Get verified once and receive work offers that match your skills.',
      },
      { type: 'embed', embed: 'TECHNICIAN_SIGNUP' },
      {
        type: 'richText',
        html: '<h2>What you need</h2><ul><li>A mobile number for the one-time password</li><li>A photo and an identity document (Aadhaar or PAN)</li><li>Your trade, experience and the area where you want to work</li><li>Bank details, so your earnings reach you</li></ul>',
      },
    ],
  },
  {
    slug: 'register-as-vendor',
    type: 'STATIC',
    title: 'Register as a vendor',
    description: 'Contractors and agencies: register your business, add your workers and respond to jobs.',
    publish: true,
    blocks: [
      {
        type: 'hero',
        heading: 'Grow your contracting business',
        subheading:
          'Register your business, add your workers and respond to jobs with the capacity you have.',
      },
      { type: 'embed', embed: 'VENDOR_SIGNUP' },
      {
        type: 'richText',
        html: '<h2>What you need</h2><ul><li>PAN, GST certificate and a cancelled cheque</li><li>Details of the workers you will deploy</li><li>The registration fee for your plan</li></ul>',
      },
    ],
  },
  {
    slug: 'advertiser-registration',
    type: 'STATIC',
    title: 'Advertiser registration',
    description: 'Register as an advertiser to book ad space across the BijliWala360 website.',
    publish: true,
    blocks: [
      {
        type: 'hero',
        heading: 'Advertise with BijliWala360',
        subheading:
          'Reach businesses and technicians across India. Register, choose your slots and pay online.',
        secondaryCtaLabel: 'See ad options',
        secondaryCtaHref: '/advertise',
      },
      { type: 'embed', embed: 'ADVERTISER_SIGNUP' },
    ],
  },
  {
    slug: 'contact',
    type: 'STATIC',
    title: 'Contact us',
    description: 'Call, email or message BijliWala360.',
    publish: true,
    blocks: [
      {
        type: 'hero',
        heading: 'Contact us',
        subheading: 'We are here to help businesses, technicians, vendors and advertisers.',
      },
      { type: 'embed', embed: 'CONTACT_DETAILS' },
      quoteCta,
    ],
  },
  {
    slug: 'faqs',
    type: 'STATIC',
    title: 'Frequently asked questions',
    description: 'Answers for businesses, technicians, vendors and advertisers.',
    publish: true,
    blocks: [
      { type: 'hero', heading: 'Frequently asked questions' },
      {
        type: 'faq',
        heading: 'For businesses',
        items: [
          {
            question: 'How do I hire?',
            answer:
              'Send a requirement from Hire Manpower. We send a quotation; once you accept and sign the work order, we deploy verified people.',
          },
          {
            question: 'How is attendance recorded?',
            answer:
              'Technicians check in on their phones with GPS or a site code. You review and approve attendance before it is billed.',
          },
          {
            question: 'How do I pay?',
            answer:
              'Invoices are raised from approved attendance. Pay online, or record a bank transfer or cheque.',
          },
        ],
      },
      {
        type: 'faq',
        heading: 'For technicians and vendors',
        items: [
          {
            question: 'Is there a registration fee?',
            answer: 'Plans and fees are shown before you pay. Some plans are free.',
          },
          {
            question: 'How are earnings paid?',
            answer:
              'Earnings are calculated from approved attendance and paid to your bank account. Payslips are in your dashboard.',
          },
        ],
      },
    ],
  },
  {
    slug: 'privacy-policy',
    type: 'STATIC',
    title: 'Privacy policy',
    description: 'How BijliWala360 collects, uses and protects personal data.',
    publish: true,
    blocks: [
      { type: 'hero', heading: 'Privacy policy' },
      {
        type: 'richText',
        html: '<p><em>Replace this starter text with the policy approved by your legal adviser before launch.</em></p><h2>What we collect</h2><p>Account details (name, mobile, email), profile and verification documents for technicians and vendors, company and site details for clients, attendance records with location at check-in, and payment records.</p><h2>Why</h2><p>To verify people, match them to work, record attendance, pay and invoice, meet legal obligations and keep the platform secure.</p><h2>Your rights</h2><p>Under the Digital Personal Data Protection Act, 2023 you can ask for access, correction and erasure of your data, and withdraw consent. Write to the grievance officer at the email on the Contact page.</p><h2>Security</h2><p>Identity numbers are encrypted, documents are stored privately and every sensitive action is logged.</p>',
      },
    ],
  },
  {
    slug: 'terms-and-conditions',
    type: 'STATIC',
    title: 'Terms and conditions',
    description: 'The terms that apply to using the BijliWala360 platform.',
    publish: true,
    blocks: [
      { type: 'hero', heading: 'Terms and conditions' },
      {
        type: 'richText',
        html: '<p><em>Replace this starter text with the terms approved by your legal adviser before launch.</em></p><h2>Using the platform</h2><p>You must give accurate information and keep your sign-in details private. We may suspend accounts that misuse the platform.</p><h2>Clients</h2><p>Work starts after the work order is signed. Invoices follow the payment terms in the work order.</p><h2>Technicians and vendors</h2><p>Registration fees are governed by the plan you choose. Assignments are confirmed only by an approved allocation.</p><h2>Advertisers</h2><p>Ads are reviewed before they go live and must follow the advertising policy.</p>',
      },
    ],
  },
];

export const SEED_MENUS: Record<CmsMenuKey, CmsMenuItem[]> = {
  HEADER: [
    {
      label: 'Services',
      href: '/services',
      children: [
        { label: 'Electrical', href: '/electrical-services' },
        { label: 'Plumbing', href: '/plumbing-services' },
        { label: 'HVAC', href: '/hvac-services' },
        { label: 'Civil and mechanical', href: '/civil-mechanical-services' },
        { label: 'Technical manpower', href: '/technical-manpower' },
        { label: 'Industrial manpower', href: '/industrial-manpower' },
      ],
    },
    { label: 'Industries', href: '/industries', children: [] },
    { label: 'Locations', href: '/locations', children: [] },
    { label: 'Hire manpower', href: '/hire-manpower', children: [] },
    { label: 'Advertise', href: '/advertise', children: [] },
  ],
  FOOTER: [
    {
      label: 'Company',
      href: '/about',
      children: [
        { label: 'About us', href: '/about' },
        { label: 'Industries we serve', href: '/industries' },
        { label: 'Locations', href: '/locations' },
        { label: 'Contact us', href: '/contact' },
        { label: 'FAQs', href: '/faqs' },
      ],
    },
    {
      label: 'For businesses',
      href: '/hire-manpower',
      children: [
        { label: 'Hire manpower', href: '/hire-manpower' },
        { label: 'Our services', href: '/services' },
        { label: 'Client login', href: '/login/client' },
      ],
    },
    {
      label: 'Work with us',
      href: '/register-as-technician',
      children: [
        { label: 'Register as technician', href: '/register-as-technician' },
        { label: 'Register as vendor', href: '/register-as-vendor' },
        { label: 'Employee login', href: '/login/employee' },
        { label: 'Vendor login', href: '/login/vendor' },
      ],
    },
    {
      label: 'Advertise',
      href: '/advertise',
      children: [
        { label: 'Advertise with us', href: '/advertise' },
        { label: 'Advertiser registration', href: '/advertiser-registration' },
        { label: 'Advertiser login', href: '/login/advertiser' },
      ],
    },
  ],
  FOOTER_LEGAL: [
    { label: 'Privacy policy', href: '/privacy-policy', children: [] },
    { label: 'Terms and conditions', href: '/terms-and-conditions', children: [] },
  ],
};
