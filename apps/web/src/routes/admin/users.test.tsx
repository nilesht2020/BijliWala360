import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AdminInviteView, Permission, UserDetailView } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown, status = 200) => HttpResponse.json({ success: true, data }, { status });
const LINK = 'https://example.test/reset-password?token=abc';

let permissions: Permission[] = [];
let createBody: unknown;

const pending: UserDetailView = {
  id: 'u9',
  name: 'Asha Rao',
  email: 'asha@example.test',
  userType: 'ADMIN',
  status: 'ACTIVE',
  mfaEnabled: false,
  createdAt: '2026-12-25T00:00:00.000Z',
  roleCodes: ['OPS_ADMIN'],
  assignments: [],
  invite: { status: 'PENDING', expiresAt: '2026-12-28T00:00:00.000Z' },
};
const invited = (link?: string): AdminInviteView => ({
  ...pending,
  inviteDelivery: { emailed: !link, expiresAt: '2026-12-28T00:00:00.000Z', ...(link ? { link } : {}) },
});
const role = (code: string, name: string) => ({
  id: code,
  code,
  name,
  scopeType: 'PLATFORM',
  permissions: [],
  isSystem: true,
  version: 0,
});

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () =>
    ok({
      id: 'a1',
      name: 'Admin',
      userType: 'ADMIN',
      roleCodes: [],
      permissions,
      scopes: [{ type: 'PLATFORM' }],
      mfaEnabled: true,
    }),
  ),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/public/geo/states`, () => ok([])),
  mswHttp.get(`${base}/admin/departments`, () =>
    ok([
      {
        id: 'd'.repeat(24),
        code: 'OPERATIONS',
        name: 'Operations',
        roleCodes: ['OPS_ADMIN'],
        isActive: true,
        isSystem: true,
        memberCount: 0,
        version: 0,
      },
    ]),
  ),
  mswHttp.get(`${base}/admin/roles`, () =>
    ok([role('OPS_ADMIN', 'Operations Admin'), role('FINANCE_ADMIN', 'Finance Admin')]),
  ),
  mswHttp.get(`${base}/admin/users`, () =>
    HttpResponse.json({ success: true, data: [], meta: { page: 1, pageSize: 20, total: 0 } }),
  ),
  mswHttp.get(`${base}/admin/users/u9`, () => ok(pending)),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
beforeEach(() => {
  permissions = ['user.read', 'user.manage', 'role.manage'];
  createBody = undefined;
});
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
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

async function fillForm() {
  fireEvent.click(await screen.findByRole('button', { name: 'Add administrator' }, { timeout: 5000 }));
  fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Asha Rao' } });
  fireEvent.change(screen.getByLabelText(/Work email/), { target: { value: 'asha@example.test' } });
  await screen.findByRole('checkbox', { name: 'Operations Admin' });
  await screen.findByRole('option', { name: 'Operations' });
}

describe('add administrator', () => {
  it('ticks the department roles, creates the account and shows the link when email is off', async () => {
    server.use(
      mswHttp.post(`${base}/admin/users`, async ({ request }) => {
        createBody = await request.json();
        return ok(invited(LINK), 201);
      }),
    );
    const router = renderAt('/admin/users');
    await fillForm();
    fireEvent.change(screen.getByLabelText(/Department \(optional\)/), {
      target: { value: 'd'.repeat(24) },
    });
    expect(screen.getByRole('checkbox', { name: 'Operations Admin' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Create and send invite' }));

    expect(await screen.findByLabelText('Invite link')).toHaveValue(LINK);
    expect(createBody).toEqual({
      name: 'Asha Rao',
      email: 'asha@example.test',
      roleCodes: ['OPS_ADMIN'],
      departmentIds: ['d'.repeat(24)],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/users/u9'));
  });

  it('shows an existing email on the email field', async () => {
    server.use(
      mswHttp.post(`${base}/admin/users`, () =>
        HttpResponse.json(
          {
            success: false,
            error: {
              code: 'DUPLICATE_ACCOUNT',
              message: 'An account with this email already exists.',
              details: [{ field: 'email' }],
            },
          },
          { status: 409 },
        ),
      ),
    );
    renderAt('/admin/users');
    await fillForm();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Finance Admin' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create and send invite' }));
    expect(await screen.findByText('An account with this email already exists.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Work email/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('sends a new invite to a pending administrator', async () => {
    server.use(mswHttp.post(`${base}/admin/users/u9/invite`, () => ok(invited())));
    renderAt('/admin/users/u9');
    expect(await screen.findByText('Invite pending', {}, { timeout: 5000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send new invite' }));
    expect(await screen.findByText('Invite sent')).toBeInTheDocument();
    expect(screen.queryByLabelText('Invite link')).not.toBeInTheDocument();
  });

  it('is hidden without role.manage', async () => {
    permissions = ['user.read', 'user.manage'];
    renderAt('/admin/users');
    expect(await screen.findByLabelText('Search users', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add administrator' })).not.toBeInTheDocument();
  });
});
