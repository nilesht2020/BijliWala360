/** Electrical roles shown on the Electrical services page and offered on its quote form. */
import { ELECTRICAL_DEFAULT } from '@/content/site/pages/electrical-services';

/** Catalogue slug electrical enquiries are filed under. */
export const ELECTRICAL_CATEGORY_SLUG = 'electrical';

export type RoleGroup = 'all' | 'core' | 'ops';

/** Starting list of roles; the live list is the Electrical services page's saved text. */
export const ELECTRICAL_ROLES: {
  role: string;
  group: string;
  badge: string;
  scope: string;
  detail: string;
}[] = ELECTRICAL_DEFAULT.roles.items;

export const ENGAGEMENT_DURATIONS = ['Daily', 'Weekly', 'Monthly'] as const;
