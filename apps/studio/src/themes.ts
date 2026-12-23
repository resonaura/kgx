/* SPDX-License-Identifier: Apache-2.0. */
import { resolvePreset, resolveTheme } from '@kgx/theme';
import { acryl } from '@kgx/theme-acryl';
import { aero, aeroDark, aeroSeven, aeroVista } from '@kgx/theme-aero';
import { base } from '@kgx/theme-base';
import { classic, classic95, classic98, classic2000 } from '@kgx/theme-classic';
import { fluent } from '@kgx/theme-fluent';
import { silk } from '@kgx/theme-silk';
import { luna, lunaBlue, lunaOlive, lunaSilver } from '@kgx/theme-luna';
import { metro } from '@kgx/theme-metro';
import { mizu } from '@kgx/theme-mizu';
import type { DesignSource } from '@kgx/ui';

export const families = [
  { theme: mizu, presets: [] },
  { theme: base, presets: [] },
  { theme: classic, presets: [classic95, classic98, classic2000] },
  { theme: luna, presets: [lunaBlue, lunaOlive, lunaSilver] },
  { theme: aero, presets: [aeroVista, aeroSeven, aeroDark] },
  { theme: metro, presets: [] },
  { theme: acryl, presets: [] },
  { theme: fluent, presets: [] },
  { theme: silk, presets: [] },
] as const;

export function themeAppearance(source: DesignSource): 'light' | 'dark' {
  return (source.kind === 'kgx.theme-preset' ? resolvePreset(source) : resolveTheme(source))
    .appearance;
}
