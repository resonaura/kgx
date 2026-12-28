/**
 * Stable identifiers of the built-in shaders. The `haus.*` names are the wire identifiers the
 * native renderers (kgx-native compositor, kgx_windows_legacy shader classifier) match on today,
 * so they are kept verbatim. KazumiGX aliases (`kgx.*`) resolve to the same implementation.
 */
export const SHADER_IDS = {
  liquidGlass: 'haus.liquid-glass.v1',
  glassRim: 'haus.glass-rim.v1',
  progressiveBlur: 'haus.progressive-blur.v1',
  variableBlur: 'haus.variable-blur.v1',
  gradient: 'haus.gradient.v1',
} as const;

export type ShaderId = (typeof SHADER_IDS)[keyof typeof SHADER_IDS];
