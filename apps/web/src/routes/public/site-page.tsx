import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import { useParams } from 'react-router-dom';
import type { PublicSitePage, SitePageTemplate } from '@bijliwala/contracts';
import { useAuth, useCan } from '@/app/auth';
import { DesignedPageSkeleton } from '@/features/cms/page-text';
import { SitePageCopyContext, useAdminSitePage } from '@/features/cms/site-content';
import { NotFoundPage } from '@/routes/public/simple-pages';

/** The design each kind of duplicated page uses. */
const DESIGNS: Record<SitePageTemplate, LazyExoticComponent<ComponentType>> = {
  home: lazy(() => import('@/routes/public/home')),
  about: lazy(() => import('@/routes/public/about')),
  'how-it-works': lazy(() => import('@/routes/public/how-it-works')),
  contact: lazy(() => import('@/routes/public/contact')),
  services: lazy(() => import('@/routes/public/services')),
  'electrical-services': lazy(() => import('@/routes/public/electrical-services')),
  'technical-manpower': lazy(() => import('@/routes/public/technical-manpower')),
  'hire-manpower': lazy(() => import('@/routes/public/hire-manpower')),
  'industrial-manpower': lazy(() => import('@/routes/public/industrial-manpower')),
  'civil-mechanical-services': lazy(() => import('@/routes/public/civil-mechanical-services')),
  'security-services': lazy(() => import('@/routes/public/security-services')),
  'hvac-services': lazy(() => import('@/routes/public/hvac-services')),
  industries: lazy(() => import('@/routes/public/industries')),
  locations: lazy(() => import('@/routes/public/locations')),
  advertise: lazy(() => import('@/routes/public/advertise')),
  'request-a-quote': lazy(() => import('@/routes/public/request-quote')),
  'service-enquiry': lazy(() => import('@/routes/public/service-enquiry')),
  'privacy-policy': lazy(() => import('@/routes/public/privacy-policy')),
  'terms-and-conditions': lazy(() => import('@/routes/public/terms-and-conditions')),
  'refund-policy': lazy(() => import('@/routes/public/refund-policy')),
};

/** A page duplicated from Site content: the original's design showing the copy's own content. */
export function SitePageCopy({ page }: { page: Pick<PublicSitePage, 'template' | 'data'> }) {
  const Design = DESIGNS[page.template];
  return (
    <SitePageCopyContext.Provider value={page}>
      <Suspense fallback={<DesignedPageSkeleton />}>
        <Design />
      </Suspense>
    </SitePageCopyContext.Provider>
  );
}

/** /preview/:id — the saved copy as visitors would see it, for signed-in website editors only. */
export function SitePagePreview() {
  const { status } = useAuth();
  const allowed = useCan('cms.manage');
  if (status === 'loading') return <DesignedPageSkeleton />;
  return allowed ? <Preview /> : <NotFoundPage />;
}

function Preview() {
  const { id = '' } = useParams();
  const page = useAdminSitePage(id);
  if (page.isLoading) return <DesignedPageSkeleton />;
  if (!page.data) return <NotFoundPage />;
  return (
    <>
      {!page.data.published && (
        <p role="status" className="bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-950">
          Preview: this page is hidden from visitors.
        </p>
      )}
      <SitePageCopy page={page.data} />
    </>
  );
}
