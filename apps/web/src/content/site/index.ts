import type { SiteContentKey, SiteContentMap } from '@bijliwala/contracts';
import { BLOG_DEFAULT } from './blog';
import { HEADER_FOOTER_DEFAULT } from './header-footer';
import { PRIVACY_POLICY_DEFAULT } from './privacy-policy';
import { REFUND_POLICY_DEFAULT } from './refund-policy';
import { TERMS_DEFAULT } from './terms-and-conditions';

/** Starting text of every editable key: what the site shows until an admin saves it. */
export const SITE_CONTENT_DEFAULTS: { [K in SiteContentKey]: SiteContentMap[K] } = {
  'header-footer': HEADER_FOOTER_DEFAULT,
  'privacy-policy': PRIVACY_POLICY_DEFAULT,
  'terms-and-conditions': TERMS_DEFAULT,
  'refund-policy': REFUND_POLICY_DEFAULT,
  blog: BLOG_DEFAULT,
};
