/**
 * Noise generation utilities that mimic real camera sensor behavior
 *
 * Real camera sensor noise characteristics:
 * 1. Stochastic (random) nature - follows Gaussian/Poisson distributions
 * 2. Luminance-dependent - more noise in shadows (shot noise)
 * 3. Non-uniform - varies across sensor area (read noise patterns)
 * 4. Multi-channel - affects RGB channels differently
 * 5. Low amplitude - typically 0.3-2% of signal strength
 */

import type { NoiseConfig } from './types.js';

// How much of the grain is independent per colour channel.
// 0.3 = mostly grey grain (old behaviour), 1.0 = full colour grain.
const CHANNEL_SHARE = 0.8;

// Green is cleanest (most pixels on a Bayer sensor).
// Blue is highest: low sensitivity + white-balance amplification.
const CHANNEL_MULTIPLIERS = { r: 1.0, g: 0.85, b: 1.6 };

/**
 * Pseudo-random number generator with optional seeding
 * Using a simple but effective LCG (Linear Congruential Generator)
 */
class SeededRandom {
  private seed: number;

  constructor(seed?: number) {
    this.seed = seed ?? Date.now();
  }

  /**
   * Generate next random number [0, 1)
   */
  next(): number {
    // LCG parameters from Numerical Recipes
    this.seed = (this.seed * 1664525 + 1013904223) % 4294967296;
    return this.seed / 4294967296;
  }

  /**
   * Box-Muller transform to generate Gaussian-distributed random numbers
   * Real sensor noise follows Gaussian distribution
   */
  gaussian(mean: number = 0, stdDev: number = 1): number {
    const u1 = this.next();
    const u2 = this.next();
    const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z0 * stdDev;
  }
}

/**
 * Generate a noise map that mimics camera sensor noise patterns
 *
 * @param width - Image width in pixels
 * @param height - Image height in pixels
 * @param config - Noise configuration parameters
 * @returns Buffer containing noise values (one channel, float values)
 */


export interface SensorNoise {
  /** Raw Gaussian grain, one float per pixel, not yet scaled by variance */
  noise: Buffer;
  /** Per-pixel variance multiplier (>= 0). All 1.0 when variance is 0. */
  modulation: Buffer;
}

export function generateSensorNoiseMap(
  width: number,
  height: number,
  config: NoiseConfig
): SensorNoise {
  const rng = new SeededRandom(config.seed);
  const pixelCount = width * height;
  const noiseData = new Float32Array(pixelCount);
  const modulationData = new Float32Array(pixelCount);

  // Fast path: no regional patches, strength is 1 everywhere
  if (config.variance <= 0) {
    modulationData.fill(1);
    for (let i = 0; i < pixelCount; i++) {
      noiseData[i] = rng.gaussian(0, config.intensity);
    }
    return {
      noise: Buffer.from(noiseData.buffer),
      modulation: Buffer.from(modulationData.buffer)
    };
  }

  const gridSize = 64;
  const gridW = Math.ceil(width / gridSize) + 1;
  const gridH = Math.ceil(height / gridSize) + 1;
  const grid = new Float32Array(gridW * gridH);

  for (let i = 0; i < grid.length; i++) {
    grid[i] = 1 + rng.gaussian(0, config.variance);
  }

  for (let y = 0; y < height; y++) {
    const gy = y / gridSize;
    const gy0 = Math.floor(gy);
    const gy1 = gy0 + 1;
    const fy = gy - gy0;
    const invFy = 1 - fy;
    const row0 = gy0 * gridW;
    const row1 = gy1 * gridW;

    for (let x = 0; x < width; x++) {
      const gx = x / gridSize;
      const gx0 = Math.floor(gx);
      const gx1 = gx0 + 1;
      const fx = gx - gx0;
      const invFx = 1 - fx;

      const v00 = grid[row0 + gx0];
      const v10 = grid[row0 + gx1];
      const v01 = grid[row1 + gx0];
      const v11 = grid[row1 + gx1];
      const v0 = v00 * invFx + v10 * fx;
      const v1 = v01 * invFx + v11 * fx;
      const varianceMultiplier = v0 * invFy + v1 * fy;

      const i = y * width + x;
      noiseData[i] = rng.gaussian(0, config.intensity);
      // Clamp at 0 so a "clean patch" reduces noise, never inverts it
      modulationData[i] = Math.max(0, varianceMultiplier);
    }
  }

  return {
    noise: Buffer.from(noiseData.buffer),
    modulation: Buffer.from(modulationData.buffer)
  };
}




/**
 * Generate per-channel noise variations
 * Real sensors have different noise characteristics per color channel
 * (typically more noise in blue channel due to lower quantum efficiency)
 *
 * @param width - Image width
 * @param height - Image height
 * @param config - Noise configuration
 * @returns Object with RGB channel noise buffers
 */
export function generateChannelNoise(
  width: number,
  height: number,
  config: NoiseConfig
): { r: Buffer; g: Buffer; b: Buffer } {
  const rng = new SeededRandom(config.seed !== undefined ? config.seed + 1 : undefined);
  const pixelCount = width * height;

  const createChannelBuffer = (multiplier: number): Buffer => {
    const data = new Float32Array(pixelCount);
    const channelIntensity = config.intensity * multiplier * CHANNEL_SHARE;
    for (let i = 0; i < pixelCount; i++) {
      data[i] = rng.gaussian(0, channelIntensity);
    }
    return Buffer.from(data.buffer);
  };

  return {
    r: createChannelBuffer(CHANNEL_MULTIPLIERS.r),
    g: createChannelBuffer(CHANNEL_MULTIPLIERS.g),
    b: createChannelBuffer(CHANNEL_MULTIPLIERS.b)
  };
}




/**
 * Calculate noise scaling based on pixel luminance
 * Mimics shot noise behavior where darker areas get more noise
 *
 * @param luminance - Pixel luminance value [0-255]
 * @returns Noise multiplier [0.5 - 2.0]
 */
export function getLuminanceNoiseScale(luminance: number): number {
  // Normalize to [0, 1]
  const norm = luminance / 255;

  // Inverse relationship: darker = more noise
  // Typical real sensor: 2x more noise in shadows than highlights
  // Using a power curve to make it subtle
  const scale = 1 + (1 - norm) ** 1.5;

  return Math.max(0.5, Math.min(2.0, scale));
}

/**
 * Convert noise value to 8-bit integer offset
 * Clamps to prevent overflow/underflow
 *
 * @param noise - Raw noise value (typically -0.05 to +0.05)
 * @returns Integer offset to add to pixel value [-12, +12]
 */
export function noiseToPixelOffset(noise: number): number {
  // Scale noise to pixel value change
  // Multiply by 255 to convert [0,1] float range to [0,255] byte range
  // Then clamp to reasonable bounds to prevent extreme values
  const offset = noise * 255;
  return Math.max(-12, Math.min(12, Math.round(offset)));
}
