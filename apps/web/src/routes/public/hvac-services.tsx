import { ManpowerServiceView } from '@/components/marketing/manpower-service-page';
import { HVAC_SERVICES_DEFAULT } from '@/content/site/pages/hvac-services';
import { DesignedPageSkeleton, usePageText } from '@/features/cms/page-text';

/** HVAC services page (approved BijliWala360 design), linked from the Services menu. */
export default function HvacServicesPage() {
  const t = usePageText('hvac-services', HVAC_SERVICES_DEFAULT);
  if (!t) return <DesignedPageSkeleton />;
  return <ManpowerServiceView t={t} trade={/hvac/i} adCategory="hvac-services" />;
}
