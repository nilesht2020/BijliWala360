import { ChevronRight, Mail, MapPin, MessageCircle, Phone, Clock } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cmsMediaUrl, sanitizeRichText, type CmsBlock, type PublicCmsPageView } from '@bijliwala/contracts';
import { Advertisement } from '@/components/ads/advertisement';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@/components/ui/primitives';
import { useCityPages, useSite } from '@/features/cms/api';
import { useCategories } from '@/features/providers/api';
import { cn } from '@/lib/utils';
import { RequestQuoteForm } from '@/routes/public/request-quote';
import { SiteLink } from './site-link';

/** Sets the tab title and meta description for a CMS page, restoring the previous ones on leave. */
export function usePageMeta(title: string | undefined, description: string | undefined, keywords?: string) {
  useEffect(() => {
    if (!title) return;
    const previous = document.title;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const created = !meta;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'description';
      document.head.appendChild(meta);
    }
    const previousDescription = meta.content;
    document.title = title;
    if (description) meta.content = description;
    return () => {
      document.title = previous;
      if (created) meta?.remove();
      else if (meta) meta.content = previousDescription;
    };
  }, [title, description]);
  // The tag may have come with the page from the server: a page without focus keywords drops it.
  useEffect(() => {
    if (!title) return;
    const clear = () => document.querySelectorAll('meta[name="keywords"]').forEach((m) => m.remove());
    clear();
    if (keywords?.trim()) {
      const meta = document.createElement('meta');
      meta.name = 'keywords';
      meta.content = keywords.trim();
      document.head.appendChild(meta);
    }
    return clear;
  }, [title, keywords]);
}

const GRID_COLS: Record<number, string> = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-2 lg:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
};

function Section({ heading, intro, children }: { heading?: string; intro?: string; children: ReactNode }) {
  return (
    <section className="container py-8 sm:py-10">
      {heading && <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{heading}</h2>}
      {intro && <p className="mt-2 max-w-3xl text-muted-foreground">{intro}</p>}
      <div className={cn((heading || intro) && 'mt-6')}>{children}</div>
    </section>
  );
}

function HeroBlock({ block, first }: { block: Extract<CmsBlock, { type: 'hero' }>; first: boolean }) {
  const Heading = first ? 'h1' : 'h2';
  return (
    <section className="border-b bg-gradient-to-b from-accent/60 to-background">
      <div
        className={cn(
          'container grid items-center gap-8 py-12 sm:py-16',
          block.imageMediaId && 'lg:grid-cols-[1.2fr_1fr]',
        )}
      >
        <div>
          {block.eyebrow && (
            <p className="text-sm font-semibold uppercase tracking-wide text-primary">{block.eyebrow}</p>
          )}
          <Heading className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">
            {block.heading}
          </Heading>
          {block.subheading && (
            <p className="mt-4 max-w-2xl text-lg text-muted-foreground">{block.subheading}</p>
          )}
          {(block.ctaLabel || block.secondaryCtaLabel) && (
            <div className="mt-6 flex flex-wrap gap-3">
              {block.ctaLabel && block.ctaHref && (
                <Button asChild size="lg">
                  <SiteLink href={block.ctaHref}>{block.ctaLabel}</SiteLink>
                </Button>
              )}
              {block.secondaryCtaLabel && block.secondaryCtaHref && (
                <Button asChild size="lg" variant="outline">
                  <SiteLink href={block.secondaryCtaHref}>{block.secondaryCtaLabel}</SiteLink>
                </Button>
              )}
            </div>
          )}
        </div>
        {block.imageMediaId && (
          <img
            src={cmsMediaUrl(block.imageMediaId)}
            alt=""
            className="aspect-[4/3] w-full rounded-2xl object-cover shadow-sm"
            loading={first ? 'eager' : 'lazy'}
            decoding="async"
          />
        )}
      </div>
    </section>
  );
}

function CategoryListBlock({ heading }: { heading?: string }) {
  const categories = useCategories();
  const top = (categories.data ?? []).filter((c) => c.level === 1 && c.isActive);
  return (
    <Section heading={heading}>
      {categories.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {top.map((c) => (
            <li key={c.id}>
              <Link
                to={`/services/${c.slug}`}
                className="flex h-full items-center justify-between gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary"
              >
                <span>
                  <span className="font-semibold">{c.name}</span>
                  {c.description && (
                    <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">
                      {c.description}
                    </span>
                  )}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function CityListBlock({ heading, stateId }: { heading?: string; stateId?: string }) {
  const cities = useCityPages(stateId);
  return (
    <Section heading={heading}>
      {cities.isLoading ? (
        <Skeleton className="h-16" />
      ) : (cities.data ?? []).length === 0 ? (
        <p className="text-muted-foreground">City pages are coming soon.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {(cities.data ?? []).map((c) => (
            <li key={c.path}>
              <Link
                to={c.path}
                className="inline-flex items-center gap-1.5 rounded-full border bg-card px-4 py-2 text-sm font-medium hover:border-primary"
              >
                <MapPin className="size-4 text-primary" aria-hidden />
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function ContactDetails() {
  const site = useSite();
  const c = site.data?.contact;
  if (site.isLoading) return <Skeleton className="h-32" />;
  if (!c) return null;
  const rows = [
    c.phone && { icon: Phone, label: 'Phone', value: c.phone, href: `tel:${c.phone.replace(/\s+/g, '')}` },
    c.whatsapp && {
      icon: MessageCircle,
      label: 'WhatsApp',
      value: c.whatsapp,
      href: `https://wa.me/${c.whatsapp.replace(/\D/g, '')}`,
    },
    c.email && { icon: Mail, label: 'Email', value: c.email, href: `mailto:${c.email}` },
    c.address && { icon: MapPin, label: 'Address', value: c.address },
    c.hours && { icon: Clock, label: 'Hours', value: c.hours },
  ].filter(Boolean) as Array<{ icon: typeof Phone; label: string; value: string; href?: string }>;
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {rows.map((r) => (
        <div key={r.label} className="flex gap-3 rounded-xl border bg-card p-4">
          <r.icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <div>
            <dt className="text-sm text-muted-foreground">{r.label}</dt>
            <dd className="font-medium">
              {r.href ? (
                <SiteLink href={r.href} className="hover:underline">
                  {r.value}
                </SiteLink>
              ) : (
                r.value
              )}
            </dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

const SIGNUP_EMBEDS = {
  TECHNICIAN_SIGNUP: {
    title: 'Register as a technician',
    text: 'Create your profile with your mobile number, upload your documents and get verified to receive job invitations.',
    href: '/login/technician',
    label: 'Register as a technician',
  },
  ADVERTISER_SIGNUP: {
    title: 'Advertise with us',
    text: 'Create an advertiser account, choose a package and slots, and track how your ads perform.',
    href: '/login/advertiser',
    label: 'Create an advertiser account',
  },
} as const;

function EmbedBlock({ block }: { block: Extract<CmsBlock, { type: 'embed' }> }) {
  if (block.embed === 'REQUEST_QUOTE_FORM')
    return (
      <Section heading={block.heading}>
        <div className="max-w-3xl">
          <RequestQuoteForm />
        </div>
      </Section>
    );
  if (block.embed === 'CONTACT_DETAILS')
    return (
      <Section heading={block.heading}>
        <ContactDetails />
      </Section>
    );
  // Vendor sign-up is no longer offered on the website; older pages that embed it show nothing.
  if (block.embed === 'VENDOR_SIGNUP') return null;
  const s = SIGNUP_EMBEDS[block.embed];
  return (
    <Section>
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{block.heading || s.title}</CardTitle>
          <CardDescription>{s.text}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link to={s.href}>{s.label}</Link>
          </Button>
        </CardContent>
      </Card>
    </Section>
  );
}

function Block({ block, first, pageCategory }: { block: CmsBlock; first: boolean; pageCategory?: string }) {
  switch (block.type) {
    case 'hero':
      return <HeroBlock block={block} first={first} />;
    case 'richText':
      return (
        <section className="container max-w-3xl py-6">
          {/* Sanitised by the API on save; sanitised again here so a bad row can never inject markup. */}
          <div className="cms-prose" dangerouslySetInnerHTML={{ __html: sanitizeRichText(block.html) }} />
        </section>
      );
    case 'cardGrid':
      return (
        <Section heading={block.heading} intro={block.intro}>
          <ul className={cn('grid gap-4', GRID_COLS[block.columns ?? 3])}>
            {block.cards.map((card, i) => {
              const body = (
                <Card className={cn('h-full', card.href && 'transition-colors hover:border-primary')}>
                  {card.imageMediaId && (
                    <img
                      src={cmsMediaUrl(card.imageMediaId)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="aspect-video w-full rounded-t-xl object-cover"
                    />
                  )}
                  <CardHeader>
                    <CardTitle className="text-lg">{card.title}</CardTitle>
                    {card.text && <CardDescription>{card.text}</CardDescription>}
                  </CardHeader>
                </Card>
              );
              return (
                <li key={i}>
                  {card.href ? (
                    <SiteLink href={card.href} className="block h-full">
                      {body}
                    </SiteLink>
                  ) : (
                    body
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      );
    case 'faq':
      return (
        <Section heading={block.heading}>
          <div className="max-w-3xl divide-y rounded-xl border bg-card">
            {block.items.map((item, i) => (
              <details key={i} className="group p-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
                  {item.question}
                  <ChevronRight
                    className="size-4 shrink-0 transition-transform group-open:rotate-90"
                    aria-hidden
                  />
                </summary>
                <p className="mt-2 whitespace-pre-line text-muted-foreground">{item.answer}</p>
              </details>
            ))}
          </div>
        </Section>
      );
    case 'cta':
      return (
        <section className="container py-8">
          <div className="flex flex-col items-start gap-4 rounded-2xl bg-primary p-6 text-primary-foreground sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div>
              <h2 className="text-2xl font-bold">{block.heading}</h2>
              {block.text && <p className="mt-1 text-primary-foreground/80">{block.text}</p>}
            </div>
            <Button asChild size="lg" variant="bolt">
              <SiteLink href={block.buttonHref}>{block.buttonLabel}</SiteLink>
            </Button>
          </div>
        </section>
      );
    case 'image':
      return (
        <figure className="container max-w-4xl py-6">
          <img
            src={cmsMediaUrl(block.mediaId)}
            alt={block.alt ?? ''}
            loading="lazy"
            decoding="async"
            className="w-full rounded-xl"
          />
          {block.caption && (
            <figcaption className="mt-2 text-center text-sm text-muted-foreground">
              {block.caption}
            </figcaption>
          )}
        </figure>
      );
    case 'adSlot':
      return (
        <div className="container">
          <Advertisement
            placementId={block.placementId}
            pageCategory={pageCategory}
            frame={(ad) => <div className="py-6">{ad}</div>}
          />
        </div>
      );
    case 'categoryList':
      return <CategoryListBlock heading={block.heading} />;
    case 'cityList':
      return <CityListBlock heading={block.heading} stateId={block.stateId} />;
    case 'embed':
      return <EmbedBlock block={block} />;
    default:
      return null;
  }
}

/** Renders a page's blocks. The first hero becomes the page's h1; without one the title is the h1. */
export function CmsBlocks({ blocks, pageCategory }: { blocks: CmsBlock[]; pageCategory?: string }) {
  return (
    <>
      {blocks.map((block, i) => (
        <Block key={block.id ?? i} block={block} first={i === 0} pageCategory={pageCategory} />
      ))}
    </>
  );
}

/** A whole published CMS page. */
export function CmsPageView({ page, pageCategory }: { page: PublicCmsPageView; pageCategory?: string }) {
  const site = useSite();
  const suffix = site.data?.seo.titleSuffix ?? '';
  const title = page.seo.title || page.title;
  usePageMeta(title.endsWith(suffix) ? title : `${title}${suffix}`, page.seo.description);
  const startsWithHero = page.blocks[0]?.type === 'hero';
  return (
    <article>
      {!startsWithHero && (
        <header className="container pt-10 sm:pt-14">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{page.title}</h1>
        </header>
      )}
      <CmsBlocks blocks={page.blocks} pageCategory={pageCategory} />
    </article>
  );
}
