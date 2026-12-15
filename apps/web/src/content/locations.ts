/**
 * Key metro hubs on the Locations page (approved BijliWala360 design). `hub` matches a label in
 * MAJOR_CITIES (content/home.ts) so "Set active hub" picks the same value as the city picker;
 * `slug` is the CMS city page at /locations/{slug} (seeded in api cms/seed-pages.ts).
 */
export interface LocationHub {
  name: string;
  slug: string;
  hub: string;
  state: string;
  corridors: string;
  summary: string;
}

export const LOCATION_HUBS: LocationHub[] = [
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
];
