import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ProfessionalView, RegistrationView, SessionUser } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const slow = { timeout: 5000 };
const ok = (data: unknown) => HttpResponse.json({ success: true, data });

const me: SessionUser = {
  id: 'u1',
  name: 'Rajesh Kumar',
  userType: 'PROFESSIONAL',
  mobile: '+919876543210',
  email: 'rajesh@example.com',
  roleCodes: ['PROFESSIONAL'],
  permissions: ['profile.self', 'document.read', 'invitation.respond', 'assignment.read'],
  scopes: [{ type: 'PLATFORM' }],
  mfaEnabled: false,
};

const approved: ProfessionalView = {
  id: 'p1',
  userId: 'u1',
  fullName: 'Rajesh Kumar',
  dob: '1993-08-14',
  gender: 'MALE',
  currentAddress: {
    line1: 'Flat 304',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400069',
    country: 'IN',
  },
  languages: ['Hindi', 'Marathi'],
  engagementMode: 'INDIVIDUAL',
  experienceYears: 7,
  categoryIds: ['c1'],
  identity: { idType: 'AADHAAR', idLast4: '1234' },
  qualifications: [{ level: 'ITI', field: 'Electrician' }],
  experience: { tradeLicenceNo: 'MH-EL-2021-88412', toolKit: 'Basic & insulated', certifications: [] },
  workPreferences: {
    employmentStatus: 'SELF_EMPLOYED',
    availableForWork: true,
    preferredStates: [],
    preferredCities: ['Mumbai', 'Thane'],
    willingToRelocate: false,
    willingToTravel: true,
    employmentType: 'ANY',
    expectedDailyWagePaise: 90_000,
    shiftPreference: 'DAY',
  },
  emergencyContact: { name: 'Sunita Kumar', relation: 'Spouse', mobile: '+919820011223' },
  declarations: [{ code: 'TERMS', version: 'v1', acceptedAt: '2026-12-19T10:00:00.000Z' }],
  employeeNo: 'BWE-004821',
  skills: [
    {
      skillId: 's1',
      skillName: 'DB & Switchgear',
      proficiency: 'EXPERT',
      years: 7,
      verification: 'VERIFIED',
    },
  ],
  availability: { weekly: [], blockedDates: [] },
  bank: { accountLast4: '4892', ifsc: 'HDFC0001234', holderName: 'Rajesh Kumar' },
  status: 'APPROVED',
  employeeStatus: 'ACTIVE',
  completion: { percent: 100, missing: [] },
  isMatchable: true,
  createdAt: '2026-11-01T00:00:00.000Z',
};

const registration = {
  id: 'r1',
  providerType: 'PROFESSIONAL',
  providerId: 'p1',
  providerName: 'Rajesh Kumar',
  providerStatus: 'APPROVED',
  plan: {
    planId: 'pl1',
    code: 'BASIC',
    name: 'Basic',
    feePaise: 49_900,
    gstRateBp: 1800,
    taxPaise: 8_982,
    totalPaise: 58_882,
    maxWorkers: null,
    mandatoryDocTypeCodes: ['AADHAAR', 'PAN'],
    offlinePaymentAllowed: false,
    gstinRequired: false,
    refundPolicy: { onRejection: 'FULL' },
  },
  payment: { status: 'PAID', totalPaise: 58_882, paidPaise: 58_882, refundedPaise: 0 },
  verification: { status: 'APPROVED', checklist: [], decisions: [] },
  createdAt: '2026-11-01T00:00:00.000Z',
} as unknown as RegistrationView;

const doc = (id: string, typeCode: string, status: string, extra: object = {}) => ({
  id,
  typeCode,
  owner: { type: 'PROFESSIONAL', id: 'p1' },
  fileName: `${typeCode.toLowerCase()}.pdf`,
  mime: 'application/pdf',
  sizeBytes: 1000,
  status,
  versionNo: 1,
  createdAt: '2026-11-02T00:00:00.000Z',
  ...extra,
});

let professional: ProfessionalView | null = approved;
const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/professionals/me`, () =>
    professional
      ? ok(professional)
      : HttpResponse.json(
          { success: false, error: { code: 'PROVIDER_PROFILE_MISSING', message: 'missing' } },
          { status: 404 },
        ),
  ),
  mswHttp.get(`${base}/registrations/me`, () => ok(registration)),
  mswHttp.get(`${base}/invitations`, () =>
    HttpResponse.json({
      success: true,
      data: [
        { id: 'i1', status: 'SENT' },
        { id: 'i2', status: 'RESPONDED_DECLINED' },
      ],
      meta: { page: 1, pageSize: 50, total: 2 },
    }),
  ),
  mswHttp.get(`${base}/assignments`, () =>
    HttpResponse.json({ success: true, data: [{ id: 'a1' }], meta: { page: 1, pageSize: 1, total: 2 } }),
  ),
  mswHttp.get(`${base}/registrations/me/readiness`, () =>
    ok({
      planSelected: true,
      missingProfile: [],
      missingDocuments: [],
      requiredDocuments: [
        { code: 'AADHAAR', name: 'Aadhaar card' },
        { code: 'PAN', name: 'PAN card' },
        { code: 'ITI', name: 'Trade certificate' },
        { code: 'PHOTO', name: 'Profile photo' },
      ],
      paymentRequired: true,
      canSubmit: false,
    }),
  ),
  mswHttp.get(`${base}/public/categories`, () =>
    ok([{ id: 'c1', name: 'Electrical Services', slug: 'electrical', level: 1, isActive: true }]),
  ),
  mswHttp.get(`${base}/public/policies/current`, () => ok([{ code: 'TERMS', version: 'v1' }])),
  mswHttp.get(`${base}/documents`, () =>
    ok([
      doc('d0', 'AADHAAR', 'REJECTED'),
      doc('d1', 'AADHAAR', 'VERIFIED', { numberLast4: '1234' }),
      doc('d2', 'PAN', 'UPLOADED'),
      doc('d3', 'PHOTO', 'VERIFIED'),
    ]),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  professional = approved;
});
afterAll(() => server.close());

function renderAt(path: string) {
  tokenStore.set('at');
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

describe('technician profile view', () => {
  it('shows the registration details in the profile design', async () => {
    renderAt('/provider/profile');
    expect(await screen.findByRole('heading', { level: 1, name: 'Rajesh Kumar' }, slow)).toBeInTheDocument();
    expect(screen.getByText('Active & Verified')).toBeInTheDocument();
    expect(screen.getByText('ID: BWE-004821')).toBeInTheDocument();
    // The shared portal band: the person's name as the title, subtitle and quick actions; menu badges.
    expect(await screen.findByText('Rajesh Kumar', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByText('View Profile', { selector: 'p' })).not.toBeInTheDocument();
    expect(await screen.findByText('Electrical Services · 7 Years Experience')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Offers (1)' })).toHaveAttribute(
      'href',
      '/provider/invitations',
    );
    const menu = screen.getByRole('navigation', { name: 'Provider menu' });
    expect(within(menu).getByRole('link', { name: /Work\s*2 Live/ })).toBeInTheDocument();
    expect(within(menu).getByRole('link', { name: 'View Profile' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Profile Completion:')).toBeInTheDocument();

    const profile = screen.getByRole('region', { name: 'Profile Information' });
    expect(within(profile).getByText('Flat 304, Mumbai, Maharashtra – 400069')).toBeInTheDocument();
    expect(within(profile).getByText('Individual Technician')).toBeInTheDocument();
    expect(within(profile).getByText('Aadhaar ending 1234')).toBeInTheDocument();

    const professionalInfo = screen.getByRole('region', { name: 'Professional Information' });
    expect(await within(professionalInfo).findByText('Electrical Services')).toBeInTheDocument();
    expect(within(professionalInfo).getByText('DB & Switchgear')).toBeInTheDocument();
    expect(within(professionalInfo).getByText('ITI Electrician')).toBeInTheDocument();

    const work = screen.getByRole('region', { name: 'Work & Availability' });
    expect(within(work).getByText('Available Now')).toBeInTheDocument();
    expect(within(work).getByText('Mumbai, Thane')).toBeInTheDocument();

    // A verified copy wins over an older rejected one; a required document never uploaded shows Missing.
    const documents = screen.getByRole('region', { name: 'Documents & KYC' });
    const aadhaar = (await within(documents).findByText('Aadhaar card')).closest('li')!;
    expect(within(aadhaar).getByText('Verified')).toBeInTheDocument();
    expect(within(aadhaar).getByText('Ending 1234')).toBeInTheDocument();
    expect(
      within(within(documents).getByText('PAN card').closest('li')!).getByText('Under review'),
    ).toBeInTheDocument();
    expect(
      within(within(documents).getByText('Trade certificate').closest('li')!).getByText('Missing'),
    ).toBeInTheDocument();
    // The profile photo is a required document too: uploaded, it must not show as Missing.
    expect(
      within(within(documents).getByText('Profile photo').closest('li')!).getByText('Verified'),
    ).toBeInTheDocument();
    expect(within(documents).getByText(/XXXX 4892/)).toBeInTheDocument();

    expect(await screen.findByText('2/4')).toBeInTheDocument();
    expect(screen.getByText('Total Paid')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit Profile Information' })).toHaveAttribute(
      'href',
      '/provider/onboarding#sec-profile',
    );
    expect(screen.getByRole('link', { name: 'Edit Registration' })).toHaveAttribute(
      'href',
      '/provider/onboarding',
    );
  });

  it('lands an unfinished registration on Registration with dashboard links disabled', async () => {
    professional = { ...approved, status: 'DRAFT' };
    server.use(
      mswHttp.get(`${base}/registrations/me/payments`, () => ok([])),
      mswHttp.get(`${base}/public/registration-plans`, () => ok([])),
      mswHttp.get(`${base}/documents/types`, () => ok([])),
    );
    const router = renderAt('/provider/earnings');
    await waitFor(() => expect(router.state.location.pathname).toBe('/provider/onboarding'), slow);
    const header = await screen.findByRole('button', { name: 'Dashboard' }, slow);
    expect(header).toBeDisabled();
    expect(await screen.findByRole('button', { name: 'Back to Dashboard' }, slow)).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();

    // Signing out from Registration ends the session and returns to the login page.
    server.use(mswHttp.post(`${base}/auth/logout`, () => ok({})));
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'), slow);
  });

  it('opens the dashboard once the registration is submitted', async () => {
    professional = { ...approved, status: 'PENDING_VERIFICATION' };
    const router = renderAt('/provider/earnings');
    await waitFor(() => expect(router.state.location.pathname).toBe('/provider/earnings'), slow);
    expect(await screen.findByText('Rajesh Kumar', { selector: 'p' }, slow)).toBeInTheDocument();
  });

  it('sends a technician who has not submitted yet to Registration', async () => {
    professional = { ...approved, status: 'DRAFT' };
    const router = renderAt('/provider/profile');
    await waitFor(() => expect(router.state.location.pathname).toBe('/provider/onboarding'), slow);
  });
});
