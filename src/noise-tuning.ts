/**
 * ============================================================
 *   THE THREE MAIN KNOBS  —  edit these numbers
 * ============================================================
 *   0 = effect off      1 = normal      2 = twice as strong
 *
 *   They multiply together, so raising all three makes the noise
 *   louder overall. Use --intensity as the master volume afterwards.
 */

/** 1. RANDOM PATCHES
 *  Blotchy areas of more / less noise. Multiplies your --variance value.
 *  0 = perfectly even noise everywhere. */
export const PATCH_STRENGTH = 1.0;

/** 2. TEXTURE MASKING
 *  Busy detail hides grain, smooth areas show it. Read from the image.
 *  0 = off (same grain everywhere), 2 = strongly hidden in detail. */
export const TEXTURE_STRENGTH = 1.0;

/** 3. BRIGHTNESS
 *  Dark areas get more noise than bright areas. Also controls how much
 *  an object's own colour changes its grain.
 *  0 = off, 1 = up to 2x in black, 2 = up to 3x in black. */
export const BRIGHTNESS_STRENGTH = 1.0;

/**
 * ------------------------------------------------------------
 *   ADVANCED — the shape of each effect. Safe to leave alone.
 * ------------------------------------------------------------
 */

/** Patch sizes in pixels: broad drift + smaller patches. */
export const PATCH_SIZE_LARGE = 128;
export const PATCH_SIZE_SMALL = 32;
/** Lowest a "clean" patch can go. 0.35 = never below 35% noise. */
export const PATCH_FLOOR = 0.35;

/** Masking amount when TEXTURE_STRENGTH = 1. */
export const TEXTURE_BASE = 0.45;
/** How readily faint detail counts as "busy". Higher = more sensitive. */
export const TEXTURE_SENSITIVITY = 8;
/** Size of the area that detail is averaged over. Bigger = broader regions. */
export const TEXTURE_AREA = 12;

/** Where the brightness boost kicks in. Higher = only the deepest shadows. */
export const BRIGHTNESS_CURVE = 1.5;