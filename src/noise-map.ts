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

// ---- Pure-JS blur (sharp's raw+blur corrupts buffers under Bun) ----

function boxBlurPass(
  src: Float64Array, dst: Float64Array,
  w: number, h: number, r: number, horiz: boolean
): void {
  const lines = horiz ? h : w;
  const len = horiz ? w : h;
  const stride = horiz ? 1 : w;
  const win = 2 * r + 1;
  for (let l = 0; l < lines; l++) {
    const base = horiz ? l * w : l;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += src[base + Math.min(len - 1, Math.max(0, k)) * stride];
    }
    for (let i = 0; i < len; i++) {
      dst[base + i * stride] = sum / win;
      const add = Math.min(len - 1, i + r + 1);
      const sub = Math.max(0, i - r);
      sum += src[base + add * stride] - src[base + sub * stride];
    }
  }
}

/** 3 box-blur passes ≈ Gaussian blur of the given sigma. */
function blurApprox(src: ArrayLike<number>, w: number, h: number, sigma: number): Float64Array {
  const r = Math.max(1, Math.round(sigma));
  const n = w * h;
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  for (let i = 0; i < n; i++) a[i] = src[i];
  for (let pass = 0; pass < 3; pass++) {
    boxBlurPass(a, b, w, h, r, true);
    boxBlurPass(b, a, w, h, r, false);
  }
  return a;
}

/** "How much grain to hide", 0..1, before strength is applied. */
async function computeHide(
  pixels: Buffer, width: number, height: number, mode: TextureMode
): Promise<Float64Array> {
  const n = width * height;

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

  // Detail detection: busy areas hide grain (pure JS, no sharp blur)
  const soft = blurApprox(gray, width, height, 3);
  const detail = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    detail[i] = Math.min(255, Math.abs(gray[i] - soft[i]) * TEXTURE_SENSITIVITY);
  }
  const area = blurApprox(detail, width, height, Math.max(1, TEXTURE_AREA));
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

  // Export a reusable mask: strength baked in, NO 0.05 floor.
  // Pre-divided by the mask-mode cap (0.95 in image-processor.ts) so that
  //   --texture-map <this.png> --texture-mode mask --texture-strength 1
  // reproduces exactly the same grain masking. White = grain, dark = hide.
  if (exportPath) {
    const MASK_CAP = 0.95; // must match the cap in applyNoise()
    const gray = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const v = 1 - (strength / MASK_CAP) * hide[i];
      gray[i] = Math.round(Math.max(0, Math.min(1, v)) * 255);
    }
    await mkdir(dirname(exportPath), { recursive: true });
    await sharp(Buffer.from(gray.buffer), { raw: { width, height, channels: 1 } }).png().toFile(exportPath);
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = Math.max(0.05, 1 - strength * hide[i]);
  }
  return out;
}