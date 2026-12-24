import { ManpowerServiceView } from '@/components/marketing/manpower-service-page';
import { CIVIL_MECHANICAL_DEFAULT } from '@/content/site/pages/civil-mechanical-services';
import { DesignedPageSkeleton, usePageText } from '@/features/cms/page-text';

/** Civil & mechanical services page (approved BijliWala360 design), linked from the Services menu. */
export default function CivilMechanicalServicesPage() {
  const t = usePageText('civil-mechanical-services', CIVIL_MECHANICAL_DEFAULT);
  if (!t) return <DesignedPageSkeleton />;
  return <ManpowerServiceView t={t} trade={/civil|mechanical/i} adCategory="civil-mechanical-services" />;
}
