import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  richTextToPlain,
  sanitizeRichText,
  type BlogContent,
  type BlogPostContent,
} from '@bijliwala/contracts';
import { usePageMeta } from '@/components/cms/blocks';
import { RichHtml } from '@/components/cms/rich-html';
import { SiteLink } from '@/components/cms/site-link';
import { Skeleton } from '@/components/ui/primitives';
import { BLOG_DEFAULT } from '@/content/site/blog';
import { useSiteContent } from '@/features/cms/site-content';
import { cn } from '@/lib/utils';

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const QUOTE_HREF = '/#quote-section';

/**
 * One blog article (approved BijliWala360 blog-detail design): breadcrumb, header and byline, copy-link
 * share, photo, the article text with an "In This Article" index built from its section headings, a
 * quotation call to action and related guides. Articles are edited in Admin › Website › Site content.
 */
export default function BlogDetailPage() {
  const { slug } = useParams();
  const { data } = useSiteContent('blog', BLOG_DEFAULT);
  const post = data?.posts.find((p) => p.slug === slug);
  usePageMeta(
    data ? (post?.title ?? 'Article not found') : undefined,
    post?.excerpt ?? data?.seo.description,
  );
  if (!data) {
    return (
      <div className={cn(container, 'space-y-4 py-14')} aria-busy="true" aria-label="Loading page">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (!post) return <NotFound />;
  return <Article content={data} post={post} />;
}

function NotFound() {
  return (
    <div className={cn(container, 'py-20 text-center')}>
      <h1 className="text-2xl font-extrabold text-slate-900">Article not found</h1>
      <p className="mt-2 text-sm text-slate-600">It may have been renamed or removed.</p>
      <Link
        to="/blog"
        className="mt-6 inline-flex rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
      >
        ← All Blog Posts
      </Link>
    </div>
  );
}

interface Section {
  id: string;
  label: string;
}

/** Gives each section heading (h2) an anchor id and lists them for the index. */
function useSections(html: string) {
  return useMemo(() => {
    const sections: Section[] = [];
    let n = 0;
    const withIds = (clean: string) => {
      n = 0;
      return clean.replace(/<h2>/g, () => `<h2 id="sec-${++n}" class="scroll-mt-24">`);
    };
    for (const m of sanitizeRichText(html).matchAll(/<h2>([\s\S]*?)<\/h2>/g)) {
      const label = richTextToPlain(m[1] ?? '');
      sections.push({ id: `sec-${sections.length + 1}`, label });
    }
    return { sections, withIds };
  }, [html]);
}

function Article({ content, post }: { content: BlogContent; post: BlogPostContent }) {
  const category = content.categories.find((c) => c.key === post.category)?.label ?? '';
  const { sections, withIds } = useSections(post.html);
  const tags = (post.tags ?? '').split(/\s+/).filter(Boolean);
  const related = [
    ...content.posts.filter((p) => p.slug !== post.slug && p.category === post.category),
    ...content.posts.filter((p) => p.slug !== post.slug && p.category !== post.category),
  ].slice(0, 3);
  const labelOf = (p: BlogPostContent) => content.categories.find((c) => c.key === p.category)?.label;

  return (
    <div className="bg-white text-slate-900">
      {/* Back links, breadcrumb and article header */}
      <section className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white pb-10 pt-8 lg:pb-12">
        <div className={container}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link to="/blog" className="text-xs font-bold text-slate-600 hover:text-slate-900">
              ← All Blog Posts
            </Link>
            <SiteLink
              href={QUOTE_HREF}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
            >
              Get Site Quote
            </SiteLink>
          </div>

          <nav aria-label="Breadcrumb" className="mt-6 text-xs text-slate-500">
            <ol className="flex flex-wrap items-center gap-1.5">
              <li>
                <Link to="/" className="hover:text-slate-900">
                  Home
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li>
                <Link to="/blog" className="hover:text-slate-900">
                  Blog
                </Link>
              </li>
              {category && (
                <>
                  <li aria-hidden>/</li>
                  <li aria-current="page" className="font-semibold text-slate-800">
                    {category}
                  </li>
                </>
              )}
            </ol>
          </nav>

          <div className="mt-6 max-w-4xl">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {category && (
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 font-bold text-teal-900">
                  {category}
                </span>
              )}
              {(post.date || post.readTime) && (
                <span className="text-slate-500">
                  {[post.date && `Published ${post.date}`, post.readTime].filter(Boolean).join(' • ')}
                </span>
              )}
            </div>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl lg:leading-[1.12]">
              {post.title}
            </h1>
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-600">{post.excerpt}</p>

            <div className="mt-6 flex flex-col justify-between gap-4 border-t border-slate-200 pt-5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900 text-xs font-extrabold text-amber-400"
                >
                  BW
                </span>
                <div>
                  <div className="text-sm font-bold text-slate-900">BijliWala360 Field Operations Desk</div>
                  <div className="text-xs text-slate-500">
                    Workforce Mobilization, Attendance &amp; Billing
                  </div>
                </div>
              </div>
              <CopyLink />
            </div>
          </div>
        </div>
      </section>

      {/* Photo, article text and side index */}
      <section className="py-10 lg:py-14">
        <div className={cn(container, 'grid grid-cols-1 gap-10 lg:grid-cols-12')}>
          <article className="lg:col-span-8">
            {post.image && (
              <img
                src={post.image}
                alt={post.imageAlt}
                className="aspect-[16/9] w-full rounded-3xl border border-slate-200 object-cover shadow-sm"
              />
            )}
            <RichHtml
              html={post.html}
              transform={withIds}
              className={cn(
                'cms-prose text-[15px] leading-relaxed text-slate-700',
                post.image && 'mt-8',
                '[&_h2]:text-xl [&_h2]:font-extrabold [&_h2]:text-slate-900 sm:[&_h2]:text-2xl',
                '[&_ul]:list-none [&_ul]:pl-0 [&_li]:relative [&_li]:pl-7',
                "[&_li]:before:absolute [&_li]:before:left-0 [&_li]:before:font-bold [&_li]:before:text-teal-600 [&_li]:before:content-['✓']",
                '[&_blockquote]:rounded-2xl [&_blockquote]:border-l-4 [&_blockquote]:border-amber-500 [&_blockquote]:bg-amber-50 [&_blockquote]:p-5 [&_blockquote]:not-italic [&_blockquote]:text-slate-800',
              )}
            />
            {tags.length > 0 && (
              <ul className="mt-8 flex flex-wrap gap-2" aria-label="Tags">
                {tags.map((t) => (
                  <li
                    key={t}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600"
                  >
                    {t.startsWith('#') ? t : `#${t}`}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-8 border-t border-slate-200 pt-6">
              <Link to="/blog" className="text-sm font-bold text-amber-700 hover:underline">
                ← Back to All Articles
              </Link>
            </div>
          </article>

          <aside className="lg:col-span-4">
            <div className="space-y-6 lg:sticky lg:top-24">
              {sections.length > 0 && (
                <nav
                  aria-label="In this article"
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-5"
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    In This Article
                  </div>
                  <ol className="mt-3 space-y-2">
                    {sections.map((s) => (
                      <li key={s.id}>
                        <a
                          href={`#${s.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth' });
                          }}
                          className="text-sm font-medium text-slate-700 hover:text-amber-700"
                        >
                          {s.label}
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-white">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Manpower &amp; Field Ops
                </div>
                <h2 className="mt-2 text-lg font-extrabold">Need Verified Crew on Your Site?</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Share your site, trades and shift needs and get a quotation for verified technicians and
                  crews.
                </p>
                <SiteLink
                  href={QUOTE_HREF}
                  className="mt-4 inline-flex rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                >
                  Request Site Quotation →
                </SiteLink>
              </div>
            </div>
          </aside>
        </div>
      </section>

      {related.length > 0 && (
        <section className="border-t border-slate-200 bg-slate-50 py-12 lg:py-16">
          <div className={container}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                  Keep Reading
                </div>
                <h2 className="mt-1 text-2xl font-extrabold text-slate-900">Related Field Guides</h2>
              </div>
              <Link to="/blog" className="text-xs font-bold text-amber-700 hover:underline">
                View all posts →
              </Link>
            </div>
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
              {related.map((p) => (
                <article
                  key={p.slug}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-amber-400 hover:shadow-md"
                >
                  <div>
                    {labelOf(p) && (
                      <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                        {labelOf(p)}
                      </span>
                    )}
                    <h3 className="mt-1.5 text-base font-bold leading-snug text-slate-900">{p.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{p.excerpt}</p>
                  </div>
                  <Link
                    to={`/blog/${p.slug}`}
                    aria-label={`Read article: ${p.title}`}
                    className="mt-4 text-xs font-bold text-amber-700 hover:underline"
                  >
                    Read article →
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function CopyLink() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-teal-700" aria-live="polite">
        {copied ? 'Article link copied to clipboard.' : ''}
      </span>
      <button
        type="button"
        onClick={() => void copy()}
        className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm hover:border-slate-300"
      >
        Copy Link ↗
      </button>
    </div>
  );
}
