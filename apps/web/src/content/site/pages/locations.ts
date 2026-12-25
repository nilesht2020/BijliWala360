/** Starting text of the Locations page, shown until an admin saves it in Website › Site content. */
export const LOCATIONS_DEFAULT = {
  seo: {
    title: 'Locations',
    description: 'Cities where BijliWala360 supplies technical manpower.',
    keywords: '',
  },
  hero: {
    badge: 'Service Coverage',
    title: 'Where we work',
    lead: 'Technical manpower across India. Choose your city to see what is available near you.',
    searchLabel: 'Find a City or Corridor',
    searchPlaceholder: 'Search Bengaluru, Chennai, Hyderabad, Mumbai, New Delhi, Pune...',
    hubLabel: 'Selected hub:',
    changeLabel: 'Change',
  },
  sponsoredBar: {
    label: 'Ad · Regional Partner',
    text: '**Multi-City Technical & Facility Support** — Rapid crew matching across metro hubs and industrial belts.',
    quoteLabel: 'Request a quote →',
    link: { label: 'Advertise', href: '/advertise' },
  },
  cities: {
    eyebrow: 'Key Metro Hubs',
    title: 'Cities',
    intro: 'Click any city to set it as your active location or prefill a site quote.',
    empty: 'No matching city or corridor found.',
    activeLabel: '✓ Active hub',
    setActiveLabel: 'Set active hub',
    viewLabel: 'View {city} →',
    quoteLabel: 'Request a quote',
    /**
     * "slug" opens the city page at /locations/<slug>; "hub" must match a city in the site's city
     * picker so "Set active hub" selects it.
     */
    items: [
      {
        name: 'Bengaluru',
        slug: 'bengaluru',
        hub: 'Bengaluru, KA (560001)',
        state: 'Karnataka',
        corridors: 'Whitefield · Peenya · Electronic City',
        summary: 'Technical manpower across Bengaluru and nearby industrial & tech corridors.',
      },
      {
        name: 'Chennai',
        slug: 'chennai',
        hub: 'Chennai, TN (600001)',
        state: 'Tamil Nadu',
        corridors: 'Guindy · Ambattur · Sriperumbudur',
        summary:
          'Verified technicians in and around Chennai for maintenance, shutdowns, projects and facilities.',
      },
      {
        name: 'Hyderabad',
        slug: 'hyderabad',
        hub: 'Hyderabad, TS (500001)',
        state: 'Telangana',
        corridors: 'Gachibowli · Balanagar · Patancheru',
        summary: 'Site crews and facility technicians across Hyderabad and surrounding zones.',
      },
      {
        name: 'Mumbai',
        slug: 'mumbai',
        hub: 'Mumbai, MH (400001)',
        state: 'Maharashtra',
        corridors: 'Andheri · Thane · Navi Mumbai',
        summary: 'Commercial, industrial and residential site manpower across Mumbai & MMR.',
      },
      {
        name: 'New Delhi',
        slug: 'new-delhi',
        hub: 'Delhi NCR (110001)',
        state: 'Delhi NCR',
        corridors: 'Okhla · Gurugram · Noida',
        summary: 'Skilled trades and field operations across New Delhi and NCR hubs.',
      },
      {
        name: 'Pune',
        slug: 'pune',
        hub: 'Pune, MH (411001)',
        state: 'Maharashtra',
        corridors: 'Hinjawadi · Chakan · Pimpri-Chinchwad',
        summary: 'Plant, project and facility manpower across Pune and industrial belts.',
      },
    ],
  },
  adSpotlight: {
    badge: 'AD SLOT',
    label: 'Sponsored',
    eyebrow: 'City & State Campaign Targeting',
    title: 'Promote Your Trade Brand or Equipment in Specific Cities?',
    text: 'Target active commercial and industrial audiences across Indian states and city hubs.',
    quoteLabel: 'Request a quote',
    secondaryCta: { label: 'Book Ad Slot', href: '/advertise' },
  },
  quoteCta: {
    badge: 'Pan-India Site Dispatch',
    title: 'Need skilled people on site?',
    text: 'Tell us the trade, headcount, city and dates on our dedicated Request a Quote page to receive an itemized quotation and work-order plan, usually within one working day.',
    button: 'Request a quote',
  },
};
