export type TextureMode = 'detail' | 'mask';

/**
 * Configuration for noise generation and image processing
 */
export interface NoiseConfig {
  /**
   * Base noise intensity (0.0 - 1.0)
   * Typical camera sensor noise is very subtle: 0.003 - 0.015
   * Higher values = more visible noise
   */
  intensity: number;

  /** Patch size multiplier. 1 = normal (128/32 px), 2 = twice as big, 0.5 = finer. */
  patchSize: number;

  /**
   * Whether to apply luminance-dependent noise
   * Real sensors produce more noise in shadows (low luminance areas)
   */
  luminanceDependent: boolean;

  /**
   * Strength of micro-contrast enhancement (0.0 - 1.0)
   * Adds subtle local contrast variations to break up "plastic" smoothness
   * Keep very low (0.1 - 0.3) for natural results
   */
  microContrast: number;

  /**
   * Random seed for reproducible results (optional)
   * If undefined, uses current timestamp for true randomness
   */
  seed?: number;

  /**
   * Smoothing strength applied after all filters (0.0 - 1.0)
   * Optional post-processing blur to soften the final image
   * 0.0 = no smoothing, 1.0 = maximum smoothing
   */
  smoothing?: number;

    /** Multiplies variance: strength of random noisy/clean patches. 0 = off, 1 = normal. */
  patchStrength: number;

  /** How much busy texture hides grain. 0 = off, 1 = normal. */
  textureStrength: number;

  /** Extra noise in dark areas / dark colour channels. 0 = off, 1 = up to 2x in black. */
  brightnessStrength: number;

  /** Image file or folder used to build the texture mask. Undefined = use the input image. */
  textureMapPath?: string;

  /** How the texture map is read. Default 'detail'. */
  textureMode?: TextureMode;
}

/**
 * Metadata about processed image
 */
export interface ProcessingResult {
  inputPath: string;
  outputPath: string;
  width: number;
  height: number;
  format: string;
  processingTimeMs: number;
}
