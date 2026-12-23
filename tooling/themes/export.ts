/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Exports every built-in KGX theme and preset as deterministic schema-v1 JSON into
 * `crates/engine/packages/charts/themes/` so native/multi-language hosts (Rust, Python,
 * C++, C#, Go) render identical colors, radii, fonts, tokens, and materials.
 *
 *   node tooling/themes/export.ts          # write theme JSON snapshots
 *   node tooling/themes/export.ts --check  # fail if any snapshot has drifted
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  exportThemeData,
  resolvePreset,
  resolveTheme,
  type ExportedThemeData,
  type KgxTheme,
  type ThemePreset,
  type ThemeSelection,
} from '../../packages/core/theme/dist/index.js';
import { aero, aeroDark, aeroSeven, aeroVista } from '../../packages/themes/aero/dist/index.js';
import { base } from '../../packages/themes/base/dist/index.js';
import {
  classic,
  classic2000,
  classic95,
  classic98,
} from '../../packages/themes/classic/dist/index.js';
import { silk } from '../../packages/themes/silk/dist/index.js';
import { luna, lunaBlue, lunaOlive, lunaSilver } from '../../packages/themes/luna/dist/index.js';
import { metro } from '../../packages/themes/metro/dist/index.js';
import { mizu } from '../../packages/themes/mizu/dist/index.js';

export interface ExportedThemeEntry {
  readonly slug: string;
  readonly aliases: readonly string[];
  readonly data: ExportedThemeData;
}

export interface ExportedThemeFamilyFile {
  readonly family: string;
  readonly entries: readonly ExportedThemeEntry[];
}

const ROOT = resolve(import.meta.dirname, '../..');
export const THEMES_OUT_DIR = join(ROOT, 'crates/engine/packages/charts/themes');

function entryFromTheme(
  slug: string,
  aliases: readonly string[],
  theme: KgxTheme,
  selection: ThemeSelection,
): ExportedThemeEntry {
  return {
    slug,
    aliases,
    data: exportThemeData(resolveTheme(theme, selection)),
  };
}

function entryFromPreset(
  slug: string,
  aliases: readonly string[],
  preset: ThemePreset,
  selection?: ThemeSelection,
): ExportedThemeEntry {
  return {
    slug,
    aliases,
    data: exportThemeData(resolvePreset(preset, selection)),
  };
}

export function buildExportedThemeFamilies(): readonly ExportedThemeFamilyFile[] {
  return [
    {
      family: 'mizu',
      entries: [
        entryFromTheme('mizu-dark', ['mizu', 'mizu:dark', 'mizu-kazumi-dark'], mizu, {
          palette: 'kazumi',
          appearance: 'dark',
        }),
        entryFromTheme('mizu-light', ['mizu:light', 'mizu-kazumi-light'], mizu, {
          palette: 'kazumi',
          appearance: 'light',
        }),
        entryFromTheme('mizu-ocean-dark', ['mizu:ocean', 'mizu-ocean'], mizu, {
          palette: 'ocean',
          appearance: 'dark',
        }),
        entryFromTheme('mizu-ocean-light', ['mizu:ocean:light'], mizu, {
          palette: 'ocean',
          appearance: 'light',
        }),
        entryFromTheme('mizu-warm-dark', ['mizu:warm', 'mizu-warm'], mizu, {
          palette: 'warm',
          appearance: 'dark',
        }),
        entryFromTheme('mizu-warm-light', ['mizu:warm:light'], mizu, {
          palette: 'warm',
          appearance: 'light',
        }),
        entryFromTheme('mizu-graphite-dark', ['mizu:graphite', 'mizu-graphite'], mizu, {
          palette: 'graphite',
          appearance: 'dark',
        }),
        entryFromTheme('mizu-graphite-light', ['mizu:graphite:light'], mizu, {
          palette: 'graphite',
          appearance: 'light',
        }),
      ],
    },
    {
      family: 'base',
      entries: [
        entryFromTheme('base-dark', ['base', 'base:dark'], base, { appearance: 'dark' }),
        entryFromTheme('base-light', ['base:light'], base, { appearance: 'light' }),
      ],
    },
    {
      family: 'aero',
      entries: [
        entryFromPreset(
          'aero-seven-light',
          [
            'aero',
            'aero:light',
            'aero-seven',
            'frutiger-aero',
            'frutiger-aero:light',
            'frutiger-aero-sky',
          ],
          aeroSeven,
        ),
        entryFromPreset(
          'aero-vista-light',
          ['aero-vista', 'aero:vista', 'frutiger-aero-lagoon'],
          aeroVista,
        ),
        entryFromPreset('aero-dark', ['frutiger-aero-dusk', 'frutiger-aero-dusk:dark'], aeroDark),
        entryFromPreset(
          'aero-dusk-light',
          ['aero-dark:light', 'frutiger-aero-dusk:light'],
          aeroDark,
          { appearance: 'light' },
        ),
        entryFromPreset(
          'aero-seven-dark',
          ['aero:dark', 'frutiger-aero:dark', 'frutiger-aero-sky:dark'],
          aeroSeven,
          { appearance: 'dark' },
        ),
        entryFromTheme('aero-vista-dark', ['aero:vista:dark', 'frutiger-aero-lagoon:dark'], aero, {
          variant: 'vista',
          appearance: 'dark',
        }),
      ],
    },
    {
      family: 'classic',
      entries: [
        entryFromPreset(
          'classic-95-light',
          ['classic-95', 'classic:95', 'rivet-pewter'],
          classic95,
        ),
        entryFromPreset(
          'classic-98-light',
          ['classic-98', 'classic:98', 'rivet', 'rivet:light', 'rivet-mist'],
          classic98,
        ),
        entryFromPreset(
          'classic-2000-light',
          ['classic', 'classic:light', 'classic-2000', 'classic:2000', 'rivet-slate'],
          classic2000,
        ),
        entryFromTheme(
          'classic-dark',
          ['classic:dark', 'classic-98-dark', 'classic:98:dark', 'rivet:dark', 'rivet-mist:dark'],
          classic,
          { appearance: 'dark' },
        ),
        entryFromPreset('classic-95-dark', ['classic:95:dark', 'rivet-pewter:dark'], classic95, {
          appearance: 'dark',
        }),
        entryFromPreset(
          'classic-2000-dark',
          ['classic:2000:dark', 'rivet-slate:dark'],
          classic2000,
          { appearance: 'dark' },
        ),
      ],
    },
    {
      family: 'luna',
      entries: [
        entryFromPreset(
          'luna-blue-light',
          [
            'luna',
            'luna:light',
            'luna-blue',
            'luna:blue',
            'meadow',
            'meadow:light',
            'meadow-azure',
          ],
          lunaBlue,
        ),
        entryFromPreset(
          'luna-olive-light',
          ['luna-olive', 'luna:olive', 'meadow-olive'],
          lunaOlive,
        ),
        entryFromPreset(
          'luna-silver-light',
          ['luna-silver', 'luna:silver', 'meadow-silver'],
          lunaSilver,
        ),
        entryFromTheme(
          'luna-dark',
          ['luna:dark', 'luna-blue-dark', 'luna:blue:dark', 'meadow:dark', 'meadow-azure:dark'],
          luna,
          { appearance: 'dark' },
        ),
        entryFromPreset('luna-olive-dark', ['luna:olive:dark', 'meadow-olive:dark'], lunaOlive, {
          appearance: 'dark',
        }),
        entryFromPreset(
          'luna-silver-dark',
          ['luna:silver:dark', 'meadow-silver:dark'],
          lunaSilver,
          { appearance: 'dark' },
        ),
      ],
    },
    {
      family: 'metro',
      entries: [
        entryFromTheme('metro-dark', ['metro', 'metro:dark', 'mosaic', 'mosaic:dark'], metro, {
          appearance: 'dark',
        }),
        entryFromTheme('metro-light', ['metro:light', 'mosaic:light'], metro, {
          appearance: 'light',
        }),
      ],
    },
    {
      family: 'silk',
      entries: [
        entryFromTheme('silk-light', ['silk', 'silk:light'], silk, { appearance: 'light' }),
        entryFromTheme('silk-dark', ['silk:dark'], silk, { appearance: 'dark' }),
      ],
    },
  ];
}

export function serializeThemeFamily(family: ExportedThemeFamilyFile): string {
  return `${JSON.stringify(family, null, 2)}\n`;
}

function main(): void {
  const check = process.argv.includes('--check');
  const families = buildExportedThemeFamilies();
  mkdirSync(THEMES_OUT_DIR, { recursive: true });
  let drifted = 0;

  for (const family of families) {
    const file = join(THEMES_OUT_DIR, `${family.family}.json`);
    const content = serializeThemeFamily(family);
    const existing = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    if (check) {
      if (existing !== content) {
        console.error(`drifted: ${relative(ROOT, file)}`);
        drifted += 1;
      }
    } else if (existing !== content) {
      writeFileSync(file, content, 'utf8');
      console.log(`wrote ${relative(ROOT, file)} (${family.entries.length} entries)`);
    }
  }

  if (check) {
    if (drifted > 0) {
      console.error(`${drifted} theme snapshot(s) drifted; run: node tooling/themes/export.ts`);
      process.exitCode = 1;
    } else {
      const count = families.reduce((sum, f) => sum + f.entries.length, 0);
      console.log(`themes ok: ${families.length} families (${count} exported themes)`);
    }
  }
}

const isEntry =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntry) main();
