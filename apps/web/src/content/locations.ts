import { LOCATIONS_DEFAULT } from '@/content/site/pages/locations';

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

/** Starting list of hubs; the live list is the Locations page's saved text. */
export const LOCATION_HUBS: LocationHub[] = LOCATIONS_DEFAULT.cities.items;
