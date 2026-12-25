import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CategoryView } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { prefillFromSearch } from '@/routes/public/request-quote';
import { quoteHandoffUrl, toE164India } from '@/components/marketing/home/quote-desk';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const notFound = () =>
  HttpResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, { status: 404 });

const category = (slug: string, name: string, displayOrder: number): CategoryView => ({
  id: slug.padEnd(24, '0').slice(0, 24),
  slug,
  name,
  parentId: null,
  level: 1,
  description: `${name} work`,
  displayOrder,
  isActive: true,
});

const categories = [
  category('electrical', 'Electrical', 1),
  category('hvac', 'HVAC', 2),
  category('carpentry', 'Carpentry', 3),
  category('security', 'Security', 4),
  category('plumbing', 'Plumbing', 5),
];

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => HttpResponse.json({ success: false }, { status: 401 })),
  mswHttp.get(`${base}/public/cms/page`, notFound),
  mswHttp.get(`${base}/public/site`, notFound),
  mswHttp.get(`${base}/public/categories`, () => ok(categories)),
  mswHttp.get(`${base}/public/skills`, () => ok([])),
  mswHttp.get(`${base}/public/geo/states`, () => ok([])),
  mswHttp.get(`${base}/public/ads/:placementId`, () => ok({ ads: [] })),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  localStorage.clear();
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

const heading = () =>
  screen.findByRole(
    'heading',
    { level: 1, name: 'On-Demand Technical Manpower & Field Services Across India' },
    { timeout: 5000 },
  );

describe('home page (BijliWala360 design)', () => {
  it('shows the hero photo saved in Site content and keeps the original for the rest', async () => {
    const photo = `/api/v1/public/cms/media/${'a'.repeat(24)}`;
    server.use(
      mswHttp.get(`${base}/public/site-content/home`, () =>
        ok({
          key: 'home',
          data: { seo: { keywords: 'hire electrician, HVAC crew' }, heroSlides: { electrical: { photo } } },
          version: 1,
        }),
      ),
    );
    const router = renderAt('/');
    await heading();
    await waitFor(() => expect(document.querySelector(`img[src="${photo}"]`)).not.toBeNull());
    expect(document.querySelector('img[src="/images/hero/hvac-technician.webp"]')).not.toBeNull();
    const keywords = () => document.querySelector<HTMLMetaElement>('meta[name="keywords"]')?.content;
    expect(keywords()).toBe('hire electrician, HVAC crew');
    // Another page does not inherit them.
    await act(() => router.navigate('/about'));
    await waitFor(() => expect(document.title).toContain('About'));
    expect(keywords()).toBeUndefined();
  });

  it('renders the hero and four live categories in the services carousel', async () => {
    renderAt('/');
    expect(await heading()).toBeInTheDocument();
    const services = document.getElementById('services')!;
    await within(services).findByRole('link', { name: 'Electrical' });
    expect(within(services).getAllByRole('article')).toHaveLength(4);
    expect(within(services).queryByRole('link', { name: 'Plumbing' })).toBeNull();

    await userEvent.click(within(services).getByRole('button', { name: 'Next services' }));
    expect(within(services).getByRole('link', { name: 'Plumbing' })).toHaveAttribute(
      'href',
      '/services/plumbing',
    );
    expect(within(services).queryByRole('link', { name: 'Electrical' })).toBeNull();

    await userEvent.click(within(services).getByRole('button', { name: /View All Services/ }));
    expect(within(services).getAllByRole('article')).toHaveLength(5);
  });

  it('filters the catalogue by the header search term', async () => {
    renderAt('/?q=hv#services');
    await heading();
    const services = document.getElementById('services')!;
    await within(services).findByRole('link', { name: 'HVAC' });
    expect(within(services).getAllByRole('article')).toHaveLength(1);
  });

  it('updates the budget planner and attaches the estimate to the quote desk', async () => {
    renderAt('/');
    await heading();
    expect(screen.getByTestId('planner-subtotal')).toHaveTextContent('₹22,800');
    fireEvent.change(screen.getByLabelText('Number of People:'), { target: { value: '3' } });
    expect(screen.getByTestId('planner-subtotal')).toHaveTextContent('₹34,200');

    await userEvent.click(screen.getByRole('button', { name: 'Use in Quote Request →' }));
    expect(screen.getByLabelText('Estimated Headcount')).toHaveValue(3);
    expect(screen.getByLabelText('Scope, Shift Timings & Duration')).toHaveValue(
      '3 people × 12 days × ₹950/day (Electrician / Electrical) · Indicative subtotal ₹34,200 (excl. GST).',
    );
  });

  it('hands the quote desk over to the full request form with the details filled in', async () => {
    const router = renderAt('/');
    await heading();
    const form = screen.getByRole('form', { name: 'Quotation request' });
    await within(form).findByRole('option', { name: 'HVAC' });
    await userEvent.type(within(form).getByLabelText('Full Name *'), 'Asha Rao');
    await userEvent.type(within(form).getByLabelText('Company / Organization'), 'Rao Facilities');
    await userEvent.type(within(form).getByLabelText('Phone / WhatsApp *'), '98765 43210');
    await userEvent.type(within(form).getByLabelText('Work Email *'), 'asha@rao.in');
    await userEvent.selectOptions(within(form).getByLabelText('Primary Trade'), 'hvac');
    await userEvent.click(within(form).getByRole('button', { name: 'Submit Quotation Request' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/request-a-quote'));
    const params = new URLSearchParams(router.state.location.search);
    expect(params.get('name')).toBe('Asha Rao');
    expect(params.get('mobile')).toBe('+919876543210');
    expect(params.get('trade')).toBe('hvac');
    expect(params.get('city')).toBe('Mumbai, MH (400001)');
    expect(params.get('headcount')).toBe('2');
  });

  it('sends site manpower hiring to the builder / contractor sign-in, and keeps the quote for visits', async () => {
    const router = renderAt('/');
    await heading();
    const booking = screen.getByRole('group', { name: 'Booking type' });
    expect(within(booking).getByRole('button', { name: 'Hire Site Manpower' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('button', { name: /Get Instant Quotation/ })).not.toBeInTheDocument();

    await userEvent.click(within(booking).getByRole('button', { name: 'On-Demand Service Visit' }));
    expect(screen.getByRole('button', { name: /Get Instant Quotation/ })).toBeInTheDocument();

    await userEvent.click(within(booking).getByRole('button', { name: 'Hire Site Manpower' }));
    await userEvent.clear(screen.getByLabelText('City or PIN Code')); // an empty city does not block sign-in
    const form = screen.getByLabelText('Select Trade / Skill').closest('form')!;
    await userEvent.click(within(form).getByRole('button', { name: 'Sign In to hire site manpower' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login/builder-contractor'));
  });

  it('invites brands to advertise where the locations directory used to be', async () => {
    renderAt('/');
    await heading();
    const banner = screen.getByRole('region', {
      name: 'Promote Your Electrical Goods, Tools & Safety Gear to Active Buyers',
    });
    expect(within(banner).getByRole('link', { name: 'Explore Ad Packages' })).toHaveAttribute(
      'href',
      '/advertise#packages',
    );
    expect(within(banner).getByRole('link', { name: 'Register as Advertiser' })).toHaveAttribute(
      'href',
      '/login/advertiser?mode=register',
    );
    expect(screen.queryByText(/Operating Across 36 States/)).not.toBeInTheDocument();
  });

  it('lists every portal under Sign In', async () => {
    renderAt('/');
    await heading();
    await userEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    const menu = document.getElementById('portal-menu')!;
    expect(within(menu).getByRole('link', { name: /Builder \/ Contractor/ })).toHaveAttribute(
      'href',
      '/login/builder-contractor',
    );
    expect(within(menu).getByRole('link', { name: /Professional Technician/ })).toHaveAttribute(
      'href',
      '/login/technician',
    );
    expect(within(menu).queryByRole('link', { name: /Business \/ Company/ })).toBeNull();
    expect(within(menu).getByRole('link', { name: /Advertiser/ })).toHaveAttribute(
      'href',
      '/login/advertiser',
    );
    expect(within(menu).getByRole('link', { name: /Staff & Operations Portal/ })).toHaveAttribute(
      'href',
      '/admin/login',
    );
  });

  it('changes the active city from the picker', async () => {
    renderAt('/');
    await heading();
    await userEvent.click(screen.getByRole('button', { name: /^Location: Mumbai/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Pune, MH (411001)' }));
    expect(screen.getByRole('button', { name: /^Location: Pune/ })).toBeInTheDocument();
    expect(screen.getByLabelText('City or PIN Code')).toHaveValue('Pune, MH (411001)');
  });
});

describe('quote handoff helpers', () => {
  it('normalises Indian mobile numbers', () => {
    expect(toE164India('+91 98765 43210')).toBe('+919876543210');
    expect(toE164India('09876543210')).toBe('+919876543210');
    expect(toE164India('919876543210')).toBe('+919876543210');
  });

  it('round-trips through the request form prefill and drops invalid values', () => {
    const url = quoteHandoffUrl({
      name: 'Asha Rao',
      company: 'R',
      mobile: '12345',
      email: 'not-an-email',
      trade: 'electrical',
      city: 'Pune',
      headcount: 4,
      notes: 'Two shifts from Monday',
    });
    const prefill = prefillFromSearch(new URL(url, 'http://x').searchParams);
    expect(prefill).toEqual({
      categorySlug: 'electrical',
      headcount: 4,
      description: 'Two shifts from Monday',
      lead: { name: 'Asha Rao', city: 'Pune' },
    });
  });
});

describe('about page (BijliWala360 design)', () => {
  it('renders the coded About page, even when a CMS page exists at /about', async () => {
    server.use(
      mswHttp.get(`${base}/public/cms/page`, () =>
        ok({ slug: 'about', path: '/about', type: 'STATIC', title: 'CMS about', seo: {}, blocks: [] }),
      ),
    );
    renderAt('/about');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'About BijliWala360' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How we work' })).toBeInTheDocument();
    expect(screen.getByText('Verification first')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Hire Skilled Manpower/ })).toHaveAttribute(
      'href',
      '/request-a-quote',
    );
    expect(screen.getByRole('link', { name: /Register as technician/ })).toHaveAttribute(
      'href',
      '/login/technician',
    );
    expect(screen.queryByText(/vendor/i)).toBeNull();
    await waitFor(() => expect(document.title).toContain('About BijliWala360'));
  });

  it('is linked from the footer', async () => {
    renderAt('/');
    const footer = await screen.findByRole('navigation', { name: 'Footer' }, { timeout: 5000 });
    expect(within(footer).getByRole('link', { name: 'About Us' })).toHaveAttribute('href', '/about');
  });
});

describe('how it works page (BijliWala360 design)', () => {
  it('switches between the client and technician workflows and opens FAQs', async () => {
    renderAt('/how-it-works');
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'How BijliWala360 Deploys Verified Manpower & Field Teams' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Four Stages from Site Requirement to GST Invoice' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '2. Technicians & Professionals' }));
    expect(
      screen.getByRole('heading', { name: 'Four Stages from Onboarding to Shift Payouts' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2. Technicians & Professionals' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const faq = screen.getByRole('button', { name: 'Do you support GST-compliant billing across states?' });
    await userEvent.click(faq);
    expect(faq).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByText(/vendor/i)).toBeNull();
  });

  it('is linked from the footer', async () => {
    renderAt('/');
    const footer = await screen.findByRole('navigation', { name: 'Footer' }, { timeout: 5000 });
    expect(within(footer).getByRole('link', { name: 'How It Works' })).toHaveAttribute(
      'href',
      '/how-it-works',
    );
  });
});

describe('footer social links', () => {
  const site = {
    contact: {},
    seo: {},
    header: [],
    footer: [],
    footerLegal: [],
    appLinks: { appStore: '', playStore: '' },
  };

  it("shows the design's four social icons until real links are saved", async () => {
    server.use(mswHttp.get(`${base}/public/site`, () => ok({ ...site, social: [] })));
    renderAt('/');
    for (const name of ['Facebook', 'Twitter', 'Instagram', 'LinkedIn']) {
      expect(await screen.findByRole('link', { name }, { timeout: 5000 })).toHaveAttribute(
        'target',
        '_blank',
      );
    }
  });

  it('uses the links saved in settings instead', async () => {
    const social = [{ label: 'Instagram', href: 'https://instagram.com/bijliwala360' }];
    server.use(mswHttp.get(`${base}/public/site`, () => ok({ ...site, social })));
    renderAt('/');
    expect(await screen.findByRole('link', { name: 'Instagram' }, { timeout: 5000 })).toHaveAttribute(
      'href',
      'https://instagram.com/bijliwala360',
    );
    expect(screen.queryByRole('link', { name: 'Facebook' })).toBeNull();
  });
});

describe('footer app buttons and long columns', () => {
  const services = Array.from({ length: 8 }, (_, i) => ({ label: `Service ${i + 1}`, href: `/s${i + 1}` }));
  const site = (appLinks: { appStore: string; playStore: string }) => ({
    contact: {},
    seo: {},
    header: [],
    social: [],
    appLinks,
    footer: [
      { label: 'Services & Info', href: '/services', children: services },
      { label: 'Portals', href: '/login', children: [{ label: 'Sign in', href: '/login' }] },
    ],
    footerLegal: [],
  });

  it('shows both app buttons, linking the saved store pages, and splits a long column in two', async () => {
    const play = 'https://play.google.com/store/apps/details?id=x';
    server.use(mswHttp.get(`${base}/public/site`, () => ok(site({ appStore: '', playStore: play }))));
    renderAt('/');
    expect(
      await screen.findByRole('link', { name: 'Download on Google Play' }, { timeout: 5000 }),
    ).toHaveAttribute('href', play);
    expect(screen.queryByRole('link', { name: 'Download on App Store' })).toBeNull();
    expect(screen.getByText('(coming soon)')).toBeInTheDocument();
    expect(screen.getByText('App Store')).toBeInTheDocument();

    const footer = screen.getByRole('navigation', { name: 'Footer' });
    const lists = within(footer).getAllByRole('list');
    expect(lists[0]).toHaveClass('grid-cols-2');
    expect(lists[1]).not.toHaveClass('grid-cols-2');
  });
});

describe('contact page (BijliWala360 design)', () => {
  const site = {
    contact: {
      phone: '+91 20 1234 5678',
      email: 'help@example.test',
      whatsapp: '+91 90000 11111',
      address: 'Pune, Maharashtra',
      hours: 'Mon–Sat, 9:00–19:00 IST',
    },
    social: [],
    seo: {},
    header: [],
    footer: [],
    footerLegal: [],
  };

  it('shows the site contact details and hands a quote request to the quotation form', async () => {
    server.use(mswHttp.get(`${base}/public/site`, () => ok(site)));
    const router = renderAt('/contact');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Contact us' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /help@example\.test/ })).toHaveAttribute(
      'href',
      'mailto:help@example.test',
    );
    expect(screen.getByRole('link', { name: /WhatsApp/ })).toHaveAttribute(
      'href',
      'https://wa.me/919000011111',
    );
    expect(screen.queryByRole('option', { name: /vendor/i })).toBeNull();

    const form = screen.getByRole('form', { name: 'Contact form' });
    await userEvent.type(within(form).getByLabelText('Full Name *'), 'Asha Rao');
    await userEvent.type(within(form).getByLabelText('Mobile Number *'), '12345');
    await userEvent.type(within(form).getByLabelText('Email Address *'), 'asha@example.test');
    await userEvent.type(within(form).getByLabelText('City / Site Location *'), 'Pune');
    await userEvent.selectOptions(within(form).getByLabelText('Trade'), 'hvac');
    await userEvent.type(within(form).getByLabelText('Headcount'), '6');
    await userEvent.type(within(form).getByLabelText('Message / Requirement *'), 'Chiller maintenance');
    await userEvent.click(within(form).getByRole('button', { name: 'Continue to quotation' }));
    expect(screen.getByText('Enter a valid 10-digit Indian mobile number.')).toBeInTheDocument();

    const mobile = within(form).getByLabelText('Mobile Number *');
    await userEvent.clear(mobile);
    await userEvent.type(mobile, '98765 43210');
    await userEvent.click(within(form).getByRole('button', { name: 'Continue to quotation' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/request-a-quote'));
    const params = new URLSearchParams(router.state.location.search);
    expect(Object.fromEntries(params)).toMatchObject({
      name: 'Asha Rao',
      mobile: '+919876543210',
      email: 'asha@example.test',
      trade: 'hvac',
      city: 'Pune',
      headcount: '6',
      notes: 'Chiller maintenance',
    });
  });

  it('hides the quotation fields for other enquiry types', async () => {
    renderAt('/contact');
    const type = await screen.findByLabelText('Inquiry Type *', {}, { timeout: 5000 });
    await userEvent.selectOptions(type, 'ADVERTISING');
    expect(screen.queryByLabelText('Trade')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send message' })).toBeInTheDocument();
  });

  it('is linked from the footer', async () => {
    renderAt('/');
    const footer = await screen.findByRole('navigation', { name: 'Footer' }, { timeout: 5000 });
    expect(within(footer).getByRole('link', { name: 'Contact Us' })).toHaveAttribute('href', '/contact');
  });
});

describe('services page (BijliWala360 design)', () => {
  it('lists every live service, filters by tab and search, and opens the enquiry page', async () => {
    const router = renderAt('/services');
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Technical Trades & On-Site Manpower Services' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    const catalogue = document.getElementById('catalogue')!;
    // All five live categories, not just four.
    expect(await within(catalogue).findAllByRole('article')).toHaveLength(5);
    expect(within(catalogue).getByRole('link', { name: 'Plumbing' })).toHaveAttribute(
      'href',
      '/services/plumbing',
    );

    await userEvent.click(within(catalogue).getByRole('button', { name: 'HVAC' }));
    expect(within(catalogue).getAllByRole('article')).toHaveLength(1);
    await userEvent.click(within(catalogue).getByRole('button', { name: 'All Services' }));
    await userEvent.type(screen.getByLabelText('Search Trade or Scope'), 'VRF');
    expect(within(catalogue).getAllByRole('article')).toHaveLength(1);
    expect(within(catalogue).getByRole('link', { name: 'HVAC' })).toBeInTheDocument();
    expect(screen.queryByText(/vendor/i)).toBeNull();
    expect(screen.queryByRole('form', { name: 'Service enquiry' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Request a quote for HVAC' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/service-enquiry'));
    expect(router.state.location.search).toBe('?trade=hvac');
  });

  it('opens the service enquiry on its own page and hands it to the quotation form', async () => {
    const router = renderAt('/service-enquiry?trade=hvac');
    const form = await screen.findByRole('form', { name: 'Service enquiry' }, { timeout: 5000 });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Request a Quote for Your Site' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(within(form).getByLabelText('Trade / Service *')).toHaveValue('hvac'));
    await userEvent.type(within(form).getByLabelText('Company / Full Name *'), 'Metro Sites');
    await userEvent.type(within(form).getByLabelText('Mobile Number (+91) *'), '9876543210');
    await userEvent.click(within(form).getByRole('button', { name: /Continue to Quotation/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/request-a-quote'));
    expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toMatchObject({
      name: 'Metro Sites',
      mobile: '+919876543210',
      trade: 'hvac',
      headcount: '2',
    });
  });

  it('is linked from the footer', async () => {
    renderAt('/');
    const footer = await screen.findByRole('navigation', { name: 'Footer' }, { timeout: 5000 });
    expect(within(footer).getByRole('link', { name: 'Services & Trades' })).toHaveAttribute(
      'href',
      '/services',
    );
  });
});

describe('electrical services page (BijliWala360 design)', () => {
  it('opens from the Services menu, filters roles and sends Hire to the Hire manpower page', async () => {
    const router = renderAt('/');
    const nav = await screen.findByRole('navigation', { name: 'Main' }, { timeout: 5000 });
    const electrical = within(nav).getByRole('link', { name: 'Electrical', hidden: true });
    await act(async () => {
      await router.navigate(electrical.getAttribute('href')!);
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Electrical services' }, { timeout: 5000 }),
    ).toBeInTheDocument();

    const roles = document.getElementById('roles-we-supply')!;
    expect(within(roles).getAllByRole('article')).toHaveLength(6);
    await userEvent.click(within(roles).getByRole('button', { name: 'Wiring & Panels' }));
    expect(within(roles).getAllByRole('article')).toHaveLength(3);

    expect(screen.queryByRole('form')).toBeNull();

    await userEvent.click(within(roles).getByRole('button', { name: 'Hire Panel technician →' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/hire-manpower'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Hire technical manpower' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Before you ask' })).toBeInTheDocument();
    const form = screen.getByRole('form', { name: 'Share your requirement' });
    await waitFor(() => expect(within(form).getByLabelText('Trade / Service *')).toHaveValue('electrical'));
    expect(within(form).getByLabelText('Requirement Details & Start Date')).toHaveValue(
      'Role: Panel technician\n',
    );
    await userEvent.type(within(form).getByLabelText('Your Name / Company *'), 'Bharat Infra');
    await userEvent.type(within(form).getByLabelText('Mobile / WhatsApp (+91) *'), '9876543210');
    await userEvent.selectOptions(within(form).getByLabelText('Shift *'), 'Night Shift');
    await userEvent.click(within(form).getByRole('button', { name: 'Send Requirement' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/request-a-quote'));
    const params = Object.fromEntries(new URLSearchParams(router.state.location.search));
    expect(params).toMatchObject({
      name: 'Bharat Infra',
      mobile: '+919876543210',
      trade: 'electrical',
      headcount: '4',
    });
    expect(params.notes).toBe('Shift: Night Shift\nDuration: Monthly\nRole: Panel technician');
  });

  it('is also shown at /services/electrical', async () => {
    renderAt('/services/electrical');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Electrical services' }, { timeout: 5000 }),
    ).toBeInTheDocument();
  });
});

describe('services menu', () => {
  it('lists the current services and no longer lists Carpentry, Plumbing or Housekeeping', async () => {
    renderAt('/');
    const nav = await screen.findByRole('navigation', { name: 'Main' }, { timeout: 5000 });
    for (const name of [
      'Electrical',
      'HVAC',
      'Security',
      'Civil & Mechanical',
      'Technical Manpower',
      'Industrial Manpower',
    ]) {
      expect(within(nav).getByRole('link', { name, hidden: true })).toBeInTheDocument();
    }
    for (const name of ['Carpentry', 'Plumbing', 'Housekeeping']) {
      expect(within(nav).queryByRole('link', { name, hidden: true })).toBeNull();
    }
  });
});

describe('technical manpower page (BijliWala360 design)', () => {
  it('opens from the Services menu, filters roles and sends Hire now to the Hire manpower page', async () => {
    const router = renderAt('/');
    const nav = await screen.findByRole('navigation', { name: 'Main' }, { timeout: 5000 });
    const link = within(nav).getByRole('link', { name: 'Technical Manpower', hidden: true });
    expect(link).toHaveAttribute('href', '/technical-manpower');
    await act(async () => {
      await router.navigate('/technical-manpower');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Technical manpower' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Roles we supply' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How it works' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Share your requirement' })).toBeNull();

    const roleLinks = () => screen.getAllByRole('link', { name: /^Hire (?!now)/ });
    expect(roleLinks()).toHaveLength(6);
    expect(screen.queryByText(/Request a Quote/i)).toBeNull();
    expect(screen.getAllByRole('link', { name: /^Hire now/ })[0]).toHaveAttribute('href', '/hire-manpower');
    await userEvent.click(screen.getByRole('button', { name: 'BMS & Engineering' }));
    expect(roleLinks()).toHaveLength(3);
    await userEvent.click(screen.getByRole('button', { name: 'All Roles (6)' }));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search roles' }), 'water');
    expect(roleLinks()).toHaveLength(1);

    await userEvent.click(screen.getByRole('link', { name: 'Hire STP / WTP Operator' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/hire-manpower'));
    const form = await screen.findByRole('form', { name: 'Share your requirement' }, { timeout: 5000 });
    expect(within(form).getByLabelText('Requirement Details & Start Date')).toHaveValue(
      'Role: STP / WTP Operator\n',
    );
  });
});

describe('industrial manpower page (BijliWala360 design)', () => {
  it('opens from the Services menu, filters roles and sends Hire now to the Hire manpower page', async () => {
    const router = renderAt('/');
    const nav = await screen.findByRole('navigation', { name: 'Main' }, { timeout: 5000 });
    const link = within(nav).getByRole('link', { name: 'Industrial Manpower', hidden: true });
    expect(link).toHaveAttribute('href', '/industrial-manpower');
    await act(async () => {
      await router.navigate('/industrial-manpower');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Industrial manpower' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    const roleLinks = () => screen.getAllByRole('link', { name: /^Hire (?!now)/ });
    expect(roleLinks()).toHaveLength(6);
    await userEvent.click(screen.getByRole('button', { name: 'Warehouse & Dispatch' }));
    expect(roleLinks()).toHaveLength(3);
    await userEvent.click(screen.getByRole('link', { name: 'Hire Forklift & MHE Operator' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/hire-manpower'));
    const params = new URLSearchParams(router.state.location.search);
    expect(params.get('role')).toBe('Forklift & MHE Operator');
  });
});

describe('civil & mechanical services page (BijliWala360 design)', () => {
  it('opens from the Services menu and sends a role to the Hire manpower page', async () => {
    const router = renderAt('/');
    const nav = await screen.findByRole('navigation', { name: 'Main' }, { timeout: 5000 });
    const link = within(nav).getByRole('link', { name: 'Civil & Mechanical', hidden: true });
    expect(link).toHaveAttribute('href', '/civil-mechanical-services');
    await act(async () => {
      await router.navigate('/civil-mechanical-services');
    });
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Civil & mechanical services' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    const roleLinks = () => screen.getAllByRole('link', { name: /^Hire (?!now)/ });
    expect(roleLinks()).toHaveLength(6);
    await userEvent.click(screen.getByRole('button', { name: 'Mechanical & Welding' }));
    expect(roleLinks()).toHaveLength(3);
    await userEvent.click(screen.getByRole('link', { name: 'Hire Certified Welder (ARC / MIG / TIG)' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/hire-manpower'));
    expect(new URLSearchParams(router.state.location.search).get('role')).toBe(
      'Certified Welder (ARC / MIG / TIG)',
    );
  });
});

describe('security services page (BijliWala360 design)', () => {
  it('opens from the Services menu and sends a role to the Hire manpower page', async () => {
    const router = renderAt('/');
    const nav = await screen.findByRole('navigation', { name: 'Main' }, { timeout: 5000 });
    const link = within(nav).getByRole('link', { name: 'Security', hidden: true });
    expect(link).toHaveAttribute('href', '/services/security');
    await act(async () => {
      await router.navigate('/services/security');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Security services' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    const roleLinks = () => screen.getAllByRole('link', { name: /^Hire (?!now)/ });
    expect(roleLinks()).toHaveLength(6);
    await userEvent.click(screen.getByRole('button', { name: 'Monitoring & Command' }));
    expect(roleLinks()).toHaveLength(3);
    await userEvent.click(screen.getByRole('link', { name: 'Hire CCTV & Control Room Operator' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/hire-manpower'));
    const params = new URLSearchParams(router.state.location.search);
    expect(params.get('role')).toBe('CCTV & Control Room Operator');
    expect(params.get('trade')).toBe('security');
  });
});

describe('HVAC services page (BijliWala360 design)', () => {
  it('opens from the Services menu and sends a role to the Hire manpower page', async () => {
    const router = renderAt('/');
    const nav = await screen.findByRole('navigation', { name: 'Main' }, { timeout: 5000 });
    const link = within(nav).getByRole('link', { name: 'HVAC', hidden: true });
    expect(link).toHaveAttribute('href', '/services/hvac');
    await act(async () => {
      await router.navigate('/services/hvac');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'HVAC services' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    const roleLinks = () => screen.getAllByRole('link', { name: /^Hire (?!now)/ });
    expect(roleLinks()).toHaveLength(6);
    await userEvent.click(screen.getByRole('button', { name: 'Maintenance & Plant Ops' }));
    expect(roleLinks()).toHaveLength(3);
    await userEvent.click(screen.getByRole('link', { name: 'Hire Chiller Operator' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/hire-manpower'));
    const params = new URLSearchParams(router.state.location.search);
    expect(params.get('role')).toBe('Chiller Operator');
    expect(params.get('trade')).toBe('hvac');
  });
});

describe('industries page (BijliWala360 design)', () => {
  it('is linked from the footer, filters industries and opens the service enquiry page', async () => {
    const router = renderAt('/');
    const footer = await screen.findByRole('navigation', { name: 'Footer' }, { timeout: 5000 });
    expect(within(footer).getByRole('link', { name: 'Industries' })).toHaveAttribute('href', '/industries');
    await act(async () => {
      await router.navigate('/industries');
    });
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Industries & On-Site Environments' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();

    const grid = document.getElementById('industries-grid')!;
    expect(within(grid).getAllByRole('article')).toHaveLength(6);
    await userEvent.click(within(grid).getByRole('button', { name: 'Industrial & Construction' }));
    expect(within(grid).getAllByRole('article')).toHaveLength(2);
    await userEvent.click(within(grid).getByRole('button', { name: /All Industries/ }));
    await userEvent.type(screen.getByLabelText('Filter by Sector or Trade'), 'hospital');
    expect(within(grid).getAllByRole('article')).toHaveLength(1);
    expect(screen.queryByText(/vendor/i)).toBeNull();

    expect(screen.queryByRole('form')).toBeNull();

    await userEvent.click(
      within(grid).getByRole('button', { name: 'Request a quote for Hospitality & Real Estate' }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/service-enquiry'));
    const form = await screen.findByRole('form', { name: 'Service enquiry' }, { timeout: 5000 });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Need Technical Manpower for Your Industry?' }),
    ).toBeInTheDocument();
    expect(within(form).queryByLabelText('Trade / Service *')).toBeNull();
    expect(within(form).getByLabelText('Industry Sector *')).toHaveValue('hospitality');
    expect(within(form).getByLabelText('Estimated Headcount')).toHaveValue(4);
    await userEvent.type(within(form).getByLabelText('Company / Full Name *'), 'Western Facilities');
    await userEvent.type(within(form).getByLabelText('Mobile Number (+91) *'), '9876543210');
    await userEvent.click(within(form).getByRole('button', { name: 'Submit Industry Quote Request' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/request-a-quote'));
    const params = Object.fromEntries(new URLSearchParams(router.state.location.search));
    expect(params).toMatchObject({ name: 'Western Facilities', mobile: '+919876543210', headcount: '4' });
    expect(params.trade).toBeUndefined();
    expect(params.notes).toBe('Industry: Hospitality & Residential Communities');
  });
});

describe('advertise page (BijliWala360 design)', () => {
  it('is linked from the footer and shows the preview, live packages and campaign inquiry', async () => {
    server.use(
      mswHttp.get(`${base}/public/advertising/packages`, () =>
        ok([
          {
            id: 'p1',
            name: 'Home spotlight',
            description: 'Top of the home page',
            pricingModel: 'PER_DAY',
            pricePaise: 150000,
            gstRateBp: 1800,
            placementIds: ['AD_HOME_TOP'],
            minBudgetPaise: null,
            exclusive: false,
          },
        ]),
      ),
    );
    const router = renderAt('/');
    const footer = await screen.findByRole('navigation', { name: 'Footer' }, { timeout: 5000 });
    expect(within(footer).getByRole('link', { name: 'Advertise' })).toHaveAttribute('href', '/advertise');
    await act(async () => {
      await router.navigate('/advertise');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Advertise on BijliWala360' }, { timeout: 5000 }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'In-Feed Card' }));
    expect(
      screen.getByText('Commercial HVAC Chillers, VRF Systems & Annual Maintenance'),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Home spotlight' })).toBeInTheDocument();
    expect(screen.queryByText(/vendor/i)).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Select Regional Placement →' }));
    const form = screen.getByRole('form', { name: 'Campaign inquiry' });
    expect(within(form).getByLabelText('Preferred Placement *')).toHaveValue('City & Industry Takeovers');
    expect(screen.getAllByRole('link', { name: /advertiser account|Start advertising/ })[0]).toHaveAttribute(
      'href',
      '/login?as=ADVERTISER',
    );
  });
});

describe('locations page (BijliWala360 design)', () => {
  it('is linked from the footer, filters cities, sets the active hub and links to quotes', async () => {
    const router = renderAt('/');
    const footer = await screen.findByRole('navigation', { name: 'Footer' }, { timeout: 5000 });
    expect(screen.getByText(/All rights reserved\. Powered by DDLP Private Limited/)).toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'Locations & City Hubs' })).toHaveAttribute(
      'href',
      '/locations',
    );
    await act(async () => {
      await router.navigate('/locations');
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Where we work' }, { timeout: 5000 }),
    ).toBeInTheDocument();

    const grid = document.getElementById('cities-section')!;
    expect(within(grid).getAllByRole('article')).toHaveLength(6);
    expect(within(grid).getByRole('link', { name: 'View Pune →' })).toHaveAttribute(
      'href',
      '/locations/pune',
    );
    expect(within(grid).getByRole('link', { name: 'Request a quote in New Delhi' })).toHaveAttribute(
      'href',
      '/request-a-quote?city=New+Delhi',
    );

    await userEvent.click(within(grid).getByRole('button', { name: 'Set Pune as active hub' }));
    expect(screen.getAllByText('Pune, MH (411001)').length).toBeGreaterThan(0);

    await userEvent.type(screen.getByLabelText('Find a City or Corridor'), 'gurugram');
    expect(within(grid).getAllByRole('article')).toHaveLength(1);
    await userEvent.clear(screen.getByLabelText('Find a City or Corridor'));
    await userEvent.type(screen.getByLabelText('Find a City or Corridor'), 'nowhere');
    expect(within(grid).queryAllByRole('article')).toHaveLength(0);
    expect(within(grid).getByText('No matching city or corridor found.')).toBeInTheDocument();
    expect(screen.queryByText(/vendor/i)).toBeNull();
  });
});

describe('refund policy page (BijliWala360 design)', () => {
  it('shows the live registration fee and the refund rules', async () => {
    server.use(
      mswHttp.get(`${base}/public/registration-plans`, () =>
        HttpResponse.json({ success: true, data: [{ code: 'PRO', totalPaise: 11800, feePaise: 10000 }] }),
      ),
    );
    renderAt('/refund-policy');
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Refund & Cancellation Policy' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(await screen.findByText('₹118.00 Fee')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Eligible for 100% Refund' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Non-Refundable Scenarios' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Back to Registration' })).toHaveAttribute(
      'href',
      '/provider/onboarding',
    );
    expect(screen.getByRole('link', { name: 'Contact Billing Support' })).toHaveAttribute('href', '/contact');
  });
});

describe('terms and conditions page (BijliWala360 design)', () => {
  it('lists the ten sections with an index and the legal contact', async () => {
    renderAt('/terms-and-conditions');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Terms and conditions' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    const index = screen.getByRole('navigation', { name: 'Terms sections' });
    expect(within(index).getAllByRole('link')).toHaveLength(10);
    expect(within(index).getByRole('link', { name: /1\. Using the platform/ })).toHaveAttribute(
      'href',
      '#sec-using-platform',
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'Governing law, jurisdiction & contact details' }),
    ).toBeInTheDocument();
    const privacy = screen.getAllByRole('link', { name: 'Privacy Policy' });
    expect(privacy.length).toBeGreaterThanOrEqual(2);
    privacy.forEach((a) => expect(a).toHaveAttribute('href', '/privacy-policy'));
    expect(screen.getByRole('link', { name: 'Email Us' })).toHaveAttribute(
      'href',
      'mailto:ddlppvtltd@gmail.com',
    );
  });
});

describe('privacy policy page (BijliWala360 design)', () => {
  it('lists the twelve sections, the data categories and the grievance officer', async () => {
    renderAt('/privacy-policy');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Privacy policy' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    const index = screen.getByRole('navigation', { name: 'Privacy policy sections' });
    expect(within(index).getAllByRole('link')).toHaveLength(12);
    expect(within(index).getByRole('link', { name: /12\. Grievance Officer \(India\)/ })).toHaveAttribute(
      'href',
      '#sec-grievance',
    );
    expect(screen.getByText('A. Identity & Contact Information')).toBeInTheDocument();
    expect(screen.getByText('Grievance & Data Protection Officer')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Email Grievance Officer' })).toHaveAttribute(
      'href',
      'mailto:ddlppvtltd@gmail.com',
    );
  });
});
