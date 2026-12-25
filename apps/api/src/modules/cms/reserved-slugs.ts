/**
 * First path segments that belong to the app and can never be CMS pages. Paths the web app builds in
 * code (/, /request-a-quote, /advertise, /become-a-provider, /services/:slug) are allowed on purpose:
 * a published CMS page there replaces the coded page.
 */
export const RESERVED_SLUG_ROOTS = new Set([
  'login',
  'admin',
  'app',
  'company',
  'provider',
  'advertiser',
  'api',
  'health',
  'forgot-password',
  'reset-password',
  'notifications',
  'i',
  'ad',
  'preview',
]);
