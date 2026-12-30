/**
 * Default configuration presets for realistic camera noise
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import type { NoiseConfig } from './types.js';

/**
 * Preset data structure from JSON
 */
interface PresetData {
  name: string;
  description: string;
  settings: NoiseConfig;
}

interface PresetsFile {
  presets: Record<string, PresetData>;
}

/**
 * Load presets from preset.json file
 */
function loadPresets(): Record<string, NoiseConfig> {
  try {
    const presetPath = join(process.cwd(), 'preset.json');
    const fileContent = readFileSync(presetPath, 'utf-8');
    const data: PresetsFile = JSON.parse(fileContent);

    // Convert preset data to NoiseConfig objects
    const loadedPresets: Record<string, NoiseConfig> = {};
    for (const [key, preset] of Object.entries(data.presets)) {
      loadedPresets[key] = preset.settings;
    }

    return loadedPresets;
  } catch (error) {
    console.error('Warning: Could not load preset.json, using default presets');
    // Fallback to hardcoded presets
    return {
      subtle: {
        intensity: 0.004,
        patchStrength: 0.15,
        luminanceDependent: true,
        microContrast: 0.15
      } as NoiseConfig,
      normal: {
        intensity: 0.008,
        patchStrength: 0.25,
        luminanceDependent: true,
        microContrast: 0.2
      } as NoiseConfig,
      moderate: {
        intensity: 0.015,
        patchStrength: 0.35,
        luminanceDependent: true,
        microContrast: 0.25
      } as NoiseConfig,
      flat: {
        intensity: 0.006,
        patchStrength: 0.05,
        luminanceDependent: false,
        microContrast: 0.1
      } as NoiseConfig
    };
  }
}

/**
 * Load preset metadata for display
 */
export function loadPresetMetadata(): PresetsFile {
  try {
    const presetPath = join(process.cwd(), 'preset.json');
    const fileContent = readFileSync(presetPath, 'utf-8');
    return JSON.parse(fileContent);
  } catch (error) {
    throw new Error('Could not load preset.json');
  }
}

/**
 * Preset configurations mimicking different camera scenarios
 */
export const presets = loadPresets();

/**
 * Default configuration - balanced for most use cases
 * Recommended starting point for AI-generated images
 */
export const defaultConfig: NoiseConfig = {
  ...presets.normal,
  patchSize: 1.0,
  textureStrength: 1.0,   // was 1.5 — v2 used 1.0
  brightnessStrength: 1.0, // was 1.5 — v2 used 1.0
  textureMode: 'detail',
  exportTextureMap: false,
  seed: undefined // Randomized by default
};

/**
 * Create custom config by merging with defaults
 *
 * @param overrides - Partial config to override defaults
 * @returns Complete NoiseConfig
 */
export function createConfig(overrides: Partial<NoiseConfig> = {}): NoiseConfig {
  return {
    ...defaultConfig,
    ...overrides
  };
}

/**
 * Get preset by name
 *
 * @param name - Preset name
 * @returns NoiseConfig for the preset
 */
export function getPreset(name: keyof typeof presets): NoiseConfig {
  return { ...presets[name] };
}

/**
 * Validate configuration values
 *
 * @param config - Configuration to validate
 * @throws Error if config values are out of acceptable range
 */
export function validateConfig(config: NoiseConfig): void {
  if (config.intensity < 0 || config.intensity > 1) {
    throw new Error('intensity must be between 0 and 1');
  }

  if (config.patchStrength < 0 || config.patchStrength > 1) {
    throw new Error('patchStrength must be between 0 and 1');
  }

  if (config.microContrast < 0 || config.microContrast > 1) {
    throw new Error('microContrast must be between 0 and 1');
  }

  if (config.seed !== undefined && (config.seed < 0 || !Number.isInteger(config.seed))) {
    throw new Error('seed must be a positive integer or undefined');
  }

  if (!Number.isFinite(config.patchStrength) || config.patchStrength < 0 || config.patchStrength > 1) {
    throw new Error('patch-strength must be a number between 0 and 1');
  }

  if (config.smoothing !== undefined && (config.smoothing < 0 || config.smoothing > 1)) {
    throw new Error('smoothing must be between 0 and 1');
  }

  if (!Number.isFinite(config.patchSize) || config.patchSize < 0.1 || config.patchSize > 10) {
    throw new Error('patch-size must be between 0.1 and 10');
  }
  if (config.textureStrength < 0 || config.textureStrength > 2) {
    throw new Error('texture-strength must be between 0 and 2');
  }
  if (config.brightnessStrength < 0 || config.brightnessStrength > 5) {
    throw new Error('brightness-strength must be between 0 and 5');
  }
  if (config.textureMode !== undefined &&
      config.textureMode !== 'detail' && config.textureMode !== 'mask') {
    throw new Error("texture-mode must be 'detail' or 'mask'");
  }
}
