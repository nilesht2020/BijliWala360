import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { useState } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { PageTextContent } from '@bijliwala/contracts';
import { PageTextForm } from './page-text-form';

const base = '/api/v1';
let patched: unknown = null;
const media = (id: string, fileName: string) => ({
  id,
  fileName,
  mimeType: 'image/png',
  tags: [],
  status: 'READY',
  url: `${base}/public/cms/media/${id}`,
});
const uploaded = { ...media('a'.repeat(24), 'crew.png'), alt: 'Our crew' };
const older = { ...media('b'.repeat(24), 'older.png'), alt: 'Old crew' };

const server = setupServer(
  mswHttp.get(`${base}/admin/cms/media`, () =>
    HttpResponse.json({ success: true, data: [older], meta: { page: 1, pageSize: 48, total: 1 } }),
  ),
  mswHttp.post(`${base}/admin/cms/media/upload-intent`, () =>
    HttpResponse.json({
      success: true,
      data: {
        media: { ...uploaded, status: 'PENDING_UPLOAD' },
        uploadUrl: `${base}/test-upload`,
        headers: {},
      },
    }),
  ),
  mswHttp.patch(`${base}/admin/cms/media/:id`, async ({ request, params }) => {
    patched = { id: params.id, body: await request.json() };
    return HttpResponse.json({ success: true, data: older });
  }),
  mswHttp.put(`${base}/test-upload`, () => new HttpResponse(null, { status: 200 })),
  mswHttp.post(`${base}/admin/cms/media/:id/complete`, () =>
    HttpResponse.json({ success: true, data: uploaded }),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const defaults: PageTextContent = {
  hero: { photo: '/images/hero/electrical-panel.webp', photoAlt: 'A panel' },
  cards: [
    { title: 'One', img: '/images/industries/commercial.webp' },
    { title: 'Two', img: '/images/industries/healthcare.webp' },
  ],
};

function renderForm() {
  let current = defaults;
  function Harness() {
    const [value, setValue] = useState(defaults);
    current = value;
    return <PageTextForm defaults={defaults} value={value} onChange={setValue} />;
  }
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Harness />
    </QueryClientProvider>,
  );
  return () => current;
}

const field = (name: string, index = 0) =>
  within(screen.getAllByRole('group', { name, hidden: true })[index]!);
const open = (name: string, index = 0) => userEvent.click(field(name, index).getByText('Change image'));

describe('pictures in the page text form', () => {
  it('uses an uploaded picture at once and can go back to the original', async () => {
    const value = renderForm();
    // The description of a picture stays a text field.
    expect(screen.getByLabelText('Photo description (alt text)')).toHaveValue('A panel');
    await open('Photo');
    await userEvent.upload(
      await screen.findByLabelText('Image file'),
      new File(['png'], 'crew.png', { type: 'image/png' }),
    );
    await userEvent.click(screen.getByText('Upload and use'));
    await waitFor(() =>
      expect(value()).toMatchObject({ hero: { photo: uploaded.url, photoAlt: 'Our crew' } }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(field('Photo').getByText('Use original image'));
    expect(value()).toEqual(defaults);
  });

  it('changes the alt text of an uploaded picture', async () => {
    renderForm();
    await open('Photo');
    await userEvent.click(await screen.findByText('Edit alt text'));
    const input = screen.getByLabelText('Alternative text of older.png');
    expect(input).toHaveValue('Old crew');
    await userEvent.clear(input);
    await userEvent.type(input, 'New crew ');
    await userEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(patched).toEqual({ id: older.id, body: { alt: 'New crew' } }));
    await waitFor(() => expect(input).not.toBeInTheDocument());
  });

  it('changes one list entry from Media or the site pictures, without offering another entry’s original', async () => {
    const value = renderForm();
    await open('Image', 1);
    await userEvent.click(await screen.findByText('Use this image'));
    expect(value()).toMatchObject({ cards: [{ title: 'One' }, { title: 'Two', img: older.url }] });
    await open('Image', 1);
    await userEvent.click(screen.getByAltText('Use security guard'));
    expect(value()).toMatchObject({
      cards: [
        { img: '/images/industries/commercial.webp' },
        { title: 'Two', img: '/images/hero/security-guard.webp' },
      ],
    });
    expect(screen.queryByText('Use original image')).not.toBeInTheDocument();
  });

  it('still offers the site pictures to staff who may not use Media', async () => {
    server.use(
      mswHttp.get(`${base}/admin/cms/media`, () =>
        HttpResponse.json(
          { success: false, error: { code: 'FORBIDDEN', message: 'Forbidden' } },
          { status: 403 },
        ),
      ),
    );
    renderForm();
    await open('Photo');
    expect(await screen.findByText(/needs the "manage website" permission/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Image file')).not.toBeInTheDocument();
    expect(screen.getByAltText('Use plumbing')).toBeInTheDocument();
  });
});
