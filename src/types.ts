export type TextureMode = 'detail' | 'mask';

/**
 * Configuration for noise generation and image processing
 */
export interface NoiseConfig {
  /** Master volume for all noise (0.0 - 1.0). */
  intensity: number;

  /** How STRONG the random noisy/clean patches are (0.0 - 1.0). 0 = even. */
  patchStrength: number;

  /** How BIG the patches are. 1 = normal (128/32 px), 2 = twice as big. */
  patchSize: number;

  /** More noise in dark areas / dark colour channels. */
  luminanceDependent: boolean;

  /** Micro-contrast strength (0.0 - 1.0). */
  microContrast: number;

  /** Random seed for reproducible results. */
  seed?: number;

  /** Post-processing blur strength (0.0 - 1.0). */
  smoothing?: number;

  /** How much busy texture hides grain. 0 = off, 1 = normal. */
  textureStrength: number;

  /** Extra noise in dark areas / dark channels. 0 = off, 1 = up to 2x in black. */
  brightnessStrength: number;

  /** Image file or folder for the texture mask. Undefined = use the input image. */
  textureMapPath?: string;

  /** How the texture map is read. Default 'detail'. */
  textureMode?: TextureMode;

  /** Save the generated detail texture map as a grayscale PNG. Default false. */
  exportTextureMap?: boolean;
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