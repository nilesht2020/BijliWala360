import { ManpowerServiceView } from '@/components/marketing/manpower-service-page';
import { INDUSTRIAL_MANPOWER_DEFAULT } from '@/content/site/pages/industrial-manpower';
import { DesignedPageSkeleton, usePageText } from '@/features/cms/page-text';

/** Industrial manpower services page (approved BijliWala360 design), linked from the Services menu. */
export default function IndustrialManpowerPage() {
  const t = usePageText('industrial-manpower', INDUSTRIAL_MANPOWER_DEFAULT);
  if (!t) return <DesignedPageSkeleton />;
  return <ManpowerServiceView t={t} trade={/industrial/i} adCategory="industrial-manpower" />;
}
