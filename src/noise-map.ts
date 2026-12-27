import sharp from 'sharp';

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

  // 1. greyscale copy of the ORIGINAL image (before noise)
  const gray = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 3;
    gray[i] = Math.round(
      0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2]
    );
  }
  const grayBuf = Buffer.from(gray.buffer);

  // 2. how much each pixel differs from its neighbourhood = local detail
  const soft = await sharp(grayBuf, { raw }).blur(3).raw().toBuffer();
  const detail = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    detail[i] = Math.min(255, Math.abs(gray[i] - soft[i]) * 8);
  }

  // 3. blur the detail map so it works by AREA, not as a halo on every edge
  const area = await sharp(Buffer.from(detail.buffer), { raw })
    .blur(12).raw().toBuffer();

  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = 1 - strength * (area[i] / 255);
  }
  return out;
}