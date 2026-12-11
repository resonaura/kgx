/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveColorToCss, resolveColorToSrgb } from '../../packages/core/host/dist/index.js';
import { resolveTheme } from '../../packages/core/theme/dist/index.js';
import { mizu } from '../../packages/themes/mizu/dist/index.js';
import { THEMES_OUT_DIR, buildExportedThemeFamilies, serializeThemeFamily } from './export.js';

describe('exported theme snapshots', () => {
  it('matches @kgx/host sRGB and CSS conversion bit-for-bit for Mizu dark and light', () => {
    const families = buildExportedThemeFamilies();
    const mizuFamily = families.find((f) => f.family === 'mizu');
    expect(mizuFamily).toBeDefined();

    for (const appearance of ['dark', 'light'] as const) {
      const live = resolveTheme(mizu, { palette: 'kazumi', appearance });
      const exported = mizuFamily!.entries.find((e) => e.slug === `mizu-${appearance}`)!.data;
      for (const [token, color] of Object.entries(live.palette.colors)) {
        const hostSrgb = resolveColorToSrgb(color, live.ui);
        const hostCss = resolveColorToCss(color, live.ui, false);
        const got = exported.colors[token as keyof typeof exported.colors];
        expect(got.rgba[0]).toBe(hostSrgb[0]);
        expect(got.rgba[1]).toBe(hostSrgb[1]);
        expect(got.rgba[2]).toBe(hostSrgb[2]);
        expect(got.css).toBe(hostCss);
      }
      expect(exported.chartSeries.length).toBe(live.palette.chartSeries.length);
      live.palette.chartSeries.forEach((color, idx) => {
        expect(exported.chartSeries[idx]!.css).toBe(resolveColorToCss(color, live.ui, false));
      });
    }
  });

  it('keeps committed snapshots in crates/engine/packages/charts/themes in sync', () => {
    const families = buildExportedThemeFamilies();
    const slugs = new Set<string>();
    const aliases = new Set<string>();
    for (const family of families) {
      const onDisk = readFileSync(join(THEMES_OUT_DIR, `${family.family}.json`), 'utf8');
      expect(onDisk).toBe(serializeThemeFamily(family));
      for (const entry of family.entries) {
        expect(slugs.has(entry.slug)).toBe(false);
        slugs.add(entry.slug);
        for (const alias of entry.aliases) {
          expect(aliases.has(alias)).toBe(false);
          aliases.add(alias);
        }
      }
    }
  });
});
