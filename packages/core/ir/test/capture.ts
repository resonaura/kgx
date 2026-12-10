/*
 * Characterization capture for the IR: serializes observable numeric behavior so the extracted
 * package can be compared with the Haus original (see baseline.test.ts).
 */

import { createHash } from 'node:crypto';

type IrModule = typeof import('../src/index.ts');

function stable(value: unknown): unknown {
  if (ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return { sha256: createHash('sha256').update(bytes).digest('hex'), length: bytes.length };
  }
  if (typeof value === 'number')
    return Number.isFinite(value) ? Number(value.toPrecision(15)) : String(value);
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort())
      out[key] = stable((value as Record<string, unknown>)[key]);
    return out;
  }
  return value;
}

export function captureIr(ir: IrModule): unknown {
  const sdf: unknown[] = [];
  for (const [hw, hh, r] of [
    [40, 20, 14],
    [120, 60, 26],
    [17, 17, 999],
    [200, 22, 22],
  ] as const) {
    for (let y = -hh - 2; y <= hh + 2; y += hh / 4) {
      for (let x = -hw - 2; x <= hw + 2; x += hw / 4)
        sdf.push(ir.evaluateGlassRimSdf(x, y, hw, hh, r));
    }
  }
  const intensity: number[] = [];
  for (let d = -1; d <= 10; d += 0.5) {
    for (const ny of [-1, -0.5, 0, 0.5, 1]) intensity.push(ir.evaluateGlassRimIntensity(d, ny, 1));
  }
  const glassShape: unknown[] = [];
  for (let y = -30; y <= 30; y += 7.5) {
    for (let x = -60; x <= 60; x += 15)
      glassShape.push(ir.evaluateHausGlassShape(x, y, 60, 30, 26));
  }
  const nineSlice = [
    { radius: 14, scale: 2, isDark: true },
    { radius: 26, scale: 2, isDark: false },
    { radius: 34, scale: 1, isDark: true, continuousSuperellipse: true },
    { radius: 20, scale: 3, isDark: true, circular: true },
  ].map((options) => ir.renderGlassRimNineSlice(options));
  const themes: Record<string, unknown> = {};
  for (const id of Object.keys(
    ir.THEME_PRESET_DEFINITIONS,
  ) as (keyof typeof ir.THEME_PRESET_DEFINITIONS)[]) {
    const theme = ir.Theme.preset(id);
    themes[id] = { dark: theme.palette('dark'), light: theme.palette('light') };
  }
  return stable({
    glassRimPresets: ir.GLASS_RIM_PRESETS,
    macosGlassRim: ir.MACOS_GLASS_RIM,
    sdf,
    intensity,
    glassShape,
    nineSlice,
    themes,
    liquidGlassRecipes: ir.LIQUID_GLASS_RECIPES,
    liquidGlassDefaults: ir.DEFAULT_LIQUID_GLASS_SETTINGS,
    liquidGlassUniforms: [
      ir.uniformsFromLiquidGlassSettings(ir.DEFAULT_LIQUID_GLASS_SETTINGS, 2, true),
      ir.uniformsFromLiquidGlassSettings(ir.DEFAULT_LIQUID_GLASS_SETTINGS, 1, false, 14),
      ir.uniformsFromLiquidGlassSettings(ir.DEFAULT_LIQUID_GLASS_SETTINGS, 3, true, 999),
    ],
    continuousRatio: [1.4, 1.5, 2].map((e) => ir.superellipseToContinuousRadiusRatio(e)),
    corners: ir.corners(26, 'superellipse', 1.4),
    spectrum: {
      dark: ir.deriveThemeSpectrum(undefined, 'dark'),
      light: ir.deriveThemeSpectrum(undefined, 'light'),
    },
  });
}
