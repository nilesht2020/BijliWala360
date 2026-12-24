import { ManpowerServiceView } from '@/components/marketing/manpower-service-page';
import { SECURITY_SERVICES_DEFAULT } from '@/content/site/pages/security-services';
import { DesignedPageSkeleton, usePageText } from '@/features/cms/page-text';

/** Security services page (approved BijliWala360 design), linked from the Services menu. */
export default function SecurityServicesPage() {
  const t = usePageText('security-services', SECURITY_SERVICES_DEFAULT);
  if (!t) return <DesignedPageSkeleton />;
  return <ManpowerServiceView t={t} trade={/secur/i} adCategory="security-services" />;
}
