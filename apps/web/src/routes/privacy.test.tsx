import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { MyPrivacyView, Permission, PrivacyRequestView, SessionUser } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';
import { providerPortalHandlers } from '@/test/provider-mocks';

const base = '/api/v1';
const ok = (data: unknown, status = 200) => HttpResponse.json({ success: true, data }, { status });

let me: SessionUser;
const technician = (): SessionUser => ({
  id: 'u1',
  name: 'Ravi',
  userType: 'PROFESSIONAL',
  roleCodes: [],
  permissions: ['profile.self'],
  scopes: [],
  mfaEnabled: false,
});
const admin = (permissions: Permission[]): SessionUser => ({
  id: 'a1',
  name: 'Admin',
  userType: 'ADMIN',
  roleCodes: ['SUPER_ADMIN'],
  permissions,
  scopes: [{ type: 'PLATFORM' }],
  mfaEnabled: true,
});

const pending: PrivacyRequestView = {
  id: 'r1',
  requestNo: 'PRV-000001',
  type: 'ERASURE',
  status: 'PENDING',
  channel: 'SELF',
  userId: 'u1',
  userName: 'Ravi Kumar',
  userType: 'PROFESSIONAL',
  requestedAt: '2026-12-01T05:00:00.000Z',
  dueBy: '2026-12-31T05:00:00.000Z',
  blockers: [{ code: 'ACTIVE_ASSIGNMENTS', message: '1 live assignment' }],
};

let overview: MyPrivacyView;
let erasureBody: unknown;
let decisionBody: { url: string; body: unknown } | undefined;

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/me/privacy`, () => ok(overview)),
  mswHttp.post(`${base}/me/privacy/erasure-requests`, async ({ request }) => {
    erasureBody = await request.json();
    overview = { ...overview, hasOpenRequest: true, requests: [{ ...pending, blockers: undefined }] };
    return ok({ ...pending, blockers: undefined }, 201);
  }),
  mswHttp.get(`${base}/admin/privacy-requests`, () =>
    HttpResponse.json({
      success: true,
      data: [pending, { ...pending, id: 'r2', requestNo: 'PRV-000002', userName: 'Asha', blockers: [] }],
      meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
    }),
  ),
  mswHttp.post(`${base}/admin/privacy-requests/:id/:decision`, async ({ request }) => {
    decisionBody = { url: new URL(request.url).pathname, body: await request.json() };
    return ok({ ...pending, status: 'REJECTED' });
  }),
  ...providerPortalHandlers,
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  erasureBody = undefined;
  decisionBody = undefined;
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
}

describe('Privacy and my data (DPDP)', () => {
  it('shows consents and sends an erasure request only after the person confirms', async () => {
    me = technician();
    overview = {
      consents: [
        { source: 'SIGN_UP', code: 'TERMS', version: '2026-11', acceptedAt: '2026-11-20T05:00:00.000Z' },
      ],
      requests: [],
      hasOpenRequest: false,
      grievanceEmail: 'grievance@example.in',
    };
    renderAt('/provider/privacy');
    expect(
      await screen.findByRole('heading', { name: 'Privacy and my data' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Terms')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'grievance@example.in' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ask to delete my account' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send request' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(erasureBody).toBeUndefined();

    fireEvent.click(within(dialog).getByRole('checkbox'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(erasureBody).toEqual({ confirm: true }));
    expect(await screen.findByText(/PRV-000001 is with our team/)).toBeInTheDocument();
  });

  it('lets the grievance officer reject a request with a reason and blocks erasure with blockers', async () => {
    me = admin(['privacy.manage']);
    renderAt('/admin/privacy-requests');
    const table = await screen.findByRole('table', {}, { timeout: 5000 });
    const rows = await within(table).findAllByRole('row');
    const blocked = rows.find((r) => within(r).queryByText('Ravi Kumar'))!;
    expect(within(blocked).getByRole('button', { name: 'Erase' })).toBeDisabled();
    expect(within(blocked).getByText('1 live assignment')).toBeInTheDocument();
    const free = rows.find((r) => within(r).queryByText('Asha'))!;
    expect(within(free).getByRole('button', { name: 'Erase' })).toBeEnabled();

    fireEvent.click(within(blocked).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Open dispute' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject request' }));
    await waitFor(() =>
      expect(decisionBody).toEqual({
        url: '/api/v1/admin/privacy-requests/r1/reject',
        body: { note: 'Open dispute' },
      }),
    );
  });

  it('hides the privacy queue from staff without privacy.manage', async () => {
    me = admin(['user.read']);
    renderAt('/admin');
    expect(await screen.findByRole('link', { name: 'Users' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Privacy requests' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy and my data' })).toBeInTheDocument();
  });
});
