import type { TestApp } from '../setup/harness';
import { pngHeader } from './ad-images';

/** A real browser's user agent: views and clicks without one are not counted. */
export const BROWSER =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Uploads a PNG through the real intent -> PUT -> complete flow and returns the READY asset id. */
export async function uploadCreative(
  t: TestApp,
  token: string,
  bytes = pngHeader(970, 250),
): Promise<string> {
  const intent = await t
    .http()
    .post('/api/v1/admin/ad-assets/upload-intent')
    .set(bearer(token))
    .send({ fileName: 'banner.png', mimeType: 'image/png', sizeBytes: bytes.length })
    .expect(201);
  const { uploadUrl, headers, asset } = intent.body.data as {
    uploadUrl: string;
    headers: Record<string, string>;
    asset: { id: string };
  };
  await t.http().put(uploadUrl).set(headers).send(bytes).expect(200);
  await t.http().post(`/api/v1/admin/ad-assets/${asset.id}/complete`).set(bearer(token)).expect(200);
  return asset.id;
}

export function adBody(assetId: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'Monsoon cable offer',
    adType: 'IMAGE_BANNER',
    creative: { assetId, altText: 'Cable drums' },
    destinationUrl: 'https://example.com/offer',
    placementIds: ['AD_HOME_TOP'],
    schedule: {
      startAt: new Date().toISOString(),
      endAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    },
    ...over,
  };
}

export async function createAd(
  t: TestApp,
  token: string,
  over: Record<string, unknown> = {},
): Promise<{ id: string; version: number; status: string }> {
  const assetId = await uploadCreative(t, token);
  const res = await t
    .http()
    .post('/api/v1/admin/ads')
    .set(bearer(token))
    .send(adBody(assetId, over))
    .expect(201);
  return res.body.data;
}
