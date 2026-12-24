import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { AdPaymentCheckView, AdPaymentView, Permission, SessionUser } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { ToastProvider } from '@/components/ui/toast';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown, meta?: unknown) =>
  HttpResponse.json({ success: true, data, ...(meta ? { meta } : {}) });

const FINANCE: Permission[] = ['payment.read', 'payment.verify', 'refund.request'];
const READ_ONLY: Permission[] = ['payment.read'];

const stuck: AdPaymentView = {
  id: 'p'.repeat(24),
  paymentNo: 'ADP-000002',
  advertiserId: 'a'.repeat(24),
  advertiserName: 'Dairy Milk',
  campaignId: 'c'.repeat(24),
  campaignNo: 'ACM-000002',
  campaignName: 'Chocolate Promotion',
  amountPaise: 1180,
  status: 'PENDING_CONFIRMATION',
  refundedPaise: 0,
  needsRefund: false,
  createdAt: '2026-12-23T11:46:29.169Z',
};
const paid: AdPaymentView = {
  ...stuck,
  id: 'q'.repeat(24),
  paymentNo: 'ADP-000003',
  status: 'SUCCESS',
  invoiceId: 'i'.repeat(24),
  invoiceNo: 'ADI/2026-27/000001',
};

let me: SessionUser;
let checks: string[] = [];
let outcome: AdPaymentCheckView['outcome'] = 'SETTLED';

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/admin/ad-payments`, () => ok([stuck, paid], { page: 1, pageSize: 20, total: 2 })),
  mswHttp.post(`${base}/admin/ad-payments/:id/check-gateway`, ({ params }) => {
    checks.push(String(params.id));
    const result: AdPaymentCheckView = {
      outcome,
      gatewayStatuses: outcome === 'NOT_CAPTURED' ? ['failed'] : ['captured'],
      payment: outcome === 'SETTLED' ? { ...stuck, status: 'SUCCESS' } : stuck,
    };
    return ok(result);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  checks = [];
  outcome = 'SETTLED';
});
afterAll(() => server.close());

function renderAt(path: string, permissions: Permission[]) {
  me = {
    id: 'u1',
    name: 'Finance',
    userType: 'ADMIN',
    roleCodes: [],
    permissions,
    scopes: [{ type: 'PLATFORM' }],
    mfaEnabled: true,
  };
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const rowOf = async (paymentNo: string) =>
  (await screen.findByText(paymentNo, {}, { timeout: 5000 })).closest('tr') as HTMLElement;

describe('advertising payments: Check with Razorpay', () => {
  it('settles a stuck payment and says so; settled payments have no check button', async () => {
    renderAt('/admin/advertising/payments', FINANCE);
    const row = await rowOf('ADP-000002');
    expect(
      within(await rowOf('ADP-000003')).queryByRole('button', { name: /Check with Razorpay/ }),
    ).toBeNull();
    await userEvent.click(within(row).getByRole('button', { name: /Check with Razorpay/ }));
    await waitFor(() => expect(checks).toEqual([stuck.id]));
    expect(await screen.findByText('ADP-000002 is paid')).toBeInTheDocument();
  });

  it('reports what Razorpay holds when nothing was captured', async () => {
    outcome = 'NOT_CAPTURED';
    renderAt('/admin/advertising/payments', FINANCE);
    await userEvent.click(
      within(await rowOf('ADP-000002')).getByRole('button', { name: /Check with Razorpay/ }),
    );
    expect(await screen.findByText('ADP-000002 is not paid at Razorpay yet')).toBeInTheDocument();
    expect(screen.getByText('Razorpay reports: Failed.')).toBeInTheDocument();
  });

  it('hides the check from staff without payment.verify', async () => {
    renderAt('/admin/advertising/payments', READ_ONLY);
    const row = await rowOf('ADP-000002');
    expect(within(row).queryByRole('button', { name: /Check with Razorpay/ })).toBeNull();
  });
});
