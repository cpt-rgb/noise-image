/**
 * Core image processing pipeline using Sharp
 * Applies realistic camera sensor noise while preserving image quality
 */

import sharp from 'sharp';
import { dirname, join, basename, extname } from 'path';
import { buildTextureMap, resolveTextureSource } from './noise-map.js';
import { TEXTURE_BASE } from './noise-tuning.js';
import type { NoiseConfig, ProcessingResult } from './types.js';
import {
  generateSensorNoiseMap,
  generateChannelNoise,
  getLuminanceNoiseScale
} from './noise-generator.js';


// ---- Smoothing constants -------------------------------------------------
// libvips gaussblur ignores every kernel tap smaller than min_ampl = 0.2.
// Below sigma ~0.5574 that leaves a 1x1 mask = no blur at all.
// So: real .blur() starts at 0.6, and below that we fade in our own 3x3 kernel.
const BLUR_SIGMA_MIN = 0.6;
const SIDE = Math.exp(-1 / (2 * BLUR_SIGMA_MIN * BLUR_SIGMA_MIN)); // 0.2494
const SIDE_MAX = SIDE / (1 + 2 * SIDE);                            // 0.1664 (~1/6)
// smoothing value where our handmade kernel == blur(0.6)
const SMOOTH_KNEE = (BLUR_SIGMA_MIN - 0.5) / 4.5;                  // 0.02222


/**
 * Apply realistic camera sensor noise to an image
 *
 * Processing pipeline:
 * 1. Load image and extract metadata
 * 2. Generate noise patterns (sensor noise + per-channel variation)
 * 3. Apply luminance-dependent noise if enabled
 * 4. Add subtle micro-contrast to break up AI smoothness
 * 5. Preserve EXIF and color profile
 *
 * @param inputPath - Path to source image
 * @param outputPath - Path to save processed image
 * @param config - Noise configuration
 * @returns Processing metadata
 */
export async function processImage(
  inputPath: string,
  outputPath: string,
  config: NoiseConfig
): Promise<ProcessingResult> {
  const startTime = performance.now();

  // Load image and get metadata
  const image = sharp(inputPath);
  const metadata = await image.metadata();

  if (!metadata.width || !metadata.height) {
    throw new Error(`Invalid image dimensions for ${inputPath}`);
  }

  const { width, height } = metadata;

  // Get raw pixel data (RGB, 8-bit per channel)
  const { data, info } = await image
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Apply noise to pixel data
  const textureSource = await resolveTextureSource(config.textureMapPath, inputPath);

  // Optional export of the internally generated detail map.
  const textureExportPath =
    config.exportTextureMap && (config.textureMode ?? 'detail') === 'detail' ? join(dirname(outputPath),
    'texture-maps', basename(inputPath, extname(inputPath)) + '.png') : undefined;

  const noisyData = await applyNoise(data, width, height, config, textureSource, textureExportPath);

  // Create output image with processed data
  let outputImage = sharp(noisyData, {
    raw: {
      width,
      height,
      channels: info.channels
    }
  });

  // Apply subtle micro-contrast if enabled
  // This adds local contrast variations to combat "plastic skin" look
  if (config.microContrast > 0) {
    // Very subtle contrast increase (1.0 = no change, 1.1 = slight increase)
    const contrastMultiplier = 1 + (config.microContrast * 0.1);
    outputImage = outputImage.linear(contrastMultiplier, -(128 * (contrastMultiplier - 1)));
  }

  // Apply smoothing if enabled (final post-processing step)
  if (config.smoothing !== undefined && config.smoothing > 0) {
    const s = config.smoothing;

    if (s < SMOOTH_KNEE) {
      // Too small for libvips: fade a 3x3 Gaussian in from "nothing".
      const a = SIDE_MAX * (s / SMOOTH_KNEE); // 0 .. 0.1664
      const c = 1 - 2 * a;
      const row = [a, c, a];
      const kernel: number[] = [];
      for (const y of row) {
        for (const x of row) kernel.push(y * x); // separable, sums to 1
      }
      outputImage = outputImage.convolve({
        width: 3,
        height: 3,
        kernel,
        scale: 1,
        offset: 0
      });
    } else {
      // Unchanged original behaviour
      const sigma = 0.5 + (s * 4.5);
      outputImage = outputImage.blur(sigma);
    }
  }

  
  // Preserve EXIF and color profile metadata
  // withMetadata() automatically preserves ICC profile from the original image
  outputImage = outputImage.withMetadata();

  // Determine output format from input or default to original
  const format = metadata.format || 'jpeg';

  // Save with quality settings appropriate for the format
  if (format === 'jpeg' || format === 'jpg') {
    outputImage = outputImage.jpeg({
      quality: 95, // High quality to preserve details after noise addition
      chromaSubsampling: '4:4:4' // No chroma subsampling for best quality
    });
  } else if (format === 'png') {
    outputImage = outputImage.png({
      compressionLevel: 6, // Balanced compression
      adaptiveFiltering: true
    });
  } else if (format === 'webp') {
    outputImage = outputImage.webp({
      quality: 95,
      lossless: false
    });
  }

  await outputImage.toFile(outputPath);

  const endTime = performance.now();

  return {
    inputPath,
    outputPath,
    width,
    height,
    format,
    processingTimeMs: endTime - startTime
  };
}

/**
 * Apply noise to raw pixel data
 *
 * @param pixelData - Raw RGB pixel buffer
 * @param width - Image width
 * @param height - Image height
 * @param config - Noise configuration
 * @returns Modified pixel buffer with noise applied
 */
async function applyNoise(
  pixelData: Buffer, width: number, height: number, config: NoiseConfig,
  textureSource?: string, textureExportPath?: string
): Promise<Buffer> {
  const output = Buffer.from(pixelData);
  const sensor = generateSensorNoiseMap(width, height, config);
  const channelNoise = generateChannelNoise(width, height, config);

  const mode = config.textureMode ?? 'detail';
  const maskBase = mode === 'mask' ? 1.0 : TEXTURE_BASE;
  const amount = Math.min(0.95, maskBase * config.textureStrength); // v2 cap
  const texture = amount > 0
    ? await buildTextureMap(pixelData, width, height, amount, textureSource, mode, textureExportPath)
    : null;

  const noiseFloat = new Float32Array(
    sensor.noise.buffer, sensor.noise.byteOffset, sensor.noise.byteLength / 4);
  const modFloat = new Float32Array(
    sensor.modulation.buffer, sensor.modulation.byteOffset, sensor.modulation.byteLength / 4);
  const rNoiseFloat = new Float32Array(
    channelNoise.r.buffer, channelNoise.r.byteOffset, channelNoise.r.byteLength / 4);
  const gNoiseFloat = new Float32Array(
    channelNoise.g.buffer, channelNoise.g.byteOffset, channelNoise.g.byteLength / 4);
  const bNoiseFloat = new Float32Array(
    channelNoise.b.buffer, channelNoise.b.byteOffset, channelNoise.b.byteLength / 4);

  const pixelCount = width * height;
  const useLum = config.luminanceDependent;
  const bs = config.brightnessStrength;

  for (let i = 0; i < pixelCount; i++) {
    const p = i * 3;
    const r = output[p];
    const g = output[p + 1];
    const b = output[p + 2];
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    // random patches * how visible grain is on this surface
    const patch = modFloat[i] * (texture !== null ? texture[i] : 1);

    const lumaBoost = useLum ? getLuminanceNoiseScale(luminance, bs) : 1;
    const baseNoise = noiseFloat[i] * patch * lumaBoost;

    // Phone-style: ALL channels follow the pixel's overall brightness.
    // (Old per-channel rBoost/gBoost/bBoost removed — no more colour speckle.)
    const rNoise = (baseNoise + rNoiseFloat[i] * patch * lumaBoost) * 255;
    const gNoise = (baseNoise + gNoiseFloat[i] * patch * lumaBoost) * 255;
    const bNoise = (baseNoise + bNoiseFloat[i] * patch * lumaBoost) * 255;

    output[p]     = clamp(r + rNoise, 0, 255);
    output[p + 1] = clamp(g + gNoise, 0, 255);
    output[p + 2] = clamp(b + bNoise, 0, 255);
  }
  return output;
}

/**
 * Clamp value to range [min, max]
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Batch process multiple images
 *
 * @param inputPaths - Array of input image paths
 * @param outputPaths - Array of output image paths (must match length of inputPaths)
 * @param config - Noise configuration
 * @param onProgress - Optional callback for progress updates
 * @returns Array of processing results
 */
export async function processImageBatch(
  inputPaths: string[],
  outputPaths: string[],
  config: NoiseConfig,
  onProgress?: (current: number, total: number, result: ProcessingResult) => void
): Promise<ProcessingResult[]> {
  if (inputPaths.length !== outputPaths.length) {
    throw new Error('Input and output path arrays must have same length');
  }

  const results: ProcessingResult[] = [];

  for (let i = 0; i < inputPaths.length; i++) {
    const result = await processImage(inputPaths[i], outputPaths[i], config);
    results.push(result);

    if (onProgress) {
      onProgress(i + 1, inputPaths.length, result);
    }
  }

  return results;
}
