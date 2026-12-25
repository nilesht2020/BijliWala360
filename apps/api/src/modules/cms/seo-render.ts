import { cmsMediaUrl, sanitizeRichText, type CmsBlock } from '@bijliwala/contracts';

/** HTML-escapes text and attribute values. */
export function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface RenderContext {
  categories: Array<{ name: string; slug: string }>;
  cities: Array<{ name: string; path: string }>;
}

const link = (href: string, label: string) => `<a href="${esc(href)}">${esc(label)}</a>`;

/**
 * Static HTML for a published page (ARCHITECTURE §11.6, as built). Crawlers and the first paint get
 * real content; the SPA then renders the interactive page over it. Ads and forms are left out:
 * they are interactive and have no SEO value. Rich text is sanitised again here.
 */
export function renderBlocksHtml(blocks: readonly CmsBlock[], ctx: RenderContext): string {
  const out: string[] = [];
  let h1Done = false;
  for (const b of blocks) {
    switch (b.type) {
      case 'hero': {
        const tag = h1Done ? 'h2' : 'h1';
        h1Done = true;
        out.push('<section>');
        if (b.eyebrow) out.push(`<p>${esc(b.eyebrow)}</p>`);
        out.push(`<${tag}>${esc(b.heading)}</${tag}>`);
        if (b.subheading) out.push(`<p>${esc(b.subheading)}</p>`);
        if (b.ctaLabel && b.ctaHref) out.push(`<p>${link(b.ctaHref, b.ctaLabel)}</p>`);
        if (b.secondaryCtaLabel && b.secondaryCtaHref)
          out.push(`<p>${link(b.secondaryCtaHref, b.secondaryCtaLabel)}</p>`);
        out.push('</section>');
        break;
      }
      case 'richText':
        out.push(`<section>${sanitizeRichText(b.html)}</section>`);
        break;
      case 'cardGrid':
        out.push('<section>');
        if (b.heading) out.push(`<h2>${esc(b.heading)}</h2>`);
        if (b.intro) out.push(`<p>${esc(b.intro)}</p>`);
        out.push('<ul>');
        for (const c of b.cards)
          out.push(
            `<li><h3>${c.href ? link(c.href, c.title) : esc(c.title)}</h3>${c.text ? `<p>${esc(c.text)}</p>` : ''}</li>`,
          );
        out.push('</ul></section>');
        break;
      case 'faq':
        out.push('<section>');
        if (b.heading) out.push(`<h2>${esc(b.heading)}</h2>`);
        for (const i of b.items) out.push(`<h3>${esc(i.question)}</h3><p>${esc(i.answer)}</p>`);
        out.push('</section>');
        break;
      case 'cta':
        out.push(
          `<section><h2>${esc(b.heading)}</h2>${b.text ? `<p>${esc(b.text)}</p>` : ''}<p>${link(b.buttonHref, b.buttonLabel)}</p></section>`,
        );
        break;
      case 'image':
        out.push(
          `<figure><img src="${esc(cmsMediaUrl(b.mediaId))}" alt="${esc(b.alt ?? '')}" loading="lazy">${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`,
        );
        break;
      case 'categoryList':
        if (!ctx.categories.length) break;
        out.push('<section>');
        if (b.heading) out.push(`<h2>${esc(b.heading)}</h2>`);
        out.push(
          `<ul>${ctx.categories.map((c) => `<li>${link(`/services/${c.slug}`, c.name)}</li>`).join('')}</ul></section>`,
        );
        break;
      case 'cityList':
        if (!ctx.cities.length) break;
        out.push('<section>');
        if (b.heading) out.push(`<h2>${esc(b.heading)}</h2>`);
        out.push(`<ul>${ctx.cities.map((c) => `<li>${link(c.path, c.name)}</li>`).join('')}</ul></section>`);
        break;
      default:
        break; // adSlot, embed: interactive only
    }
  }
  return out.join('');
}

/** `<head>` tags for a page. Every value is escaped. */
export function renderHeadTags(meta: {
  title: string;
  description?: string;
  keywords?: string;
  canonicalUrl: string;
  ogImageUrl?: string;
  noIndex?: boolean;
}): string {
  const tags = [
    `<title>${esc(meta.title)}</title>`,
    `<link rel="canonical" href="${esc(meta.canonicalUrl)}">`,
    `<meta property="og:title" content="${esc(meta.title)}">`,
    `<meta property="og:url" content="${esc(meta.canonicalUrl)}">`,
    '<meta property="og:type" content="website">',
  ];
  if (meta.description) {
    tags.push(`<meta name="description" content="${esc(meta.description)}">`);
    tags.push(`<meta property="og:description" content="${esc(meta.description)}">`);
  }
  if (meta.keywords) tags.push(`<meta name="keywords" content="${esc(meta.keywords)}">`);
  if (meta.ogImageUrl) tags.push(`<meta property="og:image" content="${esc(meta.ogImageUrl)}">`);
  if (meta.noIndex) tags.push('<meta name="robots" content="noindex">');
  return tags.join('\n    ');
}

export function buildSitemap(baseUrl: string, entries: Array<{ path: string; lastmod?: Date }>): string {
  const urls = entries
    .map(
      (e) =>
        `  <url><loc>${esc(baseUrl + e.path)}</loc>${e.lastmod ? `<lastmod>${e.lastmod.toISOString().slice(0, 10)}</lastmod>` : ''}</url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** Portals, sign-in and API paths are never indexed. */
export function buildRobots(baseUrl: string): string {
  return [
    'User-agent: *',
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /company',
    'Disallow: /provider',
    'Disallow: /advertiser',
    'Disallow: /app',
    'Disallow: /login',
    'Disallow: /forgot-password',
    'Disallow: /reset-password',
    'Disallow: /preview',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');
}
