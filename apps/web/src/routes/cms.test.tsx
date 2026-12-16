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
} from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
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
  mswHttp.put(`${base}/admin/cms/menus/:key`, async ({ request }) => {
    await record(request, '/menu');
    return ok({ key: 'HEADER', items: site.header, version: 4 });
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
  seen.length = 0;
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
