/* SPDX-License-Identifier: GPL-3.0-or-later. */
import { resolvePreset, resolveTheme } from '@kazumigx/theme';
import { aero, aeroDark, aeroSeven, aeroVista } from '@kazumigx/theme-aero';
import { base } from '@kazumigx/theme-base';
import { classic, classic95, classic98, classic2000 } from '@kazumigx/theme-classic';
import { heroui } from '@kazumigx/theme-heroui';
import { luna, lunaBlue, lunaOlive, lunaSilver } from '@kazumigx/theme-luna';
import { metro } from '@kazumigx/theme-metro';
import { mizu } from '@kazumigx/theme-mizu';
import { shadcn } from '@kazumigx/theme-shadcn';
import type { DesignSource } from '@kazumigx/ui';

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
