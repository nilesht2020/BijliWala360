import { usePageMeta } from '@/components/cms/blocks';
import { LegalPage, LegalPageSkeleton } from '@/components/legal/legal-page';
import { TERMS_DEFAULT } from '@/content/site/terms-and-conditions';
import { useSiteContent } from '@/features/cms/site-content';

/**
 * Terms and conditions (approved BijliWala360 design), linked from the footer's legal links. The text
 * is edited in Admin › Website › Site content.
 */
export default function TermsAndConditionsPage() {
  const { data } = useSiteContent('terms-and-conditions', TERMS_DEFAULT);
  usePageMeta(data?.seo.title, data?.seo.description, data?.seo.keywords);
  if (!data) return <LegalPageSkeleton />;
  return <LegalPage content={data} noticeIcon="warning" indexLabel="Terms sections" />;
}
