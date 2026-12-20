import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type {
  AssignmentView,
  AttendanceView,
  ComplaintView,
  DailyOpsView,
  Permission,
  SessionUser,
} from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';
import { providerPortalHandlers } from '@/test/provider-mocks';

const base = '/api/v1';
const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const page = (data: unknown[]) =>
  HttpResponse.json({ success: true, data, meta: { page: 1, pageSize: 20, total: data.length } });
const id = (c: string) => c.repeat(24);

function user(userType: SessionUser['userType'], permissions: Permission[]): SessionUser {
  return {
    id: 'u1',
    name: 'Asha Rao',
    userType,
    roleCodes: [],
    permissions,
    scopes:
      userType === 'ADMIN'
        ? [{ type: 'PLATFORM' }]
        : userType === 'COMPANY'
          ? [{ type: 'COMPANY', companyId: id('c') }]
          : [{ type: 'PLATFORM' }],
    mfaEnabled: userType === 'ADMIN',
  };
}

let me = user('PROFESSIONAL', []);
const seen: Array<{ path: string; headers: Record<string, string>; body?: unknown }> = [];
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

const assignment: AssignmentView = {
  id: id('a'),
  assignmentNo: 'ASG-000001',
  jobId: id('b'),
  jobNo: 'JOB-000001',
  positionId: id('e'),
  positionTitle: 'Electrician',
  companyId: id('c'),
  companyName: 'Acme Foods',
  siteId: id('5'),
  site: { name: 'Plant 1', city: 'Pune', address: '1 Estate, Pune', contact: { name: 'Site Manager' } },
  assigneeKind: 'PROFESSIONAL',
  professionalId: id('1'),
  personId: id('2'),
  assignee: { name: 'Ravi Kumar', verified: true },
  schedule: {
    startDate: today,
    endDate: today,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    excludedDates: [],
    shift: { startMin: 540, endMin: 1080 },
    timezone: 'Asia/Kolkata',
  },
  sourceProposalId: id('3'),
  status: 'CONFIRMED',
  createdAt: '2026-12-05T00:00:00Z',
  version: 1,
};

const checkedIn: AttendanceView = {
  id: id('7'),
  assignmentId: assignment.id,
  jobId: assignment.jobId,
  siteId: assignment.siteId,
  date: today,
  checkIn: { at: new Date().toISOString(), outsideGeofence: false, method: 'SITE_CODE', proxy: false },
  late: false,
  noShow: false,
  version: 1,
};

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  ...providerPortalHandlers,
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

describe('provider attendance', () => {
  it('checks in with the site code and an Idempotency-Key', async () => {
    me = user('PROFESSIONAL', [
      'assignment.read',
      'attendance.mark',
      'invitation.respond',
      'complaint.create',
    ]);
    let records: AttendanceView[] = [];
    server.use(
      mswHttp.get(`${base}/assignments/${assignment.id}`, () => ok(assignment)),
      mswHttp.get(`${base}/attendance`, () => page(records)),
      mswHttp.post(`${base}/assignments/${assignment.id}/attendance/check-in`, async ({ request }) => {
        seen.push({ path: 'in', headers: Object.fromEntries(request.headers), body: await request.json() });
        records = [checkedIn];
        return HttpResponse.json({ success: true, data: checkedIn }, { status: 201 });
      }),
    );
    renderAt(`/provider/assignments/${assignment.id}`);
    expect(
      await screen.findByRole('button', { name: /Check in here/ }, { timeout: 5000 }),
    ).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Site code'), '12a3456');
    await userEvent.click(screen.getByRole('button', { name: /Use code/ }));
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.body).toEqual({ siteCode: '123456' });
    expect(seen[0]?.headers['idempotency-key']).toBeTruthy();
    expect(await screen.findByRole('button', { name: /Check out/ })).toBeInTheDocument();
  });

  it('asks for leave', async () => {
    me = user('PROFESSIONAL', ['attendance.mark', 'assignment.read', 'invitation.respond']);
    server.use(
      mswHttp.get(`${base}/leave-requests/mine`, () => page([])),
      mswHttp.post(`${base}/leave-requests`, async ({ request }) => {
        seen.push({ path: 'leave', headers: {}, body: await request.json() });
        return HttpResponse.json({ success: true, data: {} }, { status: 201 });
      }),
    );
    renderAt('/provider/leave');
    await userEvent.type(await screen.findByLabelText('Reason', {}, { timeout: 5000 }), 'Wedding');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.body).toMatchObject({ from: today, to: today, type: 'CASUAL', reason: 'Wedding' });
  });
});

describe('company daily operations', () => {
  const ops: DailyOpsView = {
    date: today,
    totals: {
      assigned: 2,
      present: 1,
      late: 0,
      absent: 1,
      onLeave: 0,
      notYetDue: 0,
      pendingApproval: 1,
      disputed: 0,
      replacementRequests: 0,
    },
    rows: [
      {
        assignmentId: assignment.id,
        assignmentNo: 'ASG-000001',
        jobId: assignment.jobId,
        jobNo: 'JOB-000001',
        personName: 'Ravi Kumar',
        shift: { startMin: 540, endMin: 1080 },
        state: 'PRESENT',
        attendanceId: checkedIn.id,
        checkInAt: checkedIn.checkIn?.at,
      },
      {
        assignmentId: id('9'),
        assignmentNo: 'ASG-000002',
        jobId: assignment.jobId,
        jobNo: 'JOB-000001',
        personName: 'Sunil',
        shift: { startMin: 540, endMin: 1080 },
        state: 'ABSENT',
      },
    ],
  };

  it('shows the day and disputes with a reason', async () => {
    me = user('COMPANY', ['attendance.review', 'job.read', 'assignment.read']);
    server.use(
      mswHttp.get(`${base}/companies/me`, () =>
        ok({ id: id('c'), legalName: 'Acme Foods', status: 'ACTIVE' }),
      ),
      mswHttp.get(`${base}/companies/me/sites`, () => ok([])),
      mswHttp.get(`${base}/operations/daily`, () => ok(ops)),
      mswHttp.post(`${base}/attendance/${checkedIn.id}/review`, async ({ request }) => {
        seen.push({ path: 'review', headers: {}, body: await request.json() });
        return ok(checkedIn);
      }),
    );
    renderAt('/company/operations');
    expect(await screen.findByText('Sunil', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByTestId('tile-Absent')).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: /Confirm all present \(1\)/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dispute' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/What is wrong/), 'Not on site');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Dispute' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.body).toEqual({ status: 'DISPUTED', note: 'Not on site' });
  });

  it('hides confirm and dispute without the review permission', async () => {
    me = user('COMPANY', ['job.read', 'assignment.read']);
    server.use(
      mswHttp.get(`${base}/companies/me`, () =>
        ok({ id: id('c'), legalName: 'Acme Foods', status: 'ACTIVE' }),
      ),
      mswHttp.get(`${base}/companies/me/sites`, () => ok([])),
      mswHttp.get(`${base}/operations/daily`, () => ok(ops)),
    );
    renderAt('/company/operations');
    expect(await screen.findByText('Sunil', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dispute' })).not.toBeInTheDocument();
  });

  it('rates a completed assignment', async () => {
    me = user('COMPANY', ['assignment.read', 'rating.create']);
    server.use(
      mswHttp.get(`${base}/companies/me`, () =>
        ok({ id: id('c'), legalName: 'Acme Foods', status: 'ACTIVE' }),
      ),
      mswHttp.get(`${base}/assignments`, () => page([{ ...assignment, status: 'COMPLETED' }])),
      mswHttp.get(`${base}/ratings/rated`, () => ok([])),
      mswHttp.post(`${base}/assignments/${assignment.id}/rating`, async ({ request }) => {
        seen.push({ path: 'rate', headers: {}, body: await request.json() });
        return HttpResponse.json({ success: true, data: {} }, { status: 201 });
      }),
    );
    renderAt('/company/assignments');
    await userEvent.click(
      (await screen.findAllByRole('button', { name: 'Rate' }, { timeout: 5000 }))[0] as HTMLElement,
    );
    await userEvent.click(await screen.findByRole('radio', { name: '4 stars' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit rating' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.body).toEqual({ stars: 4 });
  });
});

describe('admin complaints', () => {
  it('adds an internal note that is flagged as internal', async () => {
    me = user('ADMIN', ['complaint.manage']);
    const complaint: ComplaintView = {
      id: id('8'),
      complaintNo: 'CMP-000001',
      raisedBy: { userId: id('4'), userType: 'COMPANY', name: 'Priya' },
      ref: { type: 'ASSIGNMENT', id: assignment.id, label: 'ASG-000001' },
      category: 'CONDUCT',
      severity: 'HIGH',
      subject: 'Left early',
      description: 'Left two hours early.',
      attachmentDocIds: [],
      status: 'IN_PROGRESS',
      slaDueAt: new Date(Date.now() - 3_600_000).toISOString(),
      slaBreached: true,
      escalationLevel: 1,
      comments: [],
      createdAt: '2026-12-05T00:00:00Z',
      version: 1,
    };
    server.use(
      mswHttp.get(`${base}/admin/complaints/${complaint.id}`, () => ok(complaint)),
      mswHttp.post(`${base}/admin/complaints/${complaint.id}/comments`, async ({ request }) => {
        seen.push({ path: 'comment', headers: {}, body: await request.json() });
        return HttpResponse.json({ success: true, data: complaint }, { status: 201 });
      }),
    );
    renderAt(`/admin/complaints/${complaint.id}`);
    expect(await screen.findByText(/overdue/, {}, { timeout: 5000 })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Reply or note'), 'Checked CCTV');
    await userEvent.click(screen.getByLabelText('Internal note'));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.body).toEqual({ text: 'Checked CCTV', internal: true });
  });
});
