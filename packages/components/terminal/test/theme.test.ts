/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveTerminalPalette } from '../src/theme.js';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('@kgx/terminal/theme', () => {
  it('stays free of imports, so browsers can load the palette without the native terminal', () => {
    // The root entry pulls in @kgx/renderer-canvas (koffi, Skia); a web bundle that only needs
    // colours must not.
    expect(read('../src/theme.ts')).not.toMatch(/^\s*(import|export\s.*\sfrom)\s/m);
    const manifest: unknown = JSON.parse(read('../package.json'));
    expect(manifest).toMatchObject({
      exports: { './theme': { types: './src/theme.ts', default: './dist/theme.js' } },
      publishConfig: { exports: { './theme': { default: './dist/theme.js' } } },
    });
  });

  it('resolves a palette from the entry', () => {
    expect(resolveTerminalPalette('dark').background).toMatch(/^#|^rgb/);
  });
});
