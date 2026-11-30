import { gifHeader, jpegHeader, pngHeader, webp, webpVp8xHeader } from '../../../../test/support/ad-images';
import { probeImage } from './image-probe';

describe('probeImage', () => {
  it('reads PNG, GIF, JPEG and WebP (VP8X, VP8L, VP8) headers', () => {
    expect(probeImage(pngHeader(970, 250))).toEqual({ mimeType: 'image/png', width: 970, height: 250 });
    expect(probeImage(gifHeader(300, 250))).toEqual({ mimeType: 'image/gif', width: 300, height: 250 });
    expect(probeImage(jpegHeader(728, 90))).toEqual({ mimeType: 'image/jpeg', width: 728, height: 90 });
    expect(probeImage(webpVp8xHeader(1200, 628))).toEqual({
      mimeType: 'image/webp',
      width: 1200,
      height: 628,
    });

    const lossless = Buffer.alloc(14);
    lossless[0] = 0x2f;
    lossless.writeUInt32LE((320 - 1) | ((50 - 1) << 14), 1);
    expect(probeImage(webp('VP8L', lossless))).toMatchObject({ width: 320, height: 50 });

    const lossy = Buffer.alloc(14);
    lossy[3] = 0x9d;
    lossy[4] = 0x01;
    lossy[5] = 0x2a;
    lossy.writeUInt16LE(640, 6);
    lossy.writeUInt16LE(360, 8);
    expect(probeImage(webp('VP8 ', lossy))).toMatchObject({ width: 640, height: 360 });
  });

  it('skips JPEG segments before the frame header', () => {
    const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0x00, 0x08]), Buffer.alloc(6)]);
    const jpeg = jpegHeader(100, 50);
    const withExif = Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
    expect(probeImage(withExif)).toMatchObject({ width: 100, height: 50 });
  });

  it.each([
    ['PDF', Buffer.from('%PDF-1.7 ...........................')],
    ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')],
    ['empty', Buffer.alloc(0)],
    ['truncated PNG', pngHeader(10, 10).subarray(0, 18)],
    ['zero-sized GIF', gifHeader(0, 10)],
    ['JPEG without a frame header', Buffer.from([0xff, 0xd8, 0xff, 0xd9])],
  ])('rejects %s', (_name, buf) => {
    expect(probeImage(buf)).toBeNull();
  });

  it('does not loop on a hostile JPEG with a zero-length segment', () => {
    expect(probeImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x00, 0xff, 0xe0]))).toBeNull();
  });
});
