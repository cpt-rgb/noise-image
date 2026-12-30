import sharp from 'sharp';
import { stat, mkdir } from 'fs/promises';
import { join, basename, extname, resolve, dirname } from 'path';
import type { TextureMode } from './types.js';
import { TEXTURE_SENSITIVITY, TEXTURE_AREA } from './noise-tuning.js';

// Prepared masks are reused across a batch (same file + size + mode).
const cache = new Map<string, Float64Array>();

/**
 * Work out which image supplies the texture mask.
 * undefined = use the input image itself.
 */
export async function resolveTextureSource(
  mapPath: string | undefined,
  inputPath: string
): Promise<string | undefined> {
  if (!mapPath) return undefined;
  let info;
  try {
    info = await stat(mapPath);
  } catch {
    throw new Error(`--texture-map path not found: ${mapPath}`);
  }
  if (info.isDirectory()) {
    const name = basename(inputPath, extname(inputPath));
    for (const ext of ['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff']) {
      const candidate = join(mapPath, name + ext);
      try {
        await stat(candidate);
        // Same file as the input? Use the input pixels directly (v2 behaviour).
        return resolve(candidate) === resolve(inputPath) ? undefined : candidate;
      } catch {
        // try the next extension
      }
    }
    return undefined;
  }
  // Same file as the input? Use the input pixels directly (v2 behaviour).
  return resolve(mapPath) === resolve(inputPath) ? undefined : mapPath;
}

/** "How much grain to hide", 0..1, before strength is applied. */
async function computeHide(
  pixels: Buffer, width: number, height: number, mode: TextureMode
): Promise<Float64Array> {
  const n = width * height;
  const raw = { width, height, channels: 1 as const };

  const gray = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 3;
    gray[i] = Math.round(
      0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2]
    );
  }

  const hide = new Float64Array(n);

  // Painted mask: white = show grain, black = hide grain
  if (mode === 'mask') {
    for (let i = 0; i < n; i++) hide[i] = 1 - gray[i] / 255;
    return hide;
  }

  // Detail detection: busy areas hide grain
  const soft = await sharp(Buffer.from(gray.buffer), { raw }).blur(3).raw().toBuffer();
  const detail = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    detail[i] = Math.min(255, Math.abs(gray[i] - soft[i]) * TEXTURE_SENSITIVITY);
  }
  const area = await sharp(Buffer.from(detail.buffer), { raw }).blur(Math.max(0.3, TEXTURE_AREA)).raw().toBuffer();
  for (let i = 0; i < n; i++) hide[i] = area[i] / 255;
  return hide;
}

/**
 * 1.0 = grain fully visible, lower = grain hidden.
 */
export async function buildTextureMap(
  pixels: Buffer,
  width: number,
  height: number,
  strength: number,
  sourcePath?: string,
  mode: TextureMode = 'detail',
  exportPath?: string
): Promise<Float32Array> {
  const n = width * height;
  let hide: Float64Array;

  if (sourcePath) {
    const key = `${sourcePath}|${width}x${height}|${mode}`;
    const cached = cache.get(key);
    if (cached) {
      hide = cached;
    } else {
      const { data, info } = await sharp(sourcePath)
        .resize(width, height, { fit: 'fill' })   // stretch to match exactly
        .removeAlpha()
        .toColourspace('srgb')
        .raw()
        .toBuffer({ resolveWithObject: true });

      if (info.channels !== 3 || data.length !== n * 3) {
        throw new Error(`Texture map must be an 8-bit image: ${sourcePath}`);
      }
      hide = await computeHide(data, width, height, mode);
      if (cache.size >= 2) cache.clear();   // keep RAM bounded on big batches
      cache.set(key, hide);
    }
  } else {
    hide = await computeHide(pixels, width, height, mode);
  }

  // Optional export: raw grain visibility (white = grain, black = hide).
  // Strength and the 0.05 floor are NOT baked in, so this PNG can be
  // edited and fed back via --texture-mode mask.
  if (exportPath) {
    const gray = new Uint8Array(n);
    for (let i = 0; i < n; i++) gray[i] = Math.round((1 - hide[i]) * 255);
    await mkdir(dirname(exportPath), { recursive: true });
    await sharp(Buffer.from(gray.buffer), { raw: { width, height, channels: 1 } }).png().toFile(exportPath);
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = Math.max(0.05, 1 - strength * hide[i]);
  }
  return out;
}