import sharp from 'sharp';
import { TEXTURE_SENSITIVITY, TEXTURE_AREA } from './noise-tuning.js';

/**
 * Builds a map from the image itself:
 *   1.0 = smooth area (grain fully visible)
 *   lower = busy texture (grain hidden)
 */
export async function buildTextureMap(
  pixels: Buffer,
  width: number,
  height: number,
  strength: number
): Promise<Float32Array> {
  const n = width * height;
  const raw = { width, height, channels: 1 as const };

  // greyscale copy of the ORIGINAL image (before noise)
  const gray = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 3;
    gray[i] = Math.round(
      0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2]
    );
  }
  const grayBuf = Buffer.from(gray.buffer);

  // how much each pixel differs from its neighbourhood = local detail
  const soft = await sharp(grayBuf, { raw }).blur(3).raw().toBuffer();
  const detail = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    detail[i] = Math.min(255, Math.abs(gray[i] - soft[i]) * TEXTURE_SENSITIVITY);
  }

  // blur so it works by AREA, not as a halo on every edge
  const area = await sharp(Buffer.from(detail.buffer), { raw })
    .blur(Math.max(0.3, TEXTURE_AREA)).raw().toBuffer();

  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = Math.max(0.05, 1 - strength * (area[i] / 255));
  }
  return out;
}