import { useMemo, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import type { BlogContent, BlogPostContent } from '@bijliwala/contracts';
import { usePageMeta } from '@/components/cms/blocks';
import { SiteLink } from '@/components/cms/site-link';
import { Skeleton } from '@/components/ui/primitives';
import { BLOG_DEFAULT } from '@/content/site/blog';
import { useSiteContent } from '@/features/cms/site-content';
import { cn } from '@/lib/utils';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const ALL = 'all';

/**
 * Blog & field guides (approved BijliWala360 design): search, featured guide, category filter and article
 * grid. Each article opens at /blog/<slug> (blog-detail.tsx); older `/blog?article=<slug>` links redirect
 * there. The posts are edited in Admin › Website › Site content.
 */
export default function BlogPage() {
  const [params] = useSearchParams();
  const legacy = params.get('article');
  if (legacy) return <Navigate to={`/blog/${encodeURIComponent(legacy)}`} replace />;
  return <BlogIndex />;
}

function BlogIndex() {
  const { data } = useSiteContent('blog', BLOG_DEFAULT);
  usePageMeta(data?.seo.title, data?.seo.description, data?.seo.keywords);
  if (!data) {
    return (
      <div className={cn(container, 'space-y-4 py-14')} aria-busy="true" aria-label="Loading page">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-72" />
      </div>
    );
  }
  return <Blog content={data} />;
}

function Blog({ content }: { content: BlogContent }) {
  const [category, setCategory] = useState(ALL);
  const [query, setQuery] = useState('');

  const labels = useMemo(
    () => new Map(content.categories.map((c) => [c.key, c.label])),
    [content.categories],
  );
  const labelOf = (post: BlogPostContent) => labels.get(post.category) ?? '';
  const featured = content.posts.find((p) => p.featured) ?? content.posts[0];

  const q = query.trim().toLowerCase();
  const filtered = content.posts.filter(
    (p) =>
      (category === ALL || p.category === category) &&
      (!q ||
        p.title.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q) ||
        labelOf(p).toLowerCase().includes(q)),
  );

  return (
    <div className="bg-white text-slate-900">
      {/* Header, search and featured guide */}
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white py-12 lg:py-16">
        <div className={container}>
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              {content.eyebrow && (
                <span className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1 text-xs font-bold text-amber-900">
                  {content.eyebrow}
                </span>
              )}
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
                {content.title}
              </h1>
              {content.intro && <p className="mt-3 text-base text-slate-600">{content.intro}</p>}
            </div>
            <div className="w-full lg:w-80">
              <label
                htmlFor="blog-search"
                className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500"
              >
                Search Articles
              </label>
              <div className="relative">
                <svg
                  className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  aria-hidden
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
                <input
                  id="blog-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search GPS, GST, HVAC, technicians..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-800 shadow-sm focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {featured && (
            <article className="mt-9 grid grid-cols-1 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:grid-cols-12">
              <div className="relative min-h-[240px] bg-slate-100 lg:col-span-6">
                {featured.image && (
                  <img
                    src={featured.image}
                    alt={featured.imageAlt}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
                <span className="absolute left-4 top-4 rounded-full bg-amber-500 px-3 py-1 text-[11px] font-extrabold text-slate-950 shadow-sm">
                  Featured Guide
                </span>
              </div>
              <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-6">
                <div>
                  <div className="flex items-center gap-3 text-xs">
                    {labelOf(featured) && (
                      <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 font-bold text-teal-900">
                        {labelOf(featured)}
                      </span>
                    )}
                    <span className="text-slate-500">{meta(featured)}</span>
                  </div>
                  <h2 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                    {featured.title}
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{featured.excerpt}</p>
                </div>
                <div className="mt-6 border-t border-slate-100 pt-4">
                  <Link
                    to={`/blog/${featured.slug}`}
                    aria-label={`Read full article: ${featured.title}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
                  >
                    <span>Read Full Article</span>
                    <span aria-hidden>→</span>
                  </Link>
                </div>
              </div>
            </article>
          )}
        </div>
      </section>

      {/* Filterable article grid and call to action */}
      <section className="py-14 lg:py-20">
        <div className={container}>
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Article categories">
              {[{ key: ALL, label: 'All Articles' }, ...content.categories].map((c) => (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={category === c.key}
                  onClick={() => setCategory(c.key)}
                  className={
                    category === c.key
                      ? 'rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition'
                      : 'rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300'
                  }
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="text-xs font-semibold text-slate-500" aria-live="polite">
              {filtered.length} {filtered.length === 1 ? 'article' : 'articles'}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center">
              <div className="text-sm font-bold text-slate-800">No matching articles found</div>
              <p className="mt-1 text-xs text-slate-500">
                Try clearing your search filter or choosing another category.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((post) => (
                <article
                  key={post.slug}
                  className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-amber-400 hover:shadow-md"
                >
                  <div>
                    <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
                      {post.image && (
                        <img
                          src={post.image}
                          alt={post.imageAlt}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      )}
                      {labelOf(post) && (
                        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-bold text-slate-900 shadow-sm">
                          {labelOf(post)}
                        </span>
                      )}
                    </div>
                    <div className="p-5">
                      <div className="text-[11px] font-medium text-slate-500">{meta(post)}</div>
                      <h3 className="mt-1.5 text-base font-bold leading-snug text-slate-900">{post.title}</h3>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600">{post.excerpt}</p>
                    </div>
                  </div>
                  <div className="px-5 pb-5">
                    <Link
                      to={`/blog/${post.slug}`}
                      aria-label={`Read article: ${post.title}`}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 hover:underline"
                    >
                      <span>Read article</span>
                      <span aria-hidden>→</span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}

          {(content.cta.heading || content.cta.text) && (
            <div className="mt-14 flex flex-col justify-between gap-6 rounded-3xl border border-slate-800 bg-slate-900 p-6 text-white sm:p-8 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                {content.cta.badge && (
                  <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-3 py-1 text-[11px] font-bold text-amber-300">
                    {content.cta.badge}
                  </span>
                )}
                {content.cta.heading && (
                  <h2 className="mt-3 text-xl font-extrabold text-white sm:text-2xl">
                    {content.cta.heading}
                  </h2>
                )}
                {content.cta.text && (
                  <p className="mt-1.5 text-xs text-slate-300 sm:text-sm">{content.cta.text}</p>
                )}
              </div>
              {content.cta.actions.length > 0 && (
                <div className="flex shrink-0 flex-wrap gap-3">
                  {content.cta.actions.map((a, i) => (
                    <SiteLink
                      key={a.href + a.label}
                      href={a.href}
                      className={
                        i === 0
                          ? 'rounded-xl bg-amber-500 px-5 py-3 text-xs font-bold text-slate-950 transition hover:bg-amber-400 sm:text-sm'
                          : 'rounded-xl border border-slate-700 bg-slate-800 px-5 py-3 text-xs font-bold text-white transition hover:bg-slate-700 sm:text-sm'
                      }
                    >
                      {a.label}
                    </SiteLink>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function meta(post: BlogPostContent): string {
  return [post.date, post.readTime].filter(Boolean).join(' · ');
}
