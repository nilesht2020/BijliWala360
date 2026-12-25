import type { ReactNode } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { CmsPageView } from '@/components/cms/blocks';
import { Skeleton } from '@/components/ui/primitives';
import { useCmsPage } from '@/features/cms/api';
import { usePublicSitePage } from '@/features/cms/site-content';
import { SitePageCopy } from '@/routes/public/site-page';
import { NotFoundPage } from '@/routes/public/simple-pages';

function PageSkeleton() {
  return (
    <div className="container space-y-4 py-14" aria-busy="true" aria-label="Loading page">
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="h-40" />
    </div>
  );
}

/** Any site path without a coded route: the duplicated or CMS page published there, or "Page not found". */
export function CmsRoute() {
  const { pathname } = useLocation();
  const copy = usePublicSitePage(pathname);
  const page = useCmsPage(pathname);
  if (copy.data) return <SitePageCopy key={copy.data.slug} page={copy.data} />;
  if (copy.isLoading || page.isLoading) return <PageSkeleton />;
  if (!page.data) return <NotFoundPage />;
  return <CmsPageView page={page.data} />;
}

/**
 * A coded page that editors can replace by publishing a CMS page at the same path (home, category
 * pages). The coded page is shown when there is no published page or the CMS cannot be reached.
 */
export function CmsOverride({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { slug } = useParams();
  const page = useCmsPage(pathname);
  if (page.isLoading) return <PageSkeleton />;
  if (!page.data) return <>{children}</>;
  return <CmsPageView page={page.data} pageCategory={slug} />;
}
