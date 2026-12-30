#!/usr/bin/env bun
/**
 * Export the internal texture maps as editable PNGs.
 *   bun run export-texture-map.ts --input ./input --output ./texture-maps
 *   bun run export-texture-map.ts --input photo.jpg --texture-strength 1
 */
import sharp from 'sharp';
import { stat } from 'fs/promises';
import { join, basename, extname } from 'path';
import { buildTextureMap, resolveTextureSource } from './src/noise-map.js';
import { TEXTURE_BASE } from './src/noise-tuning.js';
import { getImageFiles, ensureDirectory } from './src/file-utils.js';
import type { TextureMode } from './src/types.js';

const args = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const inputPath = flag('--input', './input');
const outDir    = flag('--output', './texture-maps');
const strength  = parseFloat(flag('--texture-strength', '1'));
const mode      = flag('--texture-mode', 'detail') as TextureMode;
const mapPath   = flag('--texture-map', '') || undefined;

if (mode !== 'detail' && mode !== 'mask') throw new Error('--texture-mode must be detail|mask');
if (!Number.isFinite(strength) || strength < 0 || strength > 2) throw new Error('--texture-strength must be 0..2');

const info = await stat(inputPath);
const files = info.isDirectory() ? await getImageFiles(inputPath) : [inputPath];
await ensureDirectory(outDir);

// Save as 8-bit RGB (R=G=B) so re-import is colour-space-safe
async function saveGray(gray: Uint8Array, w: number, h: number, path: string) {
  const rgb = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    rgb[i * 3] = gray[i]; rgb[i * 3 + 1] = gray[i]; rgb[i * 3 + 2] = gray[i];
  }
  await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path);
}

for (const file of files) {
  const meta = await sharp(file).metadata();
  const { width, height } = meta;
  if (!width || !height) { console.log(`skip ${file}`); continue; }

  // Same load path as processImage (no .rotate() — stored orientation)
  const { data } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const source = await resolveTextureSource(mapPath, file);

  // strength 0.95 => floor never clips => hide recoverable exactly
  const vis95 = await buildTextureMap(data, width, height, 0.95, source, mode);

  const n = width * height;
  const amount = Math.min(0.95, (mode === 'mask' ? 1.0 : TEXTURE_BASE) * strength);
  const hide8 = new Uint8Array(n), mask8 = new Uint8Array(n), vis8 = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const hide = Math.min(1, Math.max(0, (1 - vis95[i]) / 0.95));
    hide8[i] = Math.round(hide * 255);
    mask8[i] = 255 - hide8[i];
    vis8[i]  = Math.round(Math.max(0.05, 1 - amount * hide) * 255);
  }

  const name = basename(file, extname(file));
  await saveGray(hide8, width, height, join(outDir, `${name}.hide.png`));
  await saveGray(mask8, width, height, join(outDir, `${name}.mask.png`));
  await saveGray(vis8,  width, height, join(outDir, `${name}.visibility.png`));
  console.log(`✓ ${name} → hide / mask / visibility`);
}