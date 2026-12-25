import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CategoryView, PublicCategoryDetail, SessionUser } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { servicePageOf } from '@/content/service-page';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown) => HttpResponse.json({ success: true, data });

const solar: CategoryView = {
  id: 'c1',
  name: 'Solar Installation',
  slug: 'solar-installation',
  parentId: null,
  level: 1,
  description: 'Rooftop solar crews',
  displayOrder: 0,
  isActive: true,
  page: {
    hero: {
      tag: 'Solar · Rooftop',
      headline: 'Rooftop **solar** crews <b>now</b>',
      buttonLabel: 'Book a crew',
    },
    overview: { deliverables: ['Site survey', 'Panel mounting'], scope: 'Rooftop', billing: 'Per kW' },
    faq: { faqs: [{ q: 'Do you handle net metering?', a: 'Yes, with the local utility.' }] },
  },
};

let me: SessionUser | null = null;
let patched: { id: string; body: unknown } | null = null;

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () =>
    me
      ? ok({ accessToken: 'at', expiresIn: 900 })
      : HttpResponse.json(
          { success: false, error: { code: 'UNAUTHENTICATED', message: 'x' } },
          { status: 401 },
        ),
  ),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/admin/dashboard/work-queue`, () =>
    ok({ items: [], generatedAt: new Date().toISOString() }),
  ),
  mswHttp.get(`${base}/public/ads/:placement`, () => ok(null)),
  mswHttp.get(`${base}/public/categories/:slug`, ({ params }) => {
    // The old address of a renamed service answers with the current record.
    if (params.slug !== 'solar-installation' && params.slug !== 'solar-old')
      return HttpResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'x' } },
        { status: 404 },
      );
    const detail: PublicCategoryDetail = {
      category: solar,
      children: [],
      skills: [
        {
          id: 's1',
          code: 'SOLAR_TECH',
          name: 'Solar technician',
          categoryIds: ['c1'],
          requiredDocTypeCodes: [],
          isActive: true,
        },
      ],
      breadcrumbs: [{ id: 'c1', name: solar.name, slug: solar.slug }],
    };
    return ok(detail);
  }),
  mswHttp.get(`${base}/admin/categories`, () => ok([solar])),
  mswHttp.get(`${base}/admin/skills`, () => ok([])),
  mswHttp.patch(`${base}/admin/categories/:id`, async ({ params, request }) => {
    patched = { id: String(params.id), body: await request.json() };
    return ok(solar);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  me = null;
  patched = null;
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

describe('service category pages edited in the Catalogue', () => {
  it('shows the saved page text, with highlighted words and text never read as HTML', async () => {
    renderAt('/services/solar-installation');
    const h1 = await screen.findByRole('heading', { level: 1 }, { timeout: 5000 });
    expect(h1).toHaveTextContent('Rooftop solar crews <b>now</b>');
    expect(screen.getByText('solar')).toHaveClass('text-amber-600');
    expect(screen.getByText('Solar · Rooftop')).toBeInTheDocument();
    expect(screen.getByText('Panel mounting')).toBeInTheDocument();
    expect(screen.getByText('Per kW')).toBeInTheDocument();
    expect(screen.getByText('Solar technician')).toBeInTheDocument();
    expect(screen.getByText('Do you handle net metering?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Book a crew/ })).toHaveAttribute(
      'href',
      '/hire-manpower?trade=solar-installation',
    );
    // Empty fields fall back to the category: the introduction is its description.
    expect(screen.getByText('Rooftop solar crews')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toContain('Rooftop solar crews <b>now</b>'));
  });

  it('redirects the old address of a renamed service, keeping the query string', async () => {
    const router = renderAt('/services/solar-old?utm=x');
    await waitFor(() => expect(router.state.location.pathname).toBe('/services/solar-installation'), {
      timeout: 5000,
    });
    expect(router.state.location.search).toBe('?utm=x');
  });

  it('lets an admin edit a service and its page from the Catalogue', async () => {
    me = {
      id: 'a1',
      name: 'Admin',
      userType: 'ADMIN',
      roleCodes: ['SUPER_ADMIN'],
      permissions: ['category.manage', 'skill.manage'],
      scopes: [{ type: 'PLATFORM' }],
      mfaEnabled: true,
    };
    tokenStore.set('at');
    renderAt('/admin/catalogue');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit Solar Installation and its page' }, { timeout: 5000 }),
    );
    // Renaming suggests a matching address and says the old one will redirect.
    const name = screen.getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Solar Power');
    expect(screen.getByLabelText('Page address')).toHaveValue('solar-power');
    expect(screen.getByText(/\/services\/solar-installation will redirect there/)).toBeInTheDocument();
    const headline = screen.getByLabelText('Headline');
    expect(headline).toHaveValue('Rooftop **solar** crews <b>now</b>');
    await userEvent.clear(headline);
    await userEvent.type(headline, 'Solar **power** teams');
    await userEvent.type(screen.getByLabelText('Search title'), 'Solar power installers');
    await userEvent.type(screen.getByLabelText('Image description (alt text)'), 'Rooftop panels');
    await userEvent.click(screen.getByRole('button', { name: /(Change|Choose) image/ }));
    await userEvent.click(await screen.findByAltText('Use electrical'));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(patched).not.toBeNull());
    expect(patched?.id).toBe('c1');
    const body = patched?.body as {
      name: string;
      slug: string;
      seo: { title: string };
      page: { hero: { headline: string; tag: string }; overview: { deliverables: string[] } };
    };
    expect(body).toMatchObject({
      name: 'Solar Power',
      slug: 'solar-power',
      imageUrl: '/images/services/electrical.webp',
      imageAlt: 'Rooftop panels',
      seo: { title: 'Solar power installers' },
    });
    expect(body.page.hero).toMatchObject({ headline: 'Solar **power** teams', tag: 'Solar · Rooftop' });
    expect(body.page.overview.deliverables).toEqual(['Site survey', 'Panel mounting']);
  });
});

describe('servicePageOf', () => {
  it('fills missing fields with blanks and drops empty list entries', () => {
    const text = servicePageOf({ hero: { headline: 'X' }, overview: { deliverables: ['A', '  ', 3] } });
    expect(text.hero).toEqual({ tag: '', headline: 'X', intro: '', buttonLabel: '' });
    expect(text.overview.deliverables).toEqual(['A']);
    expect(text.details.sections).toEqual([]);
    expect(text.faq.faqs).toEqual([]);
    expect(servicePageOf(undefined).hero.headline).toBe('');
  });
});
