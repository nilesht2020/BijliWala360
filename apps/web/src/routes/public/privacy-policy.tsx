import { usePageMeta } from '@/components/cms/blocks';
import { LegalPage, LegalPageSkeleton } from '@/components/legal/legal-page';
import { PRIVACY_POLICY_DEFAULT } from '@/content/site/privacy-policy';
import { useSiteContent } from '@/features/cms/site-content';

/**
 * Privacy policy (approved BijliWala360 design), linked from the footer's legal links and from the
 * registration consents. The text is edited in Admin › Website › Site content.
 */
export default function PrivacyPolicyPage() {
  const { data } = useSiteContent('privacy-policy', PRIVACY_POLICY_DEFAULT);
  usePageMeta(data?.seo.title, data?.seo.description, data?.seo.keywords);
  if (!data) return <LegalPageSkeleton />;
  return <LegalPage content={data} noticeIcon="info" indexLabel="Privacy policy sections" />;
}
