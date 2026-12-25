import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_SITE_SCRIPTS } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown) => HttpResponse.json({ success: true, data });
let roleCodes: string[];
let put: { body: unknown; ifMatch: string | null } | null;

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () =>
    ok({
      id: 'a1',
      name: 'Admin',
      userType: 'ADMIN',
      roleCodes,
      permissions: ['cms.manage', 'cms.publish'],
      scopes: [{ type: 'PLATFORM' }],
      mfaEnabled: true,
    }),
  ),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/admin/cms/site-scripts`, () => ok({ scripts: EMPTY_SITE_SCRIPTS, version: 0 })),
  mswHttp.put(`${base}/admin/cms/site-scripts`, async ({ request }) => {
    const body = await request.json();
    put = { body, ifMatch: request.headers.get('if-match') };
    return ok({ scripts: body, version: 1, updatedAt: '2026-12-25T08:00:00.000Z' });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
beforeEach(() => {
  roleCodes = ['SUPER_ADMIN'];
  put = null;
});
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
});
afterAll(() => server.close());

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/admin/website/scripts'] })} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('website scripts', () => {
  it('explains a mistake on its box, then saves after confirmation', async () => {
    renderPage();
    const header = await screen.findByLabelText('Header code', {}, { timeout: 5000 });
    fireEvent.change(header, { target: { value: 'G-ABC123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save scripts' }));
    expect(screen.getByText(/not only an ID/)).toBeInTheDocument();
    expect(put).toBeNull();

    const code = '<script async src="https://example.test/a.js"></script>';
    fireEvent.change(header, { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: 'Save scripts' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save and go live' }));
    expect(await screen.findByText(/Scripts saved/)).toBeInTheDocument();
    expect(put?.ifMatch).toBe('0');
    expect(put?.body).toEqual({ ...EMPTY_SITE_SCRIPTS, header: { enabled: true, code } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save scripts' })).toBeDisabled());
  });

  it('is closed to every other role', async () => {
    roleCodes = ['CMS_EDITOR'];
    renderPage();
    expect(
      await screen.findByText('Only a Super Admin can manage website scripts', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Scripts' })).not.toBeInTheDocument();
  });
});
