import type { AdCreativeMimeType } from '@bijliwala/contracts';

export interface ImageInfo {
  mimeType: AdCreativeMimeType;
  width: number;
  height: number;
}

/**
 * Identifies an image by its bytes (never by file name or the browser's claim) and reads its
 * dimensions from the header. Returns null for anything that is not a well-formed JPEG, PNG,
 * WebP or GIF header. Pure: no decoding of pixel data, no native dependencies.
 */
export function probeImage(buf: Buffer): ImageInfo | null {
  try {
    return probePng(buf) ?? probeGif(buf) ?? probeWebp(buf) ?? probeJpeg(buf);
  } catch {
    return null; // truncated header -> out-of-range read
  }
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function valid(width: number, height: number, mimeType: AdCreativeMimeType): ImageInfo | null {
  return width > 0 && height > 0 ? { mimeType, width, height } : null;
}

function probePng(buf: Buffer): ImageInfo | null {
  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (buf.toString('latin1', 12, 16) !== 'IHDR') return null;
  return valid(buf.readUInt32BE(16), buf.readUInt32BE(20), 'image/png');
}

function probeGif(buf: Buffer): ImageInfo | null {
  if (buf.length < 10) return null;
  const sig = buf.toString('latin1', 0, 6);
  if (sig !== 'GIF87a' && sig !== 'GIF89a') return null;
  return valid(buf.readUInt16LE(6), buf.readUInt16LE(8), 'image/gif');
}

function probeWebp(buf: Buffer): ImageInfo | null {
  if (buf.length < 30) return null;
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') return null;
  const chunk = buf.toString('latin1', 12, 16);
  if (chunk === 'VP8 ') {
    // Key frame start code 9d 01 2a, then 14-bit width and height.
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    return valid(buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff, 'image/webp');
  }
  if (chunk === 'VP8L') {
    if (buf[20] !== 0x2f) return null;
    const bits = buf.readUInt32LE(21);
    return valid((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1, 'image/webp');
  }
  if (chunk === 'VP8X') {
    return valid(buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1, 'image/webp');
  }
  return null;
}

/** Start-of-frame markers that carry the image size (excludes DHT C4, JPG C8, DAC CC). */
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function probeJpeg(buf: Buffer): ImageInfo | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
  let i = 2;
  // Walk the segment list; bounded by the buffer length so a hostile file cannot loop forever.
  while (i + 3 < buf.length) {
    if (buf[i] !== 0xff) return null;
    let marker = buf[i + 1] as number;
    while (marker === 0xff && i + 2 < buf.length) {
      i += 1; // fill bytes
      marker = buf[i + 1] as number;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // end of image / start of scan before a SOF
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2; // standalone markers have no length
      continue;
    }
    const length = buf.readUInt16BE(i + 2);
    if (length < 2) return null;
    if (JPEG_SOF.has(marker)) {
      return valid(buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5), 'image/jpeg');
    }
    i += 2 + length;
  }
  return null;
}
