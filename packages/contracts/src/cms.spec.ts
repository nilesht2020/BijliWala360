import {
  cmsBlockSchema,
  cmsMediaIdsOf,
  cmsPageCreateSchema,
  cmsPagePath,
  DESIGNED_PAGE_KEYS,
  isSafeHref,
  PAGE_TEXT_LIMITS,
  pageTextSchema,
  SITE_CONTENT_KEYS,
  SITE_CONTENT_META,
  SITE_CONTENT_SCHEMAS,
  richTextToPlain,
  sanitizeRichText,
  slugifyName,
} from './index';

describe('sanitizeRichText (FR-CMS-03)', () => {
  it('keeps simple formatting', () => {
    const html =
      '<h2>Title</h2><p>Some <strong>bold</strong> and <em>italic</em> text.</p><ul><li>One</li></ul>';
    expect(sanitizeRichText(html)).toBe(html);
  });

  it('removes scripts, styles and iframes with their content', () => {
    expect(
      sanitizeRichText('<p>a</p><script>alert(1)</script><style>p{}</style><iframe src="x">y</iframe>b'),
    ).toBe('<p>a</p>b');
    expect(sanitizeRichText('<script><script>x</script>y</script>z')).toBe('z');
  });

  it('drops every attribute except safe link attributes', () => {
    expect(sanitizeRichText('<p style="color:red" onclick="x()" class="c">t</p>')).toBe('<p>t</p>');
    expect(sanitizeRichText('<img src=x onerror=alert(1)>ok')).toBe('ok');
    expect(sanitizeRichText('<a href="/about" onmouseover="x">About</a>')).toBe('<a href="/about">About</a>');
  });

  it('blocks javascript: and data: links, including encoded and spaced ones', () => {
    for (const href of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'java\tscript:alert(1)',
      '&#106;avascript:alert(1)',
      'javascript&colon;alert(1)',
      'data:text/html;base64,PHNjcmlwdD4=',
      '//evil.example/x',
      'vbscript:x',
    ]) {
      expect(sanitizeRichText(`<a href="${href}">x</a>`)).toBe('<a>x</a>');
    }
  });

  it('marks external links as nofollow in a new tab', () => {
    expect(sanitizeRichText('<a href="https://example.com">x</a>')).toBe(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer nofollow">x</a>',
    );
  });

  it('escapes stray markup, removes comments and closes open tags', () => {
    expect(sanitizeRichText('1 < 2 & 3 > 2')).toBe('1 &lt; 2 &amp; 3 &gt; 2');
    expect(sanitizeRichText('<p>a<!-- <script>x</script> -->b')).toBe('<p>ab</p>');
    expect(sanitizeRichText('<p><strong>open')).toBe('<p><strong>open</strong></p>');
    expect(sanitizeRichText('</p>stray</strong>')).toBe('stray');
    expect(sanitizeRichText('<p>&amp; &copy; &#169;</p>')).toBe('<p>&amp; &copy; &#169;</p>');
  });

  it('is idempotent', () => {
    const dirty = '<p onclick=x>Hi <a href="javascript:x">y</a><b>z</p><svg><script>1</script></svg>';
    const once = sanitizeRichText(dirty);
    expect(sanitizeRichText(once)).toBe(once);
  });

  it('gives plain text', () => {
    expect(richTextToPlain('<h2>A</h2><p>b &amp; c</p>')).toBe('A b & c');
  });
});

describe('CMS helpers', () => {
  it('validates links', () => {
    expect(isSafeHref('/services/electrical')).toBe(true);
    expect(isSafeHref('tel:+919000000000')).toBe(true);
    expect(isSafeHref('mailto:a@b.in')).toBe(true);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('//evil.example')).toBe(false);
  });

  it('maps slugs to paths and names to slugs', () => {
    expect(cmsPagePath('home')).toBe('/');
    expect(cmsPagePath('services/electrical')).toBe('/services/electrical');
    expect(slugifyName('  Navi Mumbai (CBD) ')).toBe('navi-mumbai-cbd');
  });

  it('validates pages and blocks', () => {
    expect(cmsPageCreateSchema.safeParse({ slug: 'Bad Slug', title: 'x' }).success).toBe(false);
    expect(cmsPageCreateSchema.safeParse({ slug: 'locations/pune', title: 'Pune' }).success).toBe(true);
    expect(
      cmsBlockSchema.safeParse({ type: 'cta', heading: 'h', buttonLabel: 'b', buttonHref: 'javascript:x' })
        .success,
    ).toBe(false);
    expect(cmsBlockSchema.safeParse({ type: 'adSlot', placementId: 'NOT_A_SLOT' }).success).toBe(false);
    expect(cmsBlockSchema.safeParse({ type: 'unknown' }).success).toBe(false);
  });

  it('lists referenced media', () => {
    const a = '64b000000000000000000001';
    const b = '64b000000000000000000002';
    const blocks = cmsPageCreateSchema.parse({
      slug: 'x',
      title: 'x',
      blocks: [
        { type: 'hero', heading: 'h', imageMediaId: a },
        { type: 'cardGrid', cards: [{ title: 't', imageMediaId: a }] },
        { type: 'image', mediaId: b },
      ],
    }).blocks;
    expect(cmsMediaIdsOf(blocks).sort()).toEqual([a, b]);
  });
});

describe('designed page text (FR-CMS-04)', () => {
  const page = {
    seo: { title: 'About us', description: 'Who we are' },
    hero: { title: '  About **BijliWala360**  ', show: true, count: 3 },
    pillars: [{ title: 'Verification first', text: 'Checked', href: '/request-a-quote' }],
    chips: ['Electricians', 'Plumbers'],
  };

  it('registers every designed page as editable site content with a public path', () => {
    for (const key of DESIGNED_PAGE_KEYS) {
      expect(SITE_CONTENT_KEYS).toContain(key);
      expect(SITE_CONTENT_SCHEMAS[key]).toBe(pageTextSchema);
      expect(SITE_CONTENT_META[key].path).toMatch(/^\//);
    }
  });

  it('accepts text, numbers, switches, lists and groups, and trims text', () => {
    const parsed = pageTextSchema.parse(page);
    expect(parsed.hero).toEqual({ title: 'About **BijliWala360**', show: true, count: 3 });
    expect(parsed.chips).toEqual(['Electricians', 'Plumbers']);
  });

  it('checks every link field with the safe-link rule', () => {
    for (const href of ['javascript:alert(1)', '//evil.example', 'data:text/html,x']) {
      const r = pageTextSchema.safeParse({ cta: { label: 'Go', href } });
      expect(r.success).toBe(false);
    }
    expect(
      pageTextSchema.safeParse({ cta: { href: 'https://example.com' }, ctaHref: '/contact' }).success,
    ).toBe(true);
    expect(pageTextSchema.safeParse({ heroHref: 'javascript:x' }).success).toBe(false);
  });

  it('refuses anything that is not plain text, numbers, switches, lists or groups', () => {
    for (const bad of [
      null,
      [],
      'text',
      { a: null },
      { a: new Date() },
      { 'bad key': 'x' },
      { __proto__x: 'x' },
    ]) {
      expect(pageTextSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('bounds text length, list size, depth and the whole page', () => {
    const tooLong = 'x'.repeat(PAGE_TEXT_LIMITS.textLength + 1);
    expect(pageTextSchema.safeParse({ a: tooLong }).success).toBe(false);
    expect(pageTextSchema.safeParse({ a: Array(PAGE_TEXT_LIMITS.listItems + 1).fill('x') }).success).toBe(
      false,
    );
    expect(
      pageTextSchema.safeParse({ a: { b: { c: { d: { e: { f: { g: { h: 'x' } } } } } } } }).success,
    ).toBe(false);
    const many = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`f${i}`, 'x'.repeat(PAGE_TEXT_LIMITS.textLength)]),
    );
    expect(pageTextSchema.safeParse(many).success).toBe(false);
  });
});
