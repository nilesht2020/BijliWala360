import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type {
  InvitationView,
  Permission,
  ProposalView,
  SessionUser,
  WorkOrderView,
} from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';
import { providerPortalHandlers } from '@/test/provider-mocks';

const base = '/api/v1';
const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const fail = (status: number, code: string, message = code) =>
  HttpResponse.json({ success: false, error: { code, message } }, { status });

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
          : userType === 'VENDOR'
            ? [{ type: 'VENDOR', vendorId: id('d') }]
            : [{ type: 'PLATFORM' }],
    mfaEnabled: userType === 'ADMIN',
  };
}

let me = user('ADMIN', []);
const seen: Array<{ path: string; headers: Record<string, string>; body?: unknown }> = [];

const schedule = {
  startDate: '2030-01-07',
  endDate: '2030-02-28',
  weekdays: [1, 2, 3, 4, 5],
  excludedDates: [],
  shift: { startMin: 540, endMin: 1080 },
};

const proposal: ProposalView = {
  id: id('a'),
  proposalNo: 'AP-000004',
  jobId: id('b'),
  jobNo: 'JOB-000009',
  jobTitle: 'Panel wiring',
  type: 'STANDARD',
  lines: [
    {
      lineId: 'L1',
      positionId: id('e'),
      positionTitle: 'Electrician',
      invitationId: id('f'),
      responseVersion: 1,
      assigneeKind: 'PROFESSIONAL',
      professionalId: id('1'),
      personId: id('2'),
      name: 'Ravi Kumar',
      schedule,
      payRatePaise: 90_000,
      validation: { blocking: [], warnings: [] },
    },
  ],
  status: 'PENDING_APPROVAL',
  createdBy: id('3'),
  createdByName: 'Ops Admin',
  submittedAt: '2026-12-05T08:00:00Z',
  assignmentIds: [],
  summary: { lines: 1, blocking: 0, unacknowledgedWarnings: 0 },
  createdAt: '2026-12-05T07:00:00Z',
  version: 2,
};

const workOrder: WorkOrderView = {
  id: id('4'),
  workOrderNo: 'WO-000002',
  version: 1,
  isLatest: true,
  companyId: id('c'),
  companyName: 'Acme Foods',
  jobId: id('b'),
  jobNo: 'JOB-000009',
  status: 'ISSUED',
  terms: {
    lines: [
      {
        skillId: id('5'),
        skillName: 'Electrician',
        description: 'Electrician',
        headcount: 2,
        billRatePaise: 120_000,
        unit: 'DAY',
        dutyHours: 9,
      },
    ],
    contractStart: '2030-01-07',
    contractEnd: '2030-02-28',
    paymentTerms: 'Net 15',
    overtimeTerms: '',
    replacementTerms: '',
    responsibilities: 'Client provides PPE.',
    taxes: 'GST 18%',
    signatories: [],
  },
  totalHeadcount: 2,
  issuedAt: '2026-12-05T06:00:00Z',
  hasPdf: true,
  createdAt: '2026-12-05T05:00:00Z',
  rev: 2,
};

const invitation: InvitationView = {
  id: id('6'),
  jobId: id('b'),
  positionId: id('e'),
  positionTitle: 'Electrician',
  skillName: 'Electrician',
  recipient: { kind: 'PROFESSIONAL', providerId: id('1') },
  offer: {
    shift: schedule.shift,
    startDate: schedule.startDate,
    endDate: schedule.endDate,
    weekdays: schedule.weekdays,
    areaLabel: 'Pune, Maharashtra',
    allowPartialAvailability: false,
  },
  deadlineAt: '2099-01-01T00:00:00Z',
  status: 'VIEWED',
  lockedByProposal: false,
  createdAt: '2026-12-05T05:00:00Z',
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

describe('allocation approval (admin)', () => {
  it('approves a pending proposal with an Idempotency-Key and reports the result', async () => {
    me = user('ADMIN', ['allocation.approve', 'job.read']);
    server.use(
      mswHttp.get(`${base}/admin/allocation-proposals/${proposal.id}`, () => ok(proposal)),
      mswHttp.post(`${base}/admin/allocation-proposals/${proposal.id}/approve`, ({ request }) => {
        seen.push({ path: 'approve', headers: Object.fromEntries(request.headers) });
        return ok({
          proposal: { ...proposal, status: 'APPROVED' },
          assignmentIds: [id('7')],
          job: { id: proposal.jobId, status: 'STAFFED' },
        });
      }),
    );
    renderAt(`/admin/allocation-proposals/${proposal.id}`);
    expect(await screen.findByText('Ravi Kumar', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit for approval' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Approve/ }));
    expect(await screen.findByText(/1 assignment\(s\) confirmed/)).toBeInTheDocument();
    expect(seen[0]?.headers['idempotency-key']).toMatch(/[0-9a-f-]{36}/);
  });

  it('offers a reload when another approver won (409)', async () => {
    me = user('ADMIN', ['allocation.approve']);
    server.use(
      mswHttp.get(`${base}/admin/allocation-proposals/${proposal.id}`, () => ok(proposal)),
      mswHttp.post(`${base}/admin/allocation-proposals/${proposal.id}/approve`, () =>
        fail(409, 'STATE_CONFLICT', 'Proposal is no longer pending approval.'),
      ),
    );
    renderAt(`/admin/allocation-proposals/${proposal.id}`);
    await userEvent.click(await screen.findByRole('button', { name: /Approve/ }, { timeout: 5000 }));
    expect(await screen.findByText(/no longer pending approval/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('hides approve and reject from a proposer and shows blocking errors', async () => {
    me = user('ADMIN', ['allocation.propose']);
    const blocked: ProposalView = {
      ...proposal,
      status: 'DRAFT',
      lines: [
        {
          ...proposal.lines[0]!,
          validation: {
            blocking: [
              { code: 'COMMITMENT_CONFLICT', message: 'Already committed: assigned to job JOB-000003' },
            ],
            warnings: [],
          },
        },
      ],
      summary: { lines: 1, blocking: 1, unacknowledgedWarnings: 0 },
    };
    server.use(mswHttp.get(`${base}/admin/allocation-proposals/${proposal.id}`, () => ok(blocked)));
    renderAt(`/admin/allocation-proposals/${proposal.id}`);
    expect(await screen.findByText(/assigned to job JOB-000003/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit for approval' })).toBeDisabled();
  });
});

describe('work order sign-off (company)', () => {
  it('signs an issued work order with an Idempotency-Key', async () => {
    me = user('COMPANY', ['work_order.read', 'work_order.sign']);
    server.use(
      mswHttp.get(`${base}/companies/me`, () =>
        ok({ id: id('c'), legalName: 'Acme Foods', status: 'ACTIVE' }),
      ),
      mswHttp.get(`${base}/work-orders/${workOrder.id}`, () => ok(workOrder)),
      mswHttp.post(`${base}/work-orders/${workOrder.id}/sign`, async ({ request }) => {
        seen.push({ path: 'sign', headers: Object.fromEntries(request.headers), body: await request.json() });
        return ok({ ...workOrder, status: 'CLIENT_SIGNED' });
      }),
    );
    renderAt(`/company/work-orders/${workOrder.id}`);
    expect(await screen.findByText('Client provides PPE.', {}, { timeout: 5000 })).toBeInTheDocument();
    const signButton = screen.getByRole('button', { name: 'Sign work order' });
    expect(signButton).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Your full name'), 'Priya Shah');
    await userEvent.type(screen.getByLabelText('Designation'), 'Plant Head');
    await userEvent.click(screen.getByLabelText('Accept the terms'));
    await userEvent.click(signButton);
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.body).toEqual({ signerName: 'Priya Shah', designation: 'Plant Head', accept: true });
    expect(seen[0]?.headers['idempotency-key']).toBeTruthy();
  });

  it('does not offer signing to users without the permission', async () => {
    me = user('COMPANY', ['work_order.read']);
    server.use(
      mswHttp.get(`${base}/companies/me`, () =>
        ok({ id: id('c'), legalName: 'Acme Foods', status: 'ACTIVE' }),
      ),
      mswHttp.get(`${base}/work-orders/${workOrder.id}`, () => ok(workOrder)),
    );
    renderAt(`/company/work-orders/${workOrder.id}`);
    expect(
      await screen.findByText(/A company admin needs to sign/, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign work order' })).not.toBeInTheDocument();
  });
});

describe('work offers (provider)', () => {
  it('answers interested idempotently and explains that it is not a confirmation', async () => {
    me = user('PROFESSIONAL', ['invitation.respond', 'assignment.read']);
    let current = invitation;
    server.use(
      mswHttp.get(`${base}/invitations/${invitation.id}`, () => ok(current)),
      mswHttp.put(`${base}/invitations/${invitation.id}/response`, async ({ request }) => {
        seen.push({
          path: 'respond',
          headers: Object.fromEntries(request.headers),
          body: await request.json(),
        });
        current = {
          ...invitation,
          status: 'RESPONDED_INTERESTED',
          latestResponse: {
            responseVersion: 1,
            decision: 'INTERESTED',
            at: '2026-12-05T09:00:00Z',
            fullPeriod: true,
            availabilitySnapshot: { checkedAt: '2026-12-05T09:00:00Z', calendarOk: true, conflicts: [] },
          },
        };
        return ok(current);
      }),
    );
    renderAt(`/provider/invitations/${invitation.id}`);
    expect(await screen.findByText('Pune, Maharashtra', {}, { timeout: 5000 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /interested and available/ }));
    expect(await screen.findByText(/This is not a confirmation yet/)).toBeInTheDocument();
    expect(seen[0]?.body).toEqual({ decision: 'INTERESTED', fullPeriod: true });
    expect(seen[0]?.headers['idempotency-key']).toBeTruthy();
  });

  it('lets a vendor offer a headcount and name workers', async () => {
    me = user('VENDOR', ['invitation.respond', 'assignment.read']);
    const vendorInv: InvitationView = { ...invitation, recipient: { kind: 'VENDOR', providerId: id('d') } };
    server.use(
      mswHttp.get(`${base}/invitations/${invitation.id}`, () => ok(vendorInv)),
      mswHttp.get(`${base}/invitations/${invitation.id}/eligible-workers`, () =>
        ok([
          { workerId: id('8'), name: 'Mohan', experienceYears: 4, available: true },
          {
            workerId: id('9'),
            name: 'Sunil',
            experienceYears: 6,
            available: false,
            reason: 'already committed at that time',
          },
        ]),
      ),
      mswHttp.put(`${base}/invitations/${invitation.id}/response`, async ({ request }) => {
        seen.push({
          path: 'respond',
          headers: Object.fromEntries(request.headers),
          body: await request.json(),
        });
        return ok(vendorInv);
      }),
    );
    renderAt(`/provider/invitations/${invitation.id}`);
    expect(
      await screen.findByText(/1 of your workers are eligible/, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Sunil')).toBeDisabled();
    await userEvent.click(screen.getByLabelText('Mohan'));
    await userEvent.click(screen.getByRole('button', { name: "I'm interested" }));
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.body).toEqual({
      decision: 'INTERESTED',
      offeredHeadcount: 1,
      proposedWorkerIds: [id('8')],
    });
  });
});
