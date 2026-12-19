import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Advertisement } from '@/components/ads/advertisement';
import { AdvertiserBanner } from '@/components/marketing/home/advertiser-banner';
import { BudgetPlanner } from '@/components/marketing/home/budget-planner';
import { HomeHero } from '@/components/marketing/home/hero';
import { HomeTextProvider } from '@/components/marketing/home/home-text';
import { QuoteDesk } from '@/components/marketing/home/quote-desk';
import {
  FALLBACK_TRADES,
  HomeQuoteProvider,
  type TradeOption,
} from '@/components/marketing/home/quote-state';
import { ServicesCarousel } from '@/components/marketing/home/services-carousel';
import { TopSponsoredBanner } from '@/components/marketing/home/sponsored';
import {
  BlogPreview,
  HomeFaq,
  HowItWorks,
  PartnerEcosystem,
  StatsStrip,
  Testimonials,
  WhyChooseUs,
} from '@/components/marketing/home/static-sections';
import type { CategoryCardData } from '@/components/marketing/service-category-card';
import { FALLBACK_CATEGORIES } from '@/content/home';
import { HOME_DEFAULT } from '@/content/site/pages/home';
import { DesignedPageSkeleton, usePageText } from '@/features/cms/page-text';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-client';

/**
 * Public home page (approved BijliWala360 design). Its words come from Admin › Website › Site
 * content › Home page.
 */
export default function HomePage() {
  const text = usePageText('home', HOME_DEFAULT);
  const [search] = useSearchParams();
  const { hash } = useLocation();
  const categories = useQuery({
    queryKey: queryKeys.categories.tree(),
    queryFn: () => api.get<CategoryCardData[]>('/public/categories', { level: 1 }),
  });

  // Fall back to the design's starter cards when the catalogue is empty or cannot be loaded.
  const list: CategoryCardData[] = useMemo(
    () => (categories.data?.length ? categories.data : categories.isLoading ? [] : FALLBACK_CATEGORIES),
    [categories.data, categories.isLoading],
  );
  const trades: TradeOption[] = useMemo(
    () =>
      categories.data?.length
        ? categories.data.map((c) => ({ slug: c.slug, name: c.name }))
        : FALLBACK_TRADES,
    [categories.data],
  );
  const defaultTrade = categories.isLoading ? '' : (trades[0]?.slug ?? '');

  // Links such as "/#quote-section" from other pages: scroll once the section exists.
  useEffect(() => {
    if (!hash) return;
    const id = window.setTimeout(
      () => document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView?.({ block: 'start' }),
      50,
    );
    return () => window.clearTimeout(id);
  }, [hash]);

  if (!text) return <DesignedPageSkeleton />;
  return (
    <HomeTextProvider value={text}>
      <HomeQuoteProvider defaultTrade={defaultTrade}>
        <div className="bg-white font-sans text-slate-900 antialiased">
          <HomeHero trades={trades} />
          <TopSponsoredBanner />
          <StatsStrip />
          <ServicesCarousel categories={list} loading={categories.isLoading} search={search.get('q') ?? ''} />
          <BudgetPlanner />
          <WhyChooseUs />
          <HowItWorks />
          <PartnerEcosystem />
          <Testimonials />
          <BlogPreview />
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <Advertisement placementId="AD_HOME_BOTTOM" frame={(ad) => <div className="py-8">{ad}</div>} />
          </div>
          <AdvertiserBanner />
          <QuoteDesk trades={trades} />
          <HomeFaq />
        </div>
      </HomeQuoteProvider>
    </HomeTextProvider>
  );
}
