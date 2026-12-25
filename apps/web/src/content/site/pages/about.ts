/** Starting text of the About page, shown until an admin saves it in Website › Site content. */
export const ABOUT_ICONS = ['shield', 'document', 'clock', 'receipt'] as const;
export const ABOUT_TAG_TONES = ['amber', 'teal', 'slate'] as const;

export const ABOUT_DEFAULT = {
  seo: {
    title: 'About BijliWala360',
    description: 'BijliWala360 connects businesses with verified technical manpower across India.',
    keywords: '',
  },
  hero: {
    badge: 'About BijliWala360',
    title: 'About **BijliWala360**',
    lead: 'We connect businesses with verified technical manpower, and skilled people with steady, fairly paid work.',
    whatWeDoTitle: 'What we do',
    whatWeDoText:
      'BijliWala360 supplies electricians, plumbers, HVAC technicians, civil and mechanical workers and industrial manpower to factories, construction sites, facilities and offices. Every technician is registered, verified and tracked on one platform, from the first enquiry to the final invoice.',
    primaryCta: { label: 'Hire Skilled Manpower', href: '/request-a-quote' },
    secondaryCta: { label: 'How we work', href: '#how-we-work' },
  },
  coverage: {
    title: 'Trades & Sites Covered',
    badge: 'End-to-End Platform',
    tradesTitle: 'Technical & Industrial Trades',
    trades: ['Electricians', 'Plumbers', 'HVAC Technicians', 'Civil & Mechanical', 'Industrial Manpower'],
    environmentsTitle: 'Work Environments',
    environments: ['Factories & Plants', 'Construction Sites', 'Facilities', 'Offices'],
    footerText: 'Tracked from enquiry to final invoice',
    footerBadge: 'One Platform',
  },
  howWeWork: {
    eyebrow: 'Operating Standards',
    title: 'How we work',
    intro:
      'Every deployment runs on clear verification, upfront work orders, approved daily attendance, and visible earnings.',
    pillars: [
      {
        title: 'Verification first',
        text: 'Identity, documents and skills are checked before deployment.',
        icon: 'shield',
      },
      {
        title: 'Transparent pricing',
        text: 'A quotation and a signed work order before work starts.',
        icon: 'document',
      },
      {
        title: 'Daily attendance',
        text: 'GPS or site-code check-in, approved by you before billing.',
        icon: 'clock',
      },
      {
        title: 'Fair pay',
        text: 'Technicians see their assignments, attendance and earnings in their own dashboard.',
        icon: 'receipt',
      },
    ],
  },
  whoWeServe: {
    eyebrow: 'Built for Every Role',
    title: 'How BijliWala360 Supports You',
    intro:
      'Purpose-built workflows for companies hiring manpower, skilled technicians, and brands advertising to site decision-makers.',
    audiences: [
      {
        tag: 'Businesses',
        tagTone: 'amber',
        title: 'For businesses',
        text: 'Hire skilled people for maintenance, projects and shutdowns.',
        cta: { label: 'Hire manpower', href: '/request-a-quote' },
      },
      {
        tag: 'Technicians',
        tagTone: 'teal',
        title: 'For technicians',
        text: 'Register once, get verified and receive work near you.',
        cta: { label: 'Register as technician', href: '/login/technician' },
      },
      {
        tag: 'Advertisers',
        tagTone: 'slate',
        title: 'For advertisers',
        text: 'Reach facility managers, contractors and site decision-makers with sponsored placements.',
        cta: { label: 'Book ad placement', href: '/advertise' },
      },
    ],
  },
};

export const ABOUT_CHOICES = { icon: ABOUT_ICONS, tagTone: ABOUT_TAG_TONES };
