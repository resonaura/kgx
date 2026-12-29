/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export * from './appearance.js';
export * from './squircle.js';
export {
  APP_ICON_METRICS,
  ENCLOSURE_RIM,
  ICON_RENDERING_PARAMETERS,
  type IconSizeClass,
} from './engine/parameters.js';
export {
  float16Bits,
  float16Value,
  half,
  halfFma,
  premultipliedIconPixels,
} from './engine/math.js';
export { decodeBase64Bytes } from './engine/decode-lut.js';
export { ICON_COLOR_TRANSFER_BITS } from './engine/transfer-table.js';
export { SEGMENTATION_CHI2_CDF } from './engine/chi2-table.js';
export {
  ICON_CUBIC_WEIGHTS,
  ICON_DISTANCE_LUT_BITS,
  ICON_DITHER_NOISE_RGB,
} from './engine/luts.js';
export {
  DARK_BACKGROUND,
  chooseDarkIconColor,
  iconContrastRatio,
  iconSRGBTransfer,
} from './engine/color.js';
export { iconContourLightSettings, iconGlassHighlight } from './engine/contour.js';
export { categorizeIconShape, detectIconShape, standardIconCornerRadius } from './engine/shape.js';
export {
  generateLegacyIconLayers,
  prepareLegacyIcon,
  type GeneratedLegacyIconLayers,
  type PreparedLegacyIcon,
} from './engine/layers.js';
export {
  createClearGlyphMaterial,
  createLegacyColorPresentation,
  createSemanticGlyphPresentation,
  fitIconSource,
} from './engine/presentation.js';
export {
  compositeSemanticPresentation,
  enclosureGlassRim,
  enclosureRimComposite,
  evaluateEnclosureSdf,
  maskOpaqueColorPresentation,
  renderAllBaseLayers,
  renderEnclosureTileToRgba,
  type EnclosureSdfSample,
  type RenderedAllBaseLayers,
} from './engine/enclosure.js';
export * from './layered/paths.js';
export { hue, ICON_HUES, ramp, type IconHue } from './layered/hues.js';
export { mixHex } from './layered/mix.js';
export { iconColor, renderLayeredIcon, type LayeredIconLook } from './layered/render.js';
export type {
  IconColors,
  IconGlass,
  IconGroup,
  IconLayer,
  IconPaint,
  LayeredIcon,
} from './layered/types.js';
