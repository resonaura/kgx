/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Without a `design`, the contracted components must render exactly what Haus 93580b8f renders.
 * Capture: KGX_CAPTURE_HAUS_ROOT=/path/to/haus pnpm vitest run packages/components/ui/test/design
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NativeIrHostAdapter } from '@kazumigx/renderer-native/compilers';
import * as ui from '../../src/index.js';
import { captureKit, type KitModules } from './corpus.js';

const FIXTURE = resolve(import.meta.dirname, '../fixtures/haus-kit.json');
const HAUS_ROOT = process.env.KGX_CAPTURE_HAUS_ROOT;

async function load<T>(path: string): Promise<T> {
  return (await import(pathToFileURL(path).href)) as T;
}

describe('kit preservation without a design (Haus 93580b8f)', () => {
  it.runIf(Boolean(HAUS_ROOT))('captures the Haus kit reference output', async () => {
    const root = resolve(HAUS_ROOT ?? '', 'packages/ui');
    const require = createRequire(resolve(root, 'package.json'));
    const hausUi = await load<KitModules['ui']>(resolve(root, 'src/index.ts'));
    const renderers = await load<{ NativeIrHostAdapter: KitModules['NativeIrHostAdapter'] }>(
      resolve(root, 'src/renderers/native-host.ts'),
    );
    const modules: KitModules = {
      React: await load<typeof React>(require.resolve('react')),
      renderToStaticMarkup: (
        await load<typeof import('react-dom/server')>(require.resolve('react-dom/server'))
      ).renderToStaticMarkup,
      ui: hausUi,
      NativeIrHostAdapter: renderers.NativeIrHostAdapter,
    };
    writeFileSync(FIXTURE, `${JSON.stringify(captureKit(modules), null, 1)}\n`);
  });

  it('renders button, card, input, checkbox, switch and dialog exactly as Haus does', () => {
    expect(existsSync(FIXTURE)).toBe(true);
    const expected: Record<string, string> = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    const actual = captureKit({ React, renderToStaticMarkup, ui, NativeIrHostAdapter });
    expect(Object.keys(actual).length).toBe(Object.keys(expected).length);
    for (const [key, markup] of Object.entries(expected)) expect(actual[key], key).toBe(markup);
  });
});
