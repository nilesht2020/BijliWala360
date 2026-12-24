import type { DesignedPageKey, SiteContentKey, SiteContentMap } from '@bijliwala/contracts';
import type { PageTextChoices } from '@/components/cms/page-text-form';
import { BLOG_DEFAULT } from './blog';
import { HEADER_FOOTER_DEFAULT } from './header-footer';
import { ABOUT_CHOICES, ABOUT_DEFAULT } from './pages/about';
import { ADVERTISE_CHOICES, ADVERTISE_DEFAULT } from './pages/advertise';
import { CONTACT_DEFAULT } from './pages/contact';
import { ELECTRICAL_CHOICES, ELECTRICAL_DEFAULT } from './pages/electrical-services';
import { HOME_CHOICES, HOME_DEFAULT } from './pages/home';
import { HOW_IT_WORKS_CHOICES, HOW_IT_WORKS_DEFAULT } from './pages/how-it-works';
import { INDUSTRIES_CHOICES, INDUSTRIES_DEFAULT } from './pages/industries';
import { LOCATIONS_DEFAULT } from './pages/locations';
import { REQUEST_QUOTE_DEFAULT } from './pages/request-a-quote';
import { SERVICE_ENQUIRY_DEFAULT } from './pages/service-enquiry';
import { SERVICES_CHOICES, SERVICES_DEFAULT } from './pages/services';
import { CIVIL_MECHANICAL_CHOICES, CIVIL_MECHANICAL_DEFAULT } from './pages/civil-mechanical-services';
import { SECURITY_SERVICES_CHOICES, SECURITY_SERVICES_DEFAULT } from './pages/security-services';
import { HVAC_SERVICES_CHOICES, HVAC_SERVICES_DEFAULT } from './pages/hvac-services';
import { INDUSTRIAL_MANPOWER_CHOICES, INDUSTRIAL_MANPOWER_DEFAULT } from './pages/industrial-manpower';
import { HIRE_MANPOWER_CHOICES, HIRE_MANPOWER_DEFAULT } from './pages/hire-manpower';
import { TECHNICAL_MANPOWER_CHOICES, TECHNICAL_MANPOWER_DEFAULT } from './pages/technical-manpower';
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
  home: HOME_DEFAULT,
  about: ABOUT_DEFAULT,
  'how-it-works': HOW_IT_WORKS_DEFAULT,
  contact: CONTACT_DEFAULT,
  services: SERVICES_DEFAULT,
  'electrical-services': ELECTRICAL_DEFAULT,
  'technical-manpower': TECHNICAL_MANPOWER_DEFAULT,
  'hire-manpower': HIRE_MANPOWER_DEFAULT,
  'industrial-manpower': INDUSTRIAL_MANPOWER_DEFAULT,
  'civil-mechanical-services': CIVIL_MECHANICAL_DEFAULT,
  'security-services': SECURITY_SERVICES_DEFAULT,
  'hvac-services': HVAC_SERVICES_DEFAULT,
  industries: INDUSTRIES_DEFAULT,
  locations: LOCATIONS_DEFAULT,
  advertise: ADVERTISE_DEFAULT,
  'request-a-quote': REQUEST_QUOTE_DEFAULT,
  'service-enquiry': SERVICE_ENQUIRY_DEFAULT,
};

/** Fields of a designed page whose value is picked from a list (icons, colours, groups). */
export const DESIGNED_PAGE_CHOICES: Partial<Record<DesignedPageKey, PageTextChoices>> = {
  home: HOME_CHOICES,
  about: ABOUT_CHOICES,
  'how-it-works': HOW_IT_WORKS_CHOICES,
  services: SERVICES_CHOICES,
  'electrical-services': ELECTRICAL_CHOICES,
  'technical-manpower': TECHNICAL_MANPOWER_CHOICES,
  'hire-manpower': HIRE_MANPOWER_CHOICES,
  'industrial-manpower': INDUSTRIAL_MANPOWER_CHOICES,
  'civil-mechanical-services': CIVIL_MECHANICAL_CHOICES,
  'security-services': SECURITY_SERVICES_CHOICES,
  'hvac-services': HVAC_SERVICES_CHOICES,
  industries: INDUSTRIES_CHOICES,
  advertise: ADVERTISE_CHOICES,
};
