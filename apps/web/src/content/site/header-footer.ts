import type { HeaderFooterContent } from '@bijliwala/contracts';

/** Starting header and footer text, shown until an admin saves it in Website › Site content. */
export const HEADER_FOOTER_DEFAULT: HeaderFooterContent = {
  announcement: {
    enabled: true,
    badge: 'PAN-INDIA',
    text: 'Verified Technical Workforce & Field Operations across **36 States & UTs** · **130+ Major Cities**',
    links: [
      { label: 'Register as Technician', href: '/login/technician' },
      { label: 'Advertise with Us', href: '/advertise' },
      { label: '24×7 Site Support', href: '/#quote-section' },
    ],
  },
  tagline: 'Workforce & Field Ops',
  footer: {
    blurb:
      'Technical manpower, field service operations, digital work orders, attendance & billing workflows, and B2B/trade advertising across India.',
    badges: ['36 States & UTs', '130+ Cities', 'GST Ready'],
    copyright: '© {year} BijliWala360. All rights reserved. Powered by DDLP Private Limited',
  },
};
