/**
 * ADVANCED SHAPE SETTINGS
 *
 * The main strengths are CLI flags now:
 *   --patch-strength  --patch-size  --texture-strength  --brightness-strength
 *
 * These numbers control the SHAPE of the effects, not their strength.
 */

/** Patch sizes in pixels when --patch-size is 1.0 */
export const PATCH_SIZE_LARGE = 128;
export const PATCH_SIZE_SMALL = 32;

/** Lowest a "clean" patch can go. 0.35 = never below 35% noise. */
export const PATCH_FLOOR = 0.35;

/** Masking amount when --texture-strength is 1.0 (detail mode). */
export const TEXTURE_BASE = 0.45;

/** How readily faint detail counts as "busy". Higher = more sensitive. */
export const TEXTURE_SENSITIVITY = 8;

/** Size of the area detail is averaged over. Bigger = broader regions. */
export const TEXTURE_AREA = 12;

/** Shot-noise gain: variance per unit of linear signal. */
export const SHOT_NOISE = 0.02;
/** Read-noise variance: constant floor in linear light. Raise for cheaper sensors. */
export const READ_NOISE = 0.0001;