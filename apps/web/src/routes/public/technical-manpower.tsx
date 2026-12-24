import { ManpowerServiceView } from '@/components/marketing/manpower-service-page';
import { TECHNICAL_MANPOWER_DEFAULT } from '@/content/site/pages/technical-manpower';
import { DesignedPageSkeleton, usePageText } from '@/features/cms/page-text';

/** Technical manpower services page (approved BijliWala360 design), linked from the Services menu. */
export default function TechnicalManpowerPage() {
  const t = usePageText('technical-manpower', TECHNICAL_MANPOWER_DEFAULT);
  if (!t) return <DesignedPageSkeleton />;
  return <ManpowerServiceView t={t} trade={/technical/i} adCategory="technical-manpower" />;
}
