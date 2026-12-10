/* SPDX-License-Identifier: GPL-3.0-or-later. */
import { resolvePreset, resolveTheme } from '@kgx/theme';
import { aero, aeroDark, aeroSeven, aeroVista } from '@kgx/theme-aero';
import { base } from '@kgx/theme-base';
import { classic, classic95, classic98, classic2000 } from '@kgx/theme-classic';
import { heroui } from '@kgx/theme-heroui';
import { luna, lunaBlue, lunaOlive, lunaSilver } from '@kgx/theme-luna';
import { metro } from '@kgx/theme-metro';
import { mizu } from '@kgx/theme-mizu';
import { shadcn } from '@kgx/theme-shadcn';
import type { DesignSource } from '@kgx/ui';

export const families = [
  { theme: mizu, presets: [] },
  { theme: base, presets: [] },
  { theme: classic, presets: [classic95, classic98, classic2000] },
  { theme: luna, presets: [lunaBlue, lunaOlive, lunaSilver] },
  { theme: aero, presets: [aeroVista, aeroSeven, aeroDark] },
  { theme: metro, presets: [] },
  { theme: shadcn, presets: [] },
  { theme: heroui, presets: [] },
] as const;

export function themeAppearance(source: DesignSource): 'light' | 'dark' {
  return (source.kind === 'kgx.theme-preset' ? resolvePreset(source) : resolveTheme(source))
    .appearance;
}
