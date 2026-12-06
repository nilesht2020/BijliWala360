import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  REPORT_DEFINITIONS,
  type DepartmentView,
  type Permission,
  type ReportResult,
  type SessionUser,
  type UserDetailView,
} from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown, status = 200) => HttpResponse.json({ success: true, data }, { status });

let permissions: Permission[] = [];
const session = (): SessionUser => ({
  id: 'a1',
  name: 'Admin',
  userType: 'ADMIN',
  roleCodes: ['OPS_ADMIN'],
  permissions,
  scopes: [{ type: 'PLATFORM' }],
  mfaEnabled: true,
});

const byLocation: ReportResult = {
  key: 'by-location',
  title: 'Performance by state and city',
  generatedAt: '2026-12-06T05:00:00.000Z',
  filters: { from: '2026-01-01', to: '2026-12-06' },
  columns: [
    { key: 'location', label: 'State', kind: 'text' },
    { key: 'technicians', label: 'Approved technicians', kind: 'number' },
  ],
  rows: [
    { location: 'Maharashtra', technicians: 12 },
    { location: 'Karnataka', technicians: 3 },
  ],
  totals: { technicians: 15 },
  truncated: false,
  chart: { labelKey: 'location', valueKeys: ['technicians'] },
  locationLimited: true,
};

const departments: DepartmentView[] = [
  {
    id: 'd1',
    code: 'OPERATIONS',
    name: 'Operations',
    roleCodes: ['OPS_ADMIN'],
    isActive: true,
    isSystem: true,
    memberCount: 2,
    version: 0,
  },
];

const user: UserDetailView = {
  id: 'u2',
  name: 'Meera',
  userType: 'ADMIN',
  status: 'ACTIVE',
  mfaEnabled: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  roleCodes: [],
  assignments: [],
};

let exportBody: unknown;
let grantBody: unknown;
let reportQuery: URLSearchParams | null = null;

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(session())),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/public/geo/states`, () =>
    ok([
      {
        id: 's27',
        code: 'MH',
        name: 'Maharashtra',
        gstStateCode: '27',
        isUT: false,
        isActive: true,
        version: 0,
      },
    ]),
  ),
  mswHttp.get(`${base}/admin/reports`, () => ok(REPORT_DEFINITIONS.filter((d) => !d.extraPermission))),
  mswHttp.get(`${base}/admin/reports/exports`, () => ok([])),
  mswHttp.post(`${base}/admin/reports/exports`, async ({ request }) => {
    exportBody = await request.json();
    return ok({ id: 'x1', status: 'QUEUED' }, 201);
  }),
  mswHttp.get(`${base}/admin/reports/:key`, ({ request }) => {
    reportQuery = new URL(request.url).searchParams;
    return ok(byLocation);
  }),
  mswHttp.get(`${base}/admin/departments`, () => ok(departments)),
  mswHttp.get(`${base}/admin/roles`, () =>
    ok([
      {
        id: 'r1',
        code: 'OPS_ADMIN',
        name: 'Operations Admin',
        scopeType: 'PLATFORM',
        permissions: [],
        isSystem: true,
        version: 0,
      },
    ]),
  ),
  mswHttp.get(`${base}/admin/users/u2`, () => ok(user)),
  mswHttp.post(`${base}/admin/users/u2/role-assignments`, async ({ request }) => {
    grantBody = await request.json();
    return ok({}, 201);
  }),
  mswHttp.get(`${base}/admin/dashboard/work-queue`, () =>
    ok({ items: [], generatedAt: '2026-12-06T05:00:00.000Z' }),
  ),
  mswHttp.get(`${base}/admin/dashboard/kpis`, () =>
    ok({
      generatedAt: '2026-12-06T05:00:00.000Z',
      locationLimited: false,
      approvedTechnicians: 40,
      approvedVendors: 5,
      activeClients: 9,
      openEnquiries: 4,
      activeProjects: 7,
      activeManpower: 120,
      presentToday: 98,
      outstandingPaise: 12345600,
    }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  exportBody = undefined;
  grantBody = undefined;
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

describe('admin reports hub (FR-RPT-01..14)', () => {
  it('shows a report as a chart and a table with totals, limited to the viewer’s locations', async () => {
    permissions = ['report.read'];
    renderAt('/admin/reports?report=by-location&stateId=s27');
    expect(
      await screen.findByRole('heading', { name: 'Performance by state and city' }, { timeout: 5000 }),
    ).toBeVisible();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Maharashtra')).toBeInTheDocument();
    expect(within(table).getByText('Total')).toBeInTheDocument();
    expect(within(table).getByText('15')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Approved technicians chart' })).toBeInTheDocument();
    expect(screen.getByText('Your assigned locations only')).toBeInTheDocument();
    expect(reportQuery?.get('stateId')).toBe('s27');
    // No export permission: no export buttons.
    expect(screen.queryByRole('button', { name: /Export CSV/ })).not.toBeInTheDocument();
  });

  it('requests an export with the current filters', async () => {
    permissions = ['report.read', 'report.export'];
    renderAt('/admin/reports?report=by-location&from=2026-11-01');
    fireEvent.click(await screen.findByRole('button', { name: /Export Excel/ }, { timeout: 5000 }));
    await waitFor(() =>
      expect(exportBody).toEqual({
        reportKey: 'by-location',
        format: 'XLSX',
        filters: { from: '2026-11-01' },
      }),
    );
    expect(await screen.findByText(/Export requested/)).toBeInTheDocument();
  });
});

describe('departments and location-scoped roles (FR-DEP-01, FR-DEP-02)', () => {
  it('lists departments and hides editing without department.manage', async () => {
    permissions = ['user.read'];
    renderAt('/admin/departments');
    expect(await screen.findByText('Operations', { selector: 'h3' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '2 members' })).toHaveAttribute(
      'href',
      '/admin/users?departmentId=d1',
    );
    expect(screen.queryByRole('button', { name: /New department/ })).not.toBeInTheDocument();
  });

  it('grants a role limited to one state', async () => {
    permissions = ['user.read', 'role.manage'];
    renderAt('/admin/users/u2');
    const appliesTo = await screen.findByRole('combobox', { name: 'Role applies to' }, { timeout: 5000 });
    fireEvent.change(appliesTo, { target: { value: 'STATE' } });
    const state = await screen.findByRole('combobox', { name: 'State' });
    await screen.findByRole('option', { name: 'Maharashtra' });
    fireEvent.change(state, { target: { value: 's27' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Role to add' }), {
      target: { value: 'OPS_ADMIN' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add role' }));
    await waitFor(() =>
      expect(grantBody).toEqual({ roleCode: 'OPS_ADMIN', scope: { type: 'STATE', stateId: 's27' } }),
    );
  });
});

describe('admin dashboard KPI tiles', () => {
  it('shows live headline figures to report readers', async () => {
    permissions = ['report.read', 'invoice.read'];
    renderAt('/admin');
    expect(await screen.findByText('Active manpower', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('120')).toBeInTheDocument();
    expect(screen.getByText('Outstanding receivables')).toBeInTheDocument();
    // Missing money figure (no collected value returned) is not shown as a tile.
    expect(screen.queryByText('Collected this month')).not.toBeInTheDocument();
  });
});
