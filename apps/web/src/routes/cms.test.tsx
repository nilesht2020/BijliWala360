import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type {
  CmsPageSummaryView,
  CmsPageView,
  GeoDistrictView,
  GeoStateView,
  Permission,
  PublicCmsPageView,
  PublicSiteView,
  SessionUser,
  SiteContentKey,
} from '@bijliwala/contracts';
import { SITE_CONTENT_KEYS, SITE_CONTENT_SCHEMAS } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { SITE_CONTENT_DEFAULTS } from '@/content/site';
import { BLOG_DEFAULT } from '@/content/site/blog';
import { HEADER_FOOTER_DEFAULT } from '@/content/site/header-footer';
import { PRIVACY_POLICY_DEFAULT } from '@/content/site/privacy-policy';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown, meta?: unknown) =>
  HttpResponse.json({ success: true, data, ...(meta ? { meta } : {}) });
const notFound = () =>
  HttpResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, { status: 404 });

const admin = (permissions: Permission[]): SessionUser => ({
  id: 'a'.repeat(24),
  name: 'Meera Joshi',
  userType: 'ADMIN',
  roleCodes: [],
  permissions,
  scopes: [{ type: 'PLATFORM' }],
  mfaEnabled: true,
});

let me: SessionUser = admin([]);
const seen: Array<{ method: string; path: string; headers: Record<string, string>; body?: unknown }> = [];

const site: PublicSiteView = {
  name: 'BijliWala360',
  contact: { phone: '+91 20 4000 0000', email: 'hello@example.in', whatsapp: '', address: 'Pune', hours: '' },
  social: [],
  appLinks: { appStore: '', playStore: '' },
  seo: { titleSuffix: ' | BijliWala360', description: 'Skilled manpower' },
  header: [
    {
      label: 'Services',
      href: '/services',
      children: [{ label: 'Electrical', href: '/electrical-services' }],
    },
    { label: 'Contact', href: '/contact', children: [] },
  ],
  footer: [{ label: 'Company', href: '/about', children: [{ label: 'About us', href: '/about' }] }],
  footerLegal: [{ label: 'Privacy policy', href: '/privacy-policy', children: [] }],
  headerFooter: null,
};

const aboutPage: PublicCmsPageView = {
  slug: 'our-story',
  path: '/our-story',
  type: 'STATIC',
  title: 'About us',
  seo: {
    title: 'About BijliWala360',
    description: 'Who we are',
    noIndex: false,
    canonicalUrl: 'https://x/about',
  },
  blocks: [
    {
      id: 'b1',
      type: 'hero',
      heading: 'People you can rely on',
      ctaLabel: 'Hire us',
      ctaHref: '/hire-manpower',
    },
    { id: 'b2', type: 'richText', html: '<p>We are <strong>verified</strong>.</p><script>alert(1)</script>' },
    {
      id: 'b3',
      type: 'faq',
      heading: 'Questions',
      items: [{ question: 'Do you cover Pune?', answer: 'Yes.' }],
    },
    { id: 'b4', type: 'cta', heading: 'Ready?', buttonLabel: 'Contact us', buttonHref: '/contact' },
  ],
  publishedAt: '2026-12-05T10:00:00Z',
};

const summary: CmsPageSummaryView = {
  id: 'c'.repeat(24),
  slug: 'about',
  path: '/about',
  type: 'STATIC',
  title: 'About us',
  status: 'PUBLISHED',
  hasUnpublishedChanges: true,
  publishedAt: '2026-12-05T10:00:00Z',
  updatedAt: '2026-12-05T11:00:00Z',
  version: 4,
};

const editorPage: CmsPageView = {
  ...summary,
  seo: { noIndex: false },
  draft: {
    title: 'About us',
    seo: { noIndex: false },
    blocks: [{ id: 'b1', type: 'hero', heading: 'People you can rely on' }],
  },
  published: { title: 'About us', seo: { noIndex: false }, blocks: [], publishNo: 2 },
  showInSitemap: true,
  isSystem: true,
};

const states: GeoStateView[] = [
  {
    id: '1'.repeat(24),
    code: 'MH',
    name: 'Maharashtra',
    gstStateCode: '27',
    isUT: false,
    isActive: true,
    version: 0,
  },
];
const districts: GeoDistrictView[] = [
  { id: '2'.repeat(24), stateId: states[0]!.id, name: 'Pune', isActive: true, version: 0 },
];

/** Saved site content by key (FR-CMS-04); a missing key shows the starting text. */
const savedContent: Partial<Record<SiteContentKey, unknown>> = {};
/** Versions of keys saved during a test: the editor reloads with the new one. */
let savedVersions: Record<string, number> = {};
const contentView = (key: string) => ({
  key,
  data: savedContent[key as SiteContentKey] ?? null,
  version: savedVersions[key] ?? (savedContent[key as SiteContentKey] ? 2 : 0),
});

const record = async (request: Request, path: string) => {
  const text = request.method === 'GET' ? '' : await request.text();
  seen.push({
    method: request.method,
    path,
    headers: Object.fromEntries(request.headers.entries()),
    ...(text ? { body: JSON.parse(text) as unknown } : {}),
  });
};

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/public/site`, () => ok(site)),
  mswHttp.get(`${base}/public/ads/placements/:id`, () => ok({ placementId: 'x', ads: [] })),
  mswHttp.get(`${base}/public/cms/page`, ({ request }) => {
    const path = new URL(request.url).searchParams.get('path');
    return path === '/our-story' ? ok(aboutPage) : notFound();
  }),
  mswHttp.get(`${base}/admin/cms/pages`, () => ok([summary], { page: 1, pageSize: 100, total: 1 })),
  mswHttp.get(`${base}/admin/cms/pages/:id`, () => ok(editorPage)),
  mswHttp.get(`${base}/admin/cms/pages/:id/versions`, () =>
    ok([
      {
        publishNo: 2,
        title: 'About us',
        publishedAt: '2026-12-05T10:00:00Z',
        publishedBy: 'x',
        blockCount: 1,
      },
    ]),
  ),
  mswHttp.patch(`${base}/admin/cms/pages/:id`, async ({ request }) => {
    await record(request, '/save');
    const title = (seen.at(-1)?.body as { title?: string } | undefined)?.title ?? editorPage.title;
    return ok({ ...editorPage, title, draft: { ...editorPage.draft, title }, version: 5 });
  }),
  mswHttp.post(`${base}/admin/cms/pages/:id/publish`, async ({ request }) => {
    await record(request, '/publish');
    return ok({ ...editorPage, hasUnpublishedChanges: false });
  }),
  mswHttp.get(`${base}/admin/cms/menus/:key`, ({ params }) =>
    ok({ key: params.key, items: site.header, version: 3 }),
  ),
  mswHttp.get(`${base}/admin/cms/site-links/:name`, ({ params }) =>
    ok(
      params.name === 'apps'
        ? { key: 'site.appLinks', value: { appStore: '', playStore: '' }, version: 0 }
        : {
            key: 'site.social',
            value: [{ label: 'Facebook', href: 'https://facebook.com/old' }],
            version: 2,
          },
    ),
  ),
  mswHttp.put(`${base}/admin/cms/site-links/:name`, async ({ request, params }) => {
    await record(request, `/site-links/${params.name as string}`);
    const body = JSON.parse(seen[seen.length - 1]?.body ? JSON.stringify(seen[seen.length - 1]!.body) : '{}');
    return ok({ value: body.value, version: 3 });
  }),
  mswHttp.put(`${base}/admin/cms/menus/:key`, async ({ request }) => {
    await record(request, '/menu');
    return ok({ key: 'HEADER', items: site.header, version: 4 });
  }),
  mswHttp.get(`${base}/public/site-content/:key`, ({ params }) => ok(contentView(params.key as string))),
  mswHttp.get(`${base}/admin/cms/site-content`, () =>
    ok([
      { key: 'header-footer', label: 'Header & footer', customised: false, version: 0 },
      {
        key: 'privacy-policy',
        label: 'Privacy policy',
        path: '/privacy-policy',
        customised: true,
        version: 2,
        updatedAt: '2026-12-16T10:00:00Z',
      },
    ]),
  ),
  mswHttp.get(`${base}/admin/cms/site-content/:key`, ({ params }) => ok(contentView(params.key as string))),
  mswHttp.put(`${base}/admin/cms/site-content/:key`, async ({ request, params }) => {
    await record(request, `/content/${params.key as string}`);
    savedVersions[params.key as string] = 1;
    return ok({ key: params.key, data: seen.at(-1)?.body, version: 1 });
  }),
  mswHttp.get(`${base}/admin/geo/states`, () => ok(states)),
  mswHttp.get(`${base}/admin/geo/districts`, () => ok(districts)),
  mswHttp.get(`${base}/admin/geo/cities`, () => ok([])),
  mswHttp.post(`${base}/admin/geo/cities`, async ({ request }) => {
    await record(request, '/city');
    return ok({
      id: '3'.repeat(24),
      stateId: states[0]!.id,
      districtId: districts[0]!.id,
      name: 'Hinjewadi',
      slug: 'hinjewadi',
      isActive: true,
      version: 0,
    });
  }),
  mswHttp.post(`${base}/admin/geo/import`, async ({ request }) => {
    await record(request, '/import');
    return ok({
      dryRun: true,
      rows: 2,
      districtsCreated: 1,
      citiesCreated: 2,
      pinCodesCreated: 2,
      pinCodesUpdated: 0,
      errors: [{ row: 3, message: 'Unknown state code 99' }],
    });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  savedVersions = {};
  seen.length = 0;
  for (const key of Object.keys(savedContent)) delete savedContent[key as SiteContentKey];
  tokenStore.set(null);
  document.title = '';
});
afterAll(() => server.close());

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}

describe('public website from the CMS (FR-WEB-01..03)', () => {
  it('renders a published page with its blocks, title and sanitised text', async () => {
    renderAt('/our-story');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'People you can rely on' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('verified').tagName).toBe('STRONG');
    expect(document.querySelector('main script')).toBeNull();
    expect(screen.getByText('Do you cover Pune?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/contact');
    await waitFor(() => expect(document.title).toBe('About BijliWala360 | BijliWala360'));
  });

  it('builds the header and footer from the CMS menus', async () => {
    renderAt('/our-story');
    const footer = await screen.findByRole('navigation', { name: 'Footer' }, { timeout: 5000 });
    expect(within(footer).getByRole('link', { name: 'About us' })).toHaveAttribute('href', '/about');
    expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy-policy');
    const main = screen.getByRole('navigation', { name: 'Main' });
    expect(within(main).getByRole('link', { name: 'Electrical' })).toHaveAttribute(
      'href',
      '/electrical-services',
    );
  });

  it('shows "page not found" when no page is published at the path', async () => {
    renderAt('/no-such-page');
    expect(await screen.findByText('Page not found', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('keeps the designed home page when the CMS has no published home page', async () => {
    renderAt('/');
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: /On-Demand Technical Manpower & Field Services Across India/ },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
  });
});

describe('editable designed pages and header/footer (FR-CMS-04)', () => {
  it.each(SITE_CONTENT_KEYS)(
    'starting text for %s passes its own schema, so it can be saved as-is',
    (key) => {
      const res = SITE_CONTENT_SCHEMAS[key].safeParse(SITE_CONTENT_DEFAULTS[key]);
      expect(res.success ? [] : res.error.issues).toEqual([]);
    },
  );

  it('lays saved About text over its starting text and shows it as plain text', async () => {
    savedContent.about = {
      seo: { title: 'About our crews', description: 'Who we are' },
      hero: { title: 'About **Our Crews** <b>now</b>' },
      howWeWork: { pillars: [{ title: 'Safety first', text: 'Checked daily', icon: 'not-an-icon' }] },
    };
    renderAt('/about');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'About Our Crews <b>now</b>' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Our Crews')).toHaveClass('text-amber-600');
    // A saved list replaces the starting list; fields never saved keep their starting text.
    expect(screen.getByRole('heading', { name: 'Safety first' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Verification first' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Hire Skilled Manpower/ })).toHaveAttribute(
      'href',
      '/request-a-quote',
    );
    await waitFor(() => expect(document.title).toBe('About our crews'));
  });

  it('shows saved Home page text in its sections', async () => {
    savedContent.home = {
      hero: { title: 'Crews on demand, anywhere' },
      faq: { title: 'Common questions', faqs: [{ q: 'How fast can a crew start?', a: 'Often next day.' }] },
    };
    renderAt('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Crews on demand, anywhere' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Common questions' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'How fast can a crew start?' })).toBeInTheDocument();
    // Sections not saved keep their starting text.
    expect(screen.getByRole('heading', { name: 'Recent From the Blog' })).toBeInTheDocument();
  });

  it('shows the blog with a featured guide, filters, search and a linkable article reader', async () => {
    const router = renderAt('/blog');
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Guides for Technical Manpower, Site Ops & Billing' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Featured Guide')).toBeInTheDocument();
    expect(screen.getByText('6 articles')).toBeInTheDocument();

    const categories = screen.getByRole('group', { name: 'Article categories' });
    await userEvent.click(within(categories).getByRole('button', { name: 'Billing & GST' }));
    expect(screen.getByText('1 article')).toBeInTheDocument();
    await userEvent.click(within(categories).getByRole('button', { name: 'All Articles' }));
    await userEvent.type(screen.getByLabelText('Search Articles'), 'radius');
    expect(screen.getByText('1 article')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Search Articles'));
    await userEvent.type(screen.getByLabelText('Search Articles'), 'zzz');
    expect(screen.getByText('No matching articles found')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Search Articles'));

    await userEvent.click(
      screen.getByRole('link', {
        name: 'Read article: Preventive HVAC & Electrical Maintenance Checklists for Peak Uptime',
      }),
    );
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Preventive HVAC & Electrical Maintenance Checklists for Peak Uptime',
      }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/blog/hvac-amc-checklists');
    expect(screen.getByText(/Emergency breakdowns cost significantly more/)).toBeInTheDocument();
    expect(screen.queryByText(/vendor/i)).not.toBeInTheDocument();
  });

  it('shows an article page with its index, hashtags and related guides', async () => {
    renderAt('/blog/gps-site-attendance');
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'How GPS & Site-Code Attendance Keeps Multi-Site Crews Accountable' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    const index = screen.getByRole('navigation', { name: 'In this article' });
    expect(within(index).getAllByRole('link')).toHaveLength(4);
    expect(
      within(index).getByRole('link', { name: '3. Connecting Approved Shifts to GST Invoicing & Payroll' }),
    ).toHaveAttribute('href', '#sec-3');
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: '3. Connecting Approved Shifts to GST Invoicing & Payroll',
      }),
    ).toHaveAttribute('id', 'sec-3');
    expect(screen.getByText('#GPSAttendance')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Related Field Guides' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy Link ↗' })).toBeInTheDocument();
    expect(screen.queryByText(/vendor/i)).not.toBeInTheDocument();
  });

  it('redirects old article links and shows saved blog posts', async () => {
    savedContent.blog = {
      ...BLOG_DEFAULT,
      posts: [{ ...BLOG_DEFAULT.posts[1]!, title: 'Edited GST guide', html: '<p>Edited body.</p>' }],
    };
    const router = renderAt('/blog?article=gst-work-orders-billing');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Edited GST guide' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/blog/gst-work-orders-billing');
    expect(screen.getByText('Edited body.')).toBeInTheDocument();
  });

  it('says when an article does not exist', async () => {
    renderAt('/blog/no-such-article');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Article not found' }, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

  it('shows the starting privacy policy text until an admin saves it', async () => {
    renderAt('/privacy-policy');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Privacy policy' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Scope, Applicability & User Consent' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Withdraw Consent')).toBeInTheDocument(); // a chip
    expect(screen.getByText('A. Identity & Contact Information')).toBeInTheDocument(); // a card
  });

  it('shows the saved legal text in the approved layout, cleaned of unsafe markup', async () => {
    savedContent['privacy-policy'] = {
      ...PRIVACY_POLICY_DEFAULT,
      title: 'Our privacy promise',
      sections: [
        {
          anchor: 'basics',
          toc: 'The basics',
          heading: 'What we keep',
          html: '<p>Only what we need. <a href="/contact">Ask us</a></p><script>alert(1)</script>',
          cards: [],
          chips: [],
        },
      ],
    };
    renderAt('/privacy-policy');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Our privacy promise' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'What we keep' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /1\. The basics/ })).toHaveAttribute('href', '#basics');
    expect(screen.getByRole('link', { name: 'Ask us' })).toHaveAttribute('href', '/contact');
    expect(document.querySelector('main script')).toBeNull();
    expect(screen.queryByText('Scope, Applicability & User Consent')).not.toBeInTheDocument();
  });

  it('shows the saved announcement bar, logo line and footer text', async () => {
    server.use(
      mswHttp.get(`${base}/public/site`, () =>
        ok({
          ...site,
          headerFooter: {
            ...HEADER_FOOTER_DEFAULT,
            announcement: {
              enabled: true,
              badge: 'NEW',
              text: 'Now in **Goa**',
              links: [{ label: 'Hire crews', href: '/request-a-quote' }],
            },
            tagline: 'Crews on call',
            footer: { blurb: 'Edited blurb.', badges: ['24×7'], copyright: '© {year} Edited Co.' },
          },
        }),
      ),
    );
    renderAt('/privacy-policy');
    expect(await screen.findByText('Goa', {}, { timeout: 5000 })).toHaveProperty('tagName', 'STRONG');
    expect(screen.getByText('NEW')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hire crews' })).toHaveAttribute('href', '/request-a-quote');
    expect(screen.getAllByText('Crews on call')[0]).toBeInTheDocument();
    expect(await screen.findByText('Edited blurb.')).toBeInTheDocument();
    expect(screen.getByText(`© ${new Date().getFullYear()} Edited Co.`)).toBeInTheDocument();
    expect(screen.queryByText('Workforce & Field Ops')).not.toBeInTheDocument();
  });
});

describe('portal sign-in pages (FR-WEB-02)', () => {
  it('opens the advertiser portal sign-in and links the other portals, without vendor or admin', async () => {
    renderAt('/login/advertiser');
    expect(await screen.findByRole('heading', { name: 'Sign in' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('Advertiser Account')).toBeInTheDocument();
    const portals = screen.getByRole('navigation', { name: 'Sign-in portals' });
    expect(within(portals).getByRole('link', { name: 'Advertiser' })).toHaveAttribute('aria-current', 'page');
    expect(within(portals).getByRole('link', { name: 'Builder/Contractor' })).toHaveAttribute(
      'href',
      '/login/builder-contractor',
    );
    expect(within(portals).queryByRole('link', { name: 'Vendor' })).toBeNull();
    expect(within(portals).queryByRole('link', { name: 'Admin' })).toBeNull();
    expect(screen.queryByRole('link', { name: /admin sign-in/i })).toBeNull();
    expect(screen.queryByText(/platform administrator/i)).toBeNull();

    expect(screen.queryByText("Don't have an account?")).toBeNull();
    expect(screen.queryByRole('button', { name: 'Register now →' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Register' }));
    expect(screen.getByRole('heading', { name: 'Create Advertiser account' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Your Full Name/)).toBeInTheDocument();
    expect(screen.queryByText('Already have an account?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign in →' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.queryByLabelText(/Your Full Name/)).toBeNull();
  });

  it('sends the old portal addresses to the renamed ones, keeping the query', async () => {
    const router = renderAt('/login/employee?mode=register');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login/technician'));
    expect(router.state.location.search).toBe('?mode=register');
    expect(
      await screen.findByRole('heading', { name: 'Create Technician account' }, { timeout: 5000 }),
    ).toBeInTheDocument();

    await router.navigate('/login/client');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login/builder-contractor'));
    const portals = await screen.findByRole('navigation', { name: 'Sign-in portals' });
    expect(within(portals).getByRole('link', { name: 'Builder/Contractor' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('treats the old vendor sign-in link as the general sign-in page', async () => {
    renderAt('/login/vendor');
    const portals = await screen.findByRole('navigation', { name: 'Sign-in portals' }, { timeout: 5000 });
    expect(within(portals).queryByRole('link', { name: 'Vendor' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Vendor sign-in' })).toBeNull();
  });
});

describe('admin website (FR-CMS-01..03)', () => {
  it('lists pages and saves a draft with If-Match; an editor without publish rights cannot publish', async () => {
    me = admin(['cms.manage']);
    tokenStore.set('at');
    renderAt('/admin/website');
    expect((await screen.findAllByText('/about', {}, { timeout: 5000 }))[0]).toBeInTheDocument();
    expect(screen.getByText('Unpublished changes')).toBeInTheDocument();
    await userEvent.click(screen.getAllByText('About us')[0]!);

    const title = await screen.findByLabelText('Title');
    expect(screen.getByLabelText('Address')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
    await userEvent.clear(title);
    await userEvent.type(title, 'About BijliWala360');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(seen.map((s) => s.path)).toContain('/save'));
    const save = seen.find((s) => s.path === '/save');
    expect(save?.headers['if-match']).toBe('4');
    expect(save?.body).toMatchObject({ title: 'About BijliWala360' });
    expect(save?.body).not.toHaveProperty('slug');
    expect(await screen.findByText(/Draft saved/)).toBeInTheDocument();
  });

  it('publishes the saved draft for a user with publish rights', async () => {
    me = admin(['cms.manage', 'cms.publish']);
    tokenStore.set('at');
    renderAt(`/admin/website/pages/${summary.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }, { timeout: 5000 }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(seen.map((s) => s.path)).toContain('/publish'));
    expect(await screen.findByText('Published. The page is live.')).toBeInTheDocument();
  });

  it('says when a CMS page is hidden by a designed page and links to its site content', async () => {
    me = admin(['cms.manage', 'cms.publish']);
    tokenStore.set('at');
    renderAt('/admin/website');
    expect(
      (await screen.findAllByText('Not shown: designed page', {}, { timeout: 5000 })).length,
    ).toBeGreaterThan(0);
    renderAt(`/admin/website/pages/${summary.id}`);
    expect(
      await screen.findByText(
        /see the designed About page, so changes published here do not appear/,
        {},
        {
          timeout: 5000,
        },
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit the About page in Site content' })).toHaveAttribute(
      'href',
      '/admin/website/content/about',
    );
  });

  it('validates a menu link in the browser before saving', async () => {
    me = admin(['cms.manage']);
    tokenStore.set('at');
    renderAt('/admin/website/menus');
    const link = await screen.findByLabelText('Link 2', {}, { timeout: 5000 });
    await userEvent.clear(link);
    await userEvent.type(link, 'javascript:alert(1)');
    await userEvent.click(screen.getByRole('button', { name: 'Save menu' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(seen.filter((s) => s.path === '/menu')).toHaveLength(0);
    await userEvent.clear(link);
    await userEvent.type(link, '/contact-us');
    await userEvent.click(screen.getByRole('button', { name: 'Save menu' }));
    await waitFor(() => expect(seen.map((s) => s.path)).toContain('/menu'));
    expect(seen.find((s) => s.path === '/menu')?.headers['if-match']).toBe('3');
  });

  it('manages the footer social and app links', async () => {
    me = admin(['cms.manage', 'cms.publish']);
    tokenStore.set('at');
    renderAt('/admin/website/footer-links');
    const first = await screen.findByLabelText('Profile address 1', {}, { timeout: 5000 });
    expect(first).toHaveValue('https://facebook.com/old');
    await userEvent.click(screen.getByRole('button', { name: 'Add social link' }));
    expect(screen.getByLabelText('Platform 2')).toHaveValue('Twitter');
    await userEvent.selectOptions(screen.getByLabelText('Platform 2'), 'Instagram');
    await userEvent.type(screen.getByLabelText('Profile address 2'), 'instagram.com/x');
    await userEvent.click(screen.getByRole('button', { name: 'Save social links' }));
    expect(await screen.findByText(/full https:\/\/ address/)).toBeInTheDocument();
    expect(seen.filter((s) => s.path === '/site-links/social')).toHaveLength(0);

    await userEvent.clear(screen.getByLabelText('Profile address 2'));
    await userEvent.type(screen.getByLabelText('Profile address 2'), 'https://instagram.com/x');
    await userEvent.click(screen.getByRole('button', { name: 'Save social links' }));
    await waitFor(() => expect(seen.map((s) => s.path)).toContain('/site-links/social'));
    const social = seen.find((s) => s.path === '/site-links/social');
    expect(social?.headers['if-match']).toBe('2');
    expect(social?.body).toEqual({
      value: [
        { label: 'Facebook', href: 'https://facebook.com/old' },
        { label: 'Instagram', href: 'https://instagram.com/x' },
      ],
    });

    await userEvent.type(
      screen.getByLabelText('Google Play (Android) page'),
      'https://play.google.com/store/apps/details?id=x',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save app links' }));
    await waitFor(() => expect(seen.map((s) => s.path)).toContain('/site-links/apps'));
    expect(seen.find((s) => s.path === '/site-links/apps')?.body).toEqual({
      value: { appStore: '', playStore: 'https://play.google.com/store/apps/details?id=x' },
    });
  });

  it('lists site content and saves edited header text with If-Match', async () => {
    me = admin(['cms.manage', 'cms.publish']);
    tokenStore.set('at');
    renderAt('/admin/website/content');
    expect(await screen.findByText('Starting text', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(/^Edited/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Edit Header & footer' }));

    const tagline = await screen.findByLabelText('Line under the logo', {}, { timeout: 5000 });
    expect(tagline).toHaveValue('Workforce & Field Ops');
    await userEvent.clear(tagline);
    await userEvent.type(tagline, 'Crews on call');
    await userEvent.click(screen.getByRole('button', { name: 'Remove badge 3' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(seen.map((s) => s.path)).toContain('/content/header-footer'));
    const save = seen.find((s) => s.path === '/content/header-footer');
    expect(save?.headers['if-match']).toBe('0');
    expect(save?.body).toMatchObject({
      tagline: 'Crews on call',
      footer: { badges: ['36 States & UTs', '130+ Cities'] },
    });
    expect(await screen.findByText(/Saved\. The site shows the changes/)).toBeInTheDocument();
  });

  it('edits a designed page from a form built from its starting text', async () => {
    me = admin(['cms.manage', 'cms.publish']);
    tokenStore.set('at');
    renderAt('/admin/website/content/about');
    const titles = await screen.findAllByLabelText('Title', {}, { timeout: 5000 });
    // Search engines, then the hero.
    expect(titles[1]).toHaveValue('About **BijliWala360**');
    await userEvent.clear(titles[1]!);
    await userEvent.type(titles[1]!, 'About our crews');
    await userEvent.click(screen.getByRole('button', { name: 'Add pillar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove trade 5' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(seen.map((s) => s.path)).toContain('/content/about'));
    const save = seen.find((s) => s.path === '/content/about');
    expect(save?.headers['if-match']).toBe('0');
    const body = save?.body as {
      hero: { title: string };
      coverage: { trades: string[] };
      howWeWork: { pillars: Array<{ title: string; icon: string }> };
    };
    expect(body.hero.title).toBe('About our crews');
    expect(body.coverage.trades).toHaveLength(4);
    expect(body.howWeWork.pillars).toHaveLength(5);
    // A new entry starts blank, on the first icon choice.
    expect(body.howWeWork.pillars[4]).toEqual({ title: '', text: '', icon: 'shield' });
  });

  it('duplicates a page into a hidden copy, then edits and publishes it', async () => {
    me = admin(['cms.manage', 'cms.publish']);
    tokenStore.set('at');
    let page: Record<string, unknown> | null = null;
    server.use(
      mswHttp.get(`${base}/admin/cms/site-content`, () =>
        ok([
          { key: 'header-footer', label: 'Header & footer', customised: false, version: 0 },
          { key: 'about', label: 'About', path: '/about', customised: false, version: 0 },
        ]),
      ),
      mswHttp.get(`${base}/admin/cms/site-pages`, () => ok(page ? [page] : [])),
      mswHttp.get(`${base}/admin/cms/site-pages/:id`, () => ok(page)),
      mswHttp.post(`${base}/admin/cms/site-pages`, async ({ request }) => {
        await record(request, '/site-pages');
        const body = seen.at(-1)!.body as { slug: string };
        page = {
          ...body,
          id: 'p1',
          path: `/${body.slug}`,
          published: false,
          version: 1,
          updatedAt: '2026-12-25T10:00:00.000Z',
        };
        return ok(page);
      }),
      mswHttp.put(`${base}/admin/cms/site-pages/:id`, async ({ request }) => {
        await record(request, '/site-pages/p1');
        page = { ...page, ...(seen.at(-1)!.body as object), version: 2 };
        return ok(page);
      }),
    );
    renderAt('/admin/website/content');
    await userEvent.click(await screen.findByRole('button', { name: 'Duplicate About' }, { timeout: 5000 }));
    // The header and footer are not a page.
    expect(screen.queryByLabelText('Duplicate Header & footer')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Page name'), 'About Pune');
    expect(screen.getByLabelText('Page address')).toHaveValue('about-pune');
    await userEvent.click(screen.getByRole('button', { name: 'Create page' }));

    const show = await screen.findByLabelText('Show this page on the website', {}, { timeout: 5000 });
    expect(show).not.toBeChecked();
    expect(screen.getByText('Preview').closest('a')).toHaveAttribute('href', '/preview/p1');
    // A full copy of the original's words, with its own search title.
    expect(seen.find((s) => s.path === '/site-pages')?.body).toMatchObject({
      template: 'about',
      name: 'About Pune',
      slug: 'about-pune',
      data: { seo: { title: 'About Pune' }, hero: { title: 'About **BijliWala360**' } },
    });

    await userEvent.click(show);
    await userEvent.click(screen.getByText('Save changes'));
    expect(await screen.findByText(/Saved\. The site shows the changes/)).toBeInTheDocument();
    const save = seen.find((s) => s.path === '/site-pages/p1');
    expect(save?.headers['if-match']).toBe('1');
    expect(save?.body).toMatchObject({ published: true, slug: 'about-pune' });
    expect(screen.getByText('View page').closest('a')).toHaveAttribute('href', '/about-pune');
  });

  it('shows a duplicated page to visitors with the design of the original', async () => {
    server.use(
      mswHttp.get(`${base}/public/site-page`, ({ request }) =>
        ok({
          page:
            new URL(request.url).searchParams.get('path') === '/about-pune'
              ? {
                  template: 'about',
                  slug: 'about-pune',
                  data: { seo: { title: 'About Pune' }, hero: { title: 'Crews in Pune' } },
                }
              : null,
        }),
      ),
    );
    renderAt('/about-pune');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Crews in Pune' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How we work' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toContain('About Pune'));
  });

  it('keeps the preview of hidden pages from visitors', async () => {
    renderAt('/preview/p1');
    expect(await screen.findByText(/page not found/i, {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('refuses an unsafe link on a designed page before saving', async () => {
    me = admin(['cms.manage', 'cms.publish']);
    tokenStore.set('at');
    renderAt('/admin/website/content/about');
    const links = await screen.findAllByLabelText('Link', {}, { timeout: 5000 });
    await userEvent.clear(links[0]!);
    await userEvent.type(links[0]!, 'javascript:alert(1)');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/hero › primaryCta › href: Use a site path/)).toBeInTheDocument();
    expect(seen.filter((s) => s.path.startsWith('/content/'))).toHaveLength(0);
  });

  it('checks legal content in the browser before saving', async () => {
    me = admin(['cms.manage', 'cms.publish']);
    tokenStore.set('at');
    renderAt('/admin/website/content/terms-and-conditions');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Using the platform & eligibility' }, { timeout: 5000 }),
    );
    const heading = screen.getAllByLabelText('Heading')[1]!;
    await userEvent.clear(heading);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/sections › 1 › heading: Required/)).toBeInTheDocument();
    expect(seen.filter((s) => s.path.startsWith('/content/'))).toHaveLength(0);
  });

  it('lets editors without publish rights view site content but not save it', async () => {
    me = admin(['cms.manage']);
    tokenStore.set('at');
    renderAt('/admin/website/content/refund-policy');
    expect(await screen.findByText(/saving needs the/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('hides Website and Locations from staff without the permissions', async () => {
    me = admin(['user.read']);
    tokenStore.set('at');
    renderAt('/admin/users');
    const nav = await screen.findAllByRole('navigation', { name: 'Main' }, { timeout: 5000 });
    expect(within(nav[0]!).queryByRole('link', { name: 'Website' })).not.toBeInTheDocument();
    expect(within(nav[0]!).queryByRole('link', { name: 'Locations' })).not.toBeInTheDocument();
  });
});

describe('admin locations (FR-GEO-01..03)', () => {
  it('adds a city to a district and checks an import file without saving', async () => {
    me = admin(['geo.manage']);
    tokenStore.set('at');
    renderAt('/admin/geography');
    await userEvent.selectOptions(
      await screen.findByLabelText('State', {}, { timeout: 5000 }),
      states[0]!.id,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Pune' }));
    await userEvent.type(await screen.findByLabelText('New city name'), 'Hinjewadi');
    await userEvent.click(screen.getAllByRole('button', { name: /Add/ }).at(-1)!);
    await waitFor(() => expect(seen.map((s) => s.path)).toContain('/city'));
    expect(seen.find((s) => s.path === '/city')?.body).toMatchObject({
      stateId: states[0]!.id,
      districtId: districts[0]!.id,
      name: 'Hinjewadi',
    });

    await userEvent.type(screen.getByLabelText('Or paste the rows'), 'state_gst_code,district,city');
    await userEvent.click(screen.getByRole('button', { name: 'Check file' }));
    expect(await screen.findByText(/Check complete/)).toBeInTheDocument();
    expect(screen.getByText(/Row 3: Unknown state code 99/)).toBeInTheDocument();
    expect(seen.find((s) => s.path === '/import')?.body).toMatchObject({ dryRun: true });
  });
});
