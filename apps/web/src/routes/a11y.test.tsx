import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { MyPrivacyView, SessionUser } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';
import { providerPortalHandlers } from '@/test/provider-mocks';

/**
 * Phase 11 accessibility audit (WCAG 2.1 AA via axe-core) on representative screens of each
 * portal. jsdom has no layout, so colour contrast is checked in the browser pass instead (see
 * docs/handover/TEST_REPORT.md); every other rule runs here and serious or critical violations fail.
 */
const base = '/api/v1';
const ok = (data: unknown, status = 200) => HttpResponse.json({ success: true, data }, { status });

let me: SessionUser | null = null;
const overview: MyPrivacyView = {
  consents: [
    { source: 'SIGN_UP', code: 'TERMS', version: '2026-11', acceptedAt: '2026-11-20T05:00:00.000Z' },
  ],
  requests: [],
  hasOpenRequest: false,
  grievanceEmail: 'grievance@example.in',
};

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () =>
    me ? ok({ accessToken: 'at', expiresIn: 900 }) : HttpResponse.json({ success: false }, { status: 401 }),
  ),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 2 })),
  mswHttp.get(`${base}/me/privacy`, () => ok(overview)),
  mswHttp.get(`${base}/public/cms/page`, () => HttpResponse.json({ success: false }, { status: 404 })),
  mswHttp.get(`${base}/public/site`, () => HttpResponse.json({ success: false }, { status: 404 })),
  mswHttp.get(`${base}/public/categories`, () =>
    ok([
      {
        id: 'c'.repeat(24),
        slug: 'electrical',
        name: 'Electrical',
        parentId: null,
        level: 1,
        displayOrder: 1,
        isActive: true,
      },
    ]),
  ),
  mswHttp.get(`${base}/public/geo/states`, () => ok([])),
  mswHttp.get(`${base}/public/ads/:placementId`, () => ok({ ads: [] })),
  mswHttp.get(`${base}/admin/privacy-requests`, () =>
    HttpResponse.json({ success: true, data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } }),
  ),
  ...providerPortalHandlers,
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  me = null;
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

async function seriousViolations() {
  const result = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  });
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`);
}

const technician: SessionUser = {
  id: 'u1',
  name: 'Ravi',
  userType: 'PROFESSIONAL',
  roleCodes: [],
  permissions: ['profile.self'],
  scopes: [],
  mfaEnabled: false,
};
const admin: SessionUser = {
  id: 'a1',
  name: 'Admin',
  userType: 'ADMIN',
  roleCodes: ['SUPER_ADMIN'],
  permissions: ['privacy.manage', 'user.read'],
  scopes: [{ type: 'PLATFORM' }],
  mfaEnabled: true,
};

describe('accessibility (axe-core, WCAG 2.1 AA)', () => {
  it('detects a violation (guards against a silent no-op)', async () => {
    render(
      <main>
        <button type="button" />
      </main>,
    );
    expect((await seriousViolations()).join(' | ')).toMatch(/button-name/);
  });

  it('home page (header, hero, carousel, forms, footer)', async () => {
    renderAt('/');
    await screen.findByRole('heading', { level: 1 }, { timeout: 5000 });
    await screen.findAllByRole('link', { name: 'Electrical' });
    expect(await seriousViolations()).toEqual([]);
  });

  it('about page', async () => {
    renderAt('/about');
    await screen.findByRole('heading', { level: 1, name: 'About BijliWala360' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('how it works page', async () => {
    renderAt('/how-it-works');
    await screen.findByRole('heading', { level: 1 }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('contact page', async () => {
    renderAt('/contact');
    await screen.findByRole('form', { name: 'Contact form' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('services page', async () => {
    renderAt('/services');
    await screen.findAllByRole('article', {}, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('service enquiry page', async () => {
    renderAt('/service-enquiry?trade=hvac');
    await screen.findByRole('form', { name: 'Service enquiry' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('electrical services page', async () => {
    renderAt('/electrical-services');
    await screen.findByRole('heading', { level: 1, name: 'Electrical services' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('civil & mechanical services page', async () => {
    renderAt('/civil-mechanical-services');
    await screen.findByRole('heading', { level: 1, name: 'Civil & mechanical services' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('security services page', async () => {
    renderAt('/security-services');
    await screen.findByRole('heading', { level: 1, name: 'Security services' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('HVAC services page', async () => {
    renderAt('/services/hvac');
    await screen.findByRole('heading', { level: 1, name: 'HVAC services' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('industrial manpower page', async () => {
    renderAt('/industrial-manpower');
    await screen.findByRole('heading', { level: 1, name: 'Industrial manpower' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('hire manpower page', async () => {
    renderAt('/hire-manpower');
    await screen.findByRole('form', { name: 'Share your requirement' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('technical manpower page', async () => {
    renderAt('/technical-manpower');
    await screen.findByRole('heading', { level: 1, name: 'Technical manpower' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('industries page', async () => {
    renderAt('/industries');
    await screen.findByRole(
      'heading',
      { level: 1, name: 'Industries & On-Site Environments' },
      { timeout: 5000 },
    );
    expect(await seriousViolations()).toEqual([]);
  });

  it('refund policy page', async () => {
    renderAt('/refund-policy');
    await screen.findByRole('heading', { level: 1, name: 'Refund & Cancellation Policy' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('terms and conditions page', async () => {
    renderAt('/terms-and-conditions');
    await screen.findByRole('heading', { level: 1, name: 'Terms and conditions' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('privacy policy page', async () => {
    renderAt('/privacy-policy');
    await screen.findByRole('heading', { level: 1, name: 'Privacy policy' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('locations page', async () => {
    renderAt('/locations');
    await screen.findByRole('heading', { level: 1, name: 'Where we work' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('service enquiry page — industry and electrical forms', async () => {
    renderAt('/service-enquiry?for=industry&industry=healthcare');
    await screen.findByLabelText('Industry Sector *', {}, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('advertise page', async () => {
    renderAt('/advertise');
    await screen.findByRole('form', { name: 'Campaign inquiry' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('sign-in page', async () => {
    renderAt('/login');
    await screen.findAllByRole('button', {}, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('technician privacy page (mobile layout)', async () => {
    me = technician;
    renderAt('/provider/privacy');
    await screen.findByRole('heading', { name: 'Privacy and my data' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });

  it('admin privacy queue (sidebar, table, filters)', async () => {
    me = admin;
    renderAt('/admin/privacy-requests');
    await screen.findByRole('heading', { name: 'Privacy requests' }, { timeout: 5000 });
    expect(await seriousViolations()).toEqual([]);
  });
});
