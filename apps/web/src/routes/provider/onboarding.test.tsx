import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { documentUploadApi } from '@/features/providers/api';
import { tokenStore } from '@/lib/api-client';
import { providerPortalHandlers } from '@/test/provider-mocks';

const base = '/api/v1';
/** The onboarding page is lazy-loaded; its first render can exceed the 1 s default wait. */
const slow = { timeout: 5000 };
const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const user = (userType: SessionUser['userType']): SessionUser => ({
  id: 'u1',
  name: 'Asha Kumar',
  userType,
  roleCodes: [],
  permissions: userType === 'PROFESSIONAL' ? ['profile.self', 'document.upload', 'document.read'] : [],
  scopes: [{ type: 'PLATFORM' }],
  mfaEnabled: false,
});

let me: SessionUser = user('PROFESSIONAL');
const calls: string[] = [];
const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/professionals/me`, () =>
    HttpResponse.json(
      { success: false, error: { code: 'PROVIDER_PROFILE_MISSING', message: 'missing' } },
      { status: 404 },
    ),
  ),
  mswHttp.post(`${base}/professionals/me`, () => {
    calls.push('create-professional');
    return ok({ id: 'p1' });
  }),
  mswHttp.get(`${base}/vendors/me`, () =>
    HttpResponse.json({ success: false, error: { code: 'FORBIDDEN', message: 'no' } }, { status: 403 }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  calls.length = 0;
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
}

describe('provider onboarding', () => {
  it('lets a new professional start their profile', async () => {
    me = user('PROFESSIONAL');
    renderAt('/provider/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Start' }, slow));
    await waitFor(() => expect(calls).toContain('create-professional'));
  });

  it('asks a new vendor to register the business first', async () => {
    me = user('VENDOR');
    renderAt('/provider/onboarding');
    expect(await screen.findByText('Register your business')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create vendor profile' }));
    expect(await screen.findByText('Enter a valid PAN')).toBeInTheDocument();
  });

  describe('profile photo after approval', () => {
    const professional = (status: string) => ({
      id: 'p1',
      userId: 'u1',
      fullName: 'Asha Kumar',
      languages: [],
      categoryIds: [],
      skills: [],
      qualifications: [],
      declarations: [],
      ...(status === 'PENDING_VERIFICATION' ? { employeeNo: 'BWE-000042' } : {}),
      availability: {},
      status,
      employeeStatus: status === 'APPROVED' ? 'ACTIVE' : status,
      completion: { percent: 100, missing: [] },
      isMatchable: status === 'APPROVED',
      createdAt: '2026-11-01T00:00:00.000Z',
    });
    const photoType = {
      code: 'PHOTO',
      name: 'Profile photo',
      ownerTypes: ['PROFESSIONAL', 'VENDOR_WORKER'],
      allowedMime: ['image/jpeg', 'image/png', 'image/webp'],
      maxSizeBytes: 3 * 1024 * 1024,
      hasExpiry: false,
      captureNumber: false,
    };
    const useProfessional = (status: string, docs: unknown[]) =>
      server.use(
        mswHttp.get(`${base}/professionals/me`, () => ok(professional(status))),
        mswHttp.get(`${base}/documents/types`, () => ok([photoType])),
        mswHttp.get(`${base}/public/registration-plans`, () => ok([])),
        mswHttp.get(`${base}/public/policies/current`, () => ok([])),
        mswHttp.get(`${base}/registrations/me/payments`, () => ok([])),
        mswHttp.get(`${base}/documents`, () => ok(docs)),
        mswHttp.get(`${base}/documents/ph1/download-url`, () =>
          ok({ url: '/files/ph1.jpg?sig=1', mime: 'image/jpeg', fileName: 'me.jpg' }),
        ),
      );

    it('marks required onboarding fields and leaves optional choices unmarked', async () => {
      me = user('PROFESSIONAL');
      useProfessional('DRAFT', []);
      renderAt('/provider/onboarding');

      const fieldLabel = (name: string) =>
        screen.getByLabelText(new RegExp(`^${name}`)).parentElement?.querySelector('label')?.textContent ??
        '';
      await screen.findByLabelText(/Full Name/, {}, slow);
      for (const name of [
        'Full Name',
        'ID number',
        'Languages Known',
        'Qualification',
        'Skill',
        'Current employment status',
        'Name',
      ])
        expect(fieldLabel(name)).toContain('*');
      expect(fieldLabel('Preferred Language')).not.toContain('*');
      expect(screen.getByText('Engagement Mode').textContent).not.toContain('*');
      expect(screen.getByText('Bank Account Type').textContent).not.toContain('*');
    });

    it('shows the approved professional their profile photo', async () => {
      me = user('PROFESSIONAL');
      useProfessional('APPROVED', [
        { id: 'ph1', typeCode: 'PHOTO', status: 'VERIFIED', fileName: 'me.jpg', mime: 'image/jpeg' },
      ]);
      renderAt('/provider/onboarding');
      const img = await screen.findByRole('img', { name: 'Asha Kumar profile photo' }, slow);
      expect(img).toHaveAttribute('src', '/files/ph1.jpg?sig=1');
      const card = img.closest('button')?.parentElement as HTMLElement;
      expect(within(card).getByText('Verified')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Change photo/ })).toBeInTheDocument();
    });

    it('saves an approved profile without retyping the ID already on file', async () => {
      me = user('PROFESSIONAL');
      useProfessional('APPROVED', []);
      let body: Record<string, unknown> | null = null;
      const saved = {
        ...professional('APPROVED'),
        dob: '1990-05-01',
        gender: 'MALE',
        identity: { idType: 'PAN', idLast4: '892B' },
        address: {
          line1: '12 MG Road',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          country: 'IN',
        },
        serviceLocation: { lat: 18.52, lng: 73.85 },
        radiusKm: 15,
        languages: ['Hindi'],
        experienceYears: 0,
      };
      server.use(
        mswHttp.get(`${base}/professionals/me`, () => ok(saved)),
        mswHttp.patch(`${base}/professionals/me`, async ({ request }) => {
          body = (await request.json()) as Record<string, unknown>;
          return ok({ ...saved, ...body });
        }),
      );
      renderAt('/provider/onboarding');
      const years = await screen.findByLabelText(/^Years of Experience/, {}, slow);
      expect(screen.getByLabelText(/^ID number/)).toBeDisabled();
      fireEvent.change(years, { target: { value: '7' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
      await waitFor(() => expect(body).not.toBeNull());
      expect(body).toMatchObject({ experienceYears: 7 });
      expect(body).not.toHaveProperty('identity');
    });

    it('offers to add a photo when an approved professional has none', async () => {
      me = user('PROFESSIONAL');
      useProfessional('APPROVED', []);
      renderAt('/provider/onboarding');
      expect(await screen.findByRole('button', { name: /Add profile photo/ })).toBeInTheDocument();
      expect(screen.getByText('AK')).toBeInTheDocument();
    });

    it('walks a draft through the six steps and records the declaration with policy versions', async () => {
      me = user('PROFESSIONAL');
      useProfessional('DRAFT', []);
      let accepted: unknown = null;
      server.use(
        mswHttp.get(`${base}/public/policies/current`, () =>
          ok([
            { code: 'TERMS', title: 'I accept the terms and conditions', version: '2.0' },
            { code: 'PRIVACY', title: 'I accept the privacy policy', version: '1.0' },
          ]),
        ),
        mswHttp.put(`${base}/professionals/me/declaration`, async ({ request }) => {
          accepted = await request.json();
          return ok(professional('DRAFT'));
        }),
      );
      renderAt('/provider/onboarding');
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Registration' }, slow),
      ).toBeInTheDocument();
      expect(screen.getByText('Service Provider Onboarding')).toBeInTheDocument();
      for (const title of [
        'Profile Information',
        'Professional Information',
        'Work availability',
        'Documents & KYC',
        'Consents & Declaration',
        'Registration Fee Payment',
      ])
        expect(await screen.findByRole('heading', { level: 2, name: title }, slow)).toBeInTheDocument();
      const tabs = screen.getByRole('navigation', { name: 'Registration sections' });
      expect(
        within(tabs)
          .getAllByRole('link')
          .map((l) => l.textContent),
      ).toEqual(['Profile', 'Professional', 'Work Preferences', 'Documents', 'Consents', 'Payment']);
      expect(screen.getByText('Step 2 of 6')).toBeInTheDocument();
      expect(screen.getAllByText('Completed').length).toBeGreaterThan(0);
      // Submit lives only in the summary panel; the payment card has just the Pay button.
      const submits = screen.getAllByRole('button', { name: 'Submit Application' });
      expect(submits).toHaveLength(1);
      submits.forEach((b) => expect(b).toBeDisabled());
      // The public site frame (header and footer) wraps the page, as in the approved design.
      expect(screen.getByRole('contentinfo')).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Individual' })).toBeChecked();
      expect(screen.getByRole('radio', { name: 'Savings' })).toBeChecked();
      // The payment method is chosen in the gateway's window, not on this page.
      expect(screen.queryByText('Choose Payment Method')).toBeNull();
      expect(screen.queryByRole('radio', { name: /UPI \/ QR/ })).toBeNull();
      expect(screen.queryByLabelText('Enter UPI ID')).toBeNull();
      // Consents are recorded once every card is ticked; there is no separate button.
      expect(screen.queryByRole('button', { name: 'I agree' })).toBeNull();
      await userEvent.click(await screen.findByRole('checkbox', { name: /terms and conditions/ }));
      expect(accepted).toBeNull();
      await userEvent.click(screen.getByRole('checkbox', { name: /privacy policy/ }));
      await waitFor(() =>
        expect(accepted).toEqual({
          accepted: [
            { code: 'TERMS', version: '2.0' },
            { code: 'PRIVACY', version: '1.0' },
          ],
        }),
      );
    });

    it('saves bank details and shows only the last four digits afterwards', async () => {
      me = user('PROFESSIONAL');
      useProfessional('DRAFT', []);
      let sent: unknown = null;
      server.use(
        mswHttp.put(`${base}/professionals/me/bank`, async ({ request }) => {
          sent = await request.json();
          return ok({
            ...professional('DRAFT'),
            bank: { accountLast4: '6789', ifsc: 'HDFC0000123', holderName: 'Asha Kumar' },
          });
        }),
      );
      renderAt('/provider/onboarding');
      const number = await screen.findByLabelText('Bank Account Number', {}, slow);
      await userEvent.type(number, '123');
      await userEvent.type(screen.getByLabelText('IFSC Code'), 'hdfc0000123');
      await userEvent.click(screen.getByRole('button', { name: 'Save Documents' }));
      expect(await screen.findByText(/Account numbers have 9-18 digits/)).toBeInTheDocument();
      expect(sent).toBeNull();
      await userEvent.type(number, '456789');
      await userEvent.click(screen.getByRole('button', { name: 'Save Documents' }));
      await waitFor(() =>
        expect(sent).toEqual({ accountNumber: '123456789', ifsc: 'HDFC0000123', holderName: 'Asha Kumar' }),
      );
      expect(await screen.findByText('Documents & KYC details saved.')).toBeInTheDocument();
    });

    it('saves the professional section with engagement mode, licence and tool kit', async () => {
      me = user('PROFESSIONAL');
      useProfessional('DRAFT', []);
      const patches: unknown[] = [];
      let skills: unknown = null;
      server.use(
        mswHttp.get(`${base}/public/categories`, () =>
          ok([{ id: 'c'.repeat(24), name: 'Electrical', slug: 'electrical', level: 1 }]),
        ),
        mswHttp.get(`${base}/public/skills`, () => ok([{ id: 's'.repeat(24), name: 'Wireman' }])),
        mswHttp.patch(`${base}/professionals/me`, async ({ request }) => {
          patches.push(await request.json());
          return ok(professional('DRAFT'));
        }),
        mswHttp.put(`${base}/professionals/me/skills`, async ({ request }) => {
          skills = await request.json();
          return ok(professional('DRAFT'));
        }),
      );
      renderAt('/provider/onboarding');
      await userEvent.click(await screen.findByRole('checkbox', { name: 'Electrical' }, slow));
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Skill' }), 'Wireman');
      await userEvent.type(screen.getByLabelText('Last Designation / Role'), 'Senior Technician');
      await userEvent.type(screen.getByLabelText('Trade License / Permit Number'), 'WMP-2231');
      await userEvent.type(screen.getByLabelText('Tool Kit / Own Vehicle'), 'Full tool kit');
      await userEvent.click(screen.getByRole('radio', { name: 'Contractor' }));
      await userEvent.click(screen.getByRole('button', { name: 'Save professional information' }));
      await waitFor(() =>
        expect(patches).toContainEqual(
          expect.objectContaining({
            categoryIds: ['c'.repeat(24)],
            engagementMode: 'CONTRACTOR',
            experience: expect.objectContaining({
              lastDesignation: 'Senior Technician',
              tradeLicenceNo: 'WMP-2231',
              toolKit: 'Full tool kit',
            }),
          }),
        ),
      );
      expect(skills).toEqual({
        skills: [{ skillId: 's'.repeat(24), proficiency: 'INTERMEDIATE', years: 1 }],
      });
      expect(await screen.findByText('Professional information saved.')).toBeInTheDocument();
    }, 30_000);

    it('offers no Student status and only accepts today or later for Available from', async () => {
      me = user('PROFESSIONAL');
      useProfessional('DRAFT', []);
      let patched = false;
      server.use(
        mswHttp.patch(`${base}/professionals/me`, () => {
          patched = true;
          return ok(professional('DRAFT'));
        }),
      );
      renderAt('/provider/onboarding');
      const status = await screen.findByLabelText(/Current employment status/, {}, slow);
      expect(
        within(status)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual(['Employed', 'Unemployed', 'Self employed']);
      const from = screen.getByLabelText('Available from');
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      expect(from).toHaveAttribute('min', today);

      fireEvent.change(from, { target: { value: '2020-01-01' } });
      await userEvent.type(screen.getByLabelText(/^Name/), 'Ravi Kumar');
      await userEvent.type(screen.getByLabelText(/Relation/), 'Brother');
      await userEvent.type(screen.getByLabelText(/Mobile number/), '9876543210');
      await userEvent.click(screen.getByRole('button', { name: 'Save work availability' }));
      expect(await screen.findByText('Available from: choose today or a later date')).toBeInTheDocument();
      expect(patched).toBe(false);

      fireEvent.change(from, { target: { value: today } });
      await userEvent.click(screen.getByRole('button', { name: 'Save work availability' }));
      await waitFor(() => expect(patched).toBe(true));
      expect(screen.queryByText('Available from: choose today or a later date')).toBeNull();
    });

    const testPlan = {
      planId: 'pl1',
      code: 'PRO_TEST',
      name: 'Test plan',
      feePaise: 100,
      gstRateBp: 0,
      taxPaise: 0,
      totalPaise: 100,
      maxWorkers: null,
      mandatoryDocTypeCodes: ['PHOTO'],
      offlinePaymentAllowed: false,
      gstinRequired: false,
      refundPolicy: { onRejection: 'FULL' },
    };
    const useRegistrationState = (paymentStatus: 'UNPAID' | 'PAID', missingPhoto: boolean) =>
      server.use(
        mswHttp.get(`${base}/registrations/me`, () =>
          ok({
            id: 'r1',
            providerType: 'PROFESSIONAL',
            providerId: 'p1',
            providerName: 'Asha Kumar',
            providerStatus: 'DRAFT',
            plan: testPlan,
            payment: {
              status: paymentStatus,
              totalPaise: 100,
              paidPaise: paymentStatus === 'PAID' ? 100 : 0,
              refundedPaise: 0,
            },
            verification: { status: 'NOT_SUBMITTED', checklist: [], decisions: [] },
            createdAt: '2026-11-01T00:00:00.000Z',
          }),
        ),
        mswHttp.get(`${base}/registrations/me/readiness`, () =>
          ok({
            planSelected: true,
            missingProfile: [],
            missingDocuments: missingPhoto ? [{ code: 'PHOTO', name: 'Profile photo' }] : [],
            requiredDocuments: [{ code: 'PHOTO', name: 'Profile photo' }],
            paymentRequired: true,
            canSubmit: !missingPhoto,
          }),
        ),
      );

    it('lets the fee be paid first and keeps Submit disabled, saying what is missing', async () => {
      me = user('PROFESSIONAL');
      useProfessional('DRAFT', []);
      useRegistrationState('UNPAID', true);
      renderAt('/provider/onboarding');
      const pay = await screen.findByRole('button', { name: /^Pay ₹1(\.00)?$/ }, slow);
      expect(pay).toBeEnabled();
      screen.getAllByRole('button', { name: 'Submit Application' }).forEach((b) => expect(b).toBeDisabled());
      // Only the summary panel has a Submit button; it lists what is left, open by default.
      expect(screen.getAllByRole('button', { name: 'Submit Application' })).toHaveLength(1);
      expect(screen.getByText(/items left to complete/)).toBeVisible();
      expect(screen.getAllByText(/Upload Profile photo/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Pay the registration fee/).length).toBeGreaterThan(0);
    });

    it('enables Submit Application once the fee is paid and everything is complete', async () => {
      me = user('PROFESSIONAL');
      useProfessional('DRAFT', []);
      useRegistrationState('PAID', false);
      renderAt('/provider/onboarding');
      await screen.findByText(/Registration fee paid/, undefined, slow);
      expect(screen.queryByRole('button', { name: /^Pay ₹/ })).toBeNull();
      const submits = screen.getAllByRole('button', { name: 'Submit Application' });
      expect(submits.length).toBeGreaterThan(0);
      submits.forEach((b) => expect(b).toBeEnabled());
      expect(screen.queryByText(/left to complete/)).toBeNull();
    });

    it('opens the dashboard as soon as the application is submitted', async () => {
      me = user('PROFESSIONAL');
      server.use(...providerPortalHandlers);
      useProfessional('DRAFT', []);
      useRegistrationState('PAID', false);
      let status = 'DRAFT';
      server.use(
        mswHttp.get(`${base}/professionals/me`, () => ok(professional(status))),
        mswHttp.post(`${base}/registrations/me/submit`, () => {
          status = 'PENDING_VERIFICATION';
          return ok({ id: 'r1' });
        }),
      );
      renderAt('/provider/onboarding');
      await screen.findByText(/Registration fee paid/, undefined, slow);
      await userEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
      expect(await screen.findByText('Hello, Asha', undefined, slow)).toBeInTheDocument();
      expect(await screen.findByText('Asha Kumar', { selector: 'p' })).toBeInTheDocument();
    });

    it('shows the Employee ID once submitted', async () => {
      me = user('PROFESSIONAL');
      useProfessional('PENDING_VERIFICATION', []);
      renderAt('/provider/onboarding');
      expect((await screen.findAllByText('BWE-000042')).length).toBeGreaterThan(0);
    });

    it('does not show the photo card before approval', async () => {
      me = user('PROFESSIONAL');
      useProfessional('PENDING_VERIFICATION', []);
      renderAt('/provider/onboarding');
      expect(await screen.findByText('Registration status')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Add profile photo/ })).not.toBeInTheDocument();
    });
  });

  it('hides the Workers menu from professionals', async () => {
    me = user('PROFESSIONAL');
    server.use(...providerPortalHandlers);
    renderAt('/provider');
    expect(await screen.findAllByRole('link', { name: 'Profile' }, slow)).not.toHaveLength(0);
    expect(screen.queryByRole('link', { name: /Workers/ })).not.toBeInTheDocument();
  });
});

describe('document upload adapter', () => {
  it('turns a rejected scan into an error the upload widget can show', async () => {
    server.use(
      mswHttp.post(`${base}/documents/d1/complete`, () =>
        ok({
          id: 'd1',
          status: 'REJECTED_TYPE',
          rejectionReason: 'The file content does not match an allowed file type.',
        }),
      ),
    );
    const adapter = documentUploadApi({ typeCode: 'PAN_CARD', owner: { type: 'PROFESSIONAL', id: 'p1' } });
    await expect(adapter.complete('d1')).rejects.toThrow('does not match an allowed file type');
  });
});
