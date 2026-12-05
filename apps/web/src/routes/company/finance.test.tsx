import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type {
  InvoiceView,
  PayrollLineView,
  PayrollRunView,
  Permission,
  SessionUser,
} from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown, meta?: unknown) =>
  HttpResponse.json({ success: true, data, ...(meta ? { meta } : {}) });
const fail = (status: number, code: string, message = code) =>
  HttpResponse.json({ success: false, error: { code, message } }, { status });

const companyId = 'c'.repeat(24);
const sessionUser = (userType: SessionUser['userType'], permissions: Permission[]): SessionUser => ({
  id: 'a'.repeat(24),
  name: 'Priya Shah',
  userType,
  roleCodes: [],
  permissions,
  scopes: userType === 'ADMIN' ? [{ type: 'PLATFORM' }] : [{ type: 'COMPANY', companyId }],
  mfaEnabled: userType === 'ADMIN',
});

let me: SessionUser = sessionUser('COMPANY', []);
const seen: Array<{ path: string; headers: Record<string, string>; body?: unknown }> = [];

const invoice: InvoiceView = {
  id: 'i'.repeat(24).replace(/i/g, 'e'),
  invoiceNo: 'SC/2026-27/000012',
  companyId,
  companyName: 'Acme Foods Pvt Ltd',
  jobId: 'f'.repeat(24),
  jobNo: 'JOB-000004',
  basis: 'ATTENDANCE',
  period: { from: '2026-11-01', to: '2026-11-30' },
  seller: { legalName: 'Bijli Wala', gstin: '27AAAAA0000A1Z5', stateCode: '27', address: 'Pune' },
  buyer: { legalName: 'Acme Foods Pvt Ltd', stateCode: '27', address: 'Pune' },
  placeOfSupply: '27',
  supplyType: 'INTRA',
  lines: [
    {
      description: 'Electrician, 5 days',
      sacCode: '998519',
      quantity: 5,
      unit: 'day',
      ratePaise: 120_000,
      amountPaise: 600_000,
      gstRateBp: 1800,
      cgstPaise: 54_000,
      sgstPaise: 54_000,
      igstPaise: 0,
    },
  ],
  subtotalPaise: 600_000,
  taxPaise: 108_000,
  roundOffPaise: 0,
  totalPaise: 708_000,
  creditedPaise: 0,
  paidPaise: 0,
  balancePaise: 708_000,
  issueDate: '2026-12-01',
  dueDate: '2026-12-16',
  status: 'ISSUED',
  creditNotes: [],
  payments: [],
  createdAt: '2026-12-01T00:00:00Z',
  version: 1,
};

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/companies/me`, () =>
    ok({ id: companyId, legalName: 'Acme Foods Pvt Ltd', status: 'ACTIVE' }),
  ),
  mswHttp.get(`${base}/invoices`, () => ok([invoice], { page: 1, pageSize: 20, total: 1 })),
  mswHttp.post(`${base}/payments/online`, async ({ request }) => {
    seen.push({
      path: '/payments/online',
      headers: Object.fromEntries(request.headers.entries()),
      body: await request.json(),
    });
    return ok({
      paymentId: 'p'.repeat(24).replace(/p/g, 'd'),
      mode: 'fake',
      razorpay: {
        keyId: 'k',
        orderId: 'order_1',
        amount: 708_000,
        currency: 'INR',
        name: 'x',
        description: 'y',
      },
    });
  }),
  mswHttp.post(`${base}/dev/payments/simulate`, () =>
    ok({ razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'sig' }),
  ),
  mswHttp.post(`${base}/payments/:id/verify`, ({ params }) => {
    seen.push({ path: `/payments/${String(params.id)}/verify`, headers: {} });
    return ok({ id: params.id, status: 'PENDING_CONFIRMATION' });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  seen.length = 0;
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

describe('company invoices (FR-INVC-05, FR-BPAY-01)', () => {
  it('pays the chosen invoices online with an idempotency key; the server sets the amount', async () => {
    me = sessionUser('COMPANY', ['invoice.read', 'payment.create', 'payment.record_offline', 'payment.read']);
    tokenStore.set('at');
    renderAt('/company/invoices');
    // The desktop table and the mobile card both render in jsdom.
    const [box] = await screen.findAllByLabelText('Select SC/2026-27/000012', {}, { timeout: 5000 });
    if (box) await userEvent.click(box);
    await userEvent.click(await screen.findByRole('button', { name: /Pay ₹7,080(\.00)? online/ }));
    await waitFor(() => expect(seen.map((s) => s.path)).toContain(`/payments/${'d'.repeat(24)}/verify`));
    const order = seen.find((s) => s.path === '/payments/online');
    expect(order?.body).toEqual({ invoiceIds: [invoice.id] });
    expect(order?.headers['idempotency-key']).toBeTruthy();
    expect(screen.getByRole('button', { name: /bank \/ cheque/ })).toBeInTheDocument();
  });

  it('hides payment actions from users without payment permissions', async () => {
    me = sessionUser('COMPANY', ['invoice.read']);
    tokenStore.set('at');
    renderAt('/company/invoices');
    const [box] = await screen.findAllByLabelText('Select SC/2026-27/000012', {}, { timeout: 5000 });
    if (box) await userEvent.click(box);
    expect(screen.queryByRole('button', { name: /online/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /bank \/ cheque/ })).not.toBeInTheDocument();
  });
});

const run: PayrollRunView = {
  id: 'r'.repeat(24).replace(/r/g, '1'),
  runNo: 'PR-000003',
  periodFrom: '2026-11-01',
  periodTo: '2026-11-30',
  scope: {},
  status: 'CALCULATED',
  totals: { grossPaise: 450_000, deductionsPaise: 0, netPaise: 450_000, lines: 1, attendanceDays: 5 },
  preparedBy: 'b'.repeat(24),
  createdAt: '2026-12-01T00:00:00Z',
  version: 0,
};
const line: PayrollLineView = {
  id: 'l'.repeat(24).replace(/l/g, '2'),
  runId: run.id,
  payeeType: 'VENDOR',
  payeeId: '3'.repeat(24),
  payeeName: 'Sparks Electricals',
  personName: 'Ravi Kumar',
  assignmentIds: [],
  days: 5,
  workedMinutes: 2700,
  overtimeMinutes: 0,
  wagePaise: 450_000,
  overtimePaise: 0,
  allowances: [],
  deductions: [],
  grossPaise: 450_000,
  netPaise: 450_000,
  status: 'PENDING',
};

describe('admin payroll (FR-PAY-02/03)', () => {
  it('shows vendor-paid lines and lets an approver approve; lines cannot be paid before approval', async () => {
    me = sessionUser('ADMIN', ['payroll.read', 'payroll.approve', 'payroll.pay']);
    tokenStore.set('at');
    const approved: string[] = [];
    server.use(
      mswHttp.get(`${base}/admin/payroll-runs/:id`, () => ok(run)),
      mswHttp.get(`${base}/admin/payroll-runs/:id/lines`, () => ok([line])),
      mswHttp.post(`${base}/admin/payroll-runs/:id/approve`, ({ params }) => {
        approved.push(String(params.id));
        return fail(
          403,
          'MAKER_CHECKER_VIOLATION',
          'You prepared this payroll, so someone else must approve it.',
        );
      }),
    );
    renderAt(`/admin/payroll/${run.id}`);
    expect(await screen.findByText('Paid to Sparks Electricals', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark paid' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(approved).toEqual([run.id]));
    expect(await screen.findByText(/someone else must approve/)).toBeInTheDocument();
  });
});
