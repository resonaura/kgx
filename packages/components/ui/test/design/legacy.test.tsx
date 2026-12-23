/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Without a `design`, the contracted components keep the markup and the IR recorded in kit.json. It
 * was first taken from Haus 93580b8f; since then the built-in skin has changed on purpose.
 * After such a change, read the difference and record it again:
 * KGX_RECORD_KIT=1 pnpm vitest run packages/components/ui/test/design
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NativeIrHostAdapter } from '@kgx/renderer-mobile/compilers';
import * as ui from '../../src/index.js';
import { captureKit } from './corpus.js';

const FIXTURE = resolve(import.meta.dirname, '../fixtures/kit.json');

describe('kit without a design', () => {
  it('renders button, card, input, checkbox, switch and dialog as recorded', () => {
    const actual = captureKit({ React, renderToStaticMarkup, ui, NativeIrHostAdapter });
    if (process.env.KGX_RECORD_KIT) writeFileSync(FIXTURE, `${JSON.stringify(actual, null, 1)}\n`);
    const expected: Record<string, string> = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    expect(Object.keys(actual)).toEqual(Object.keys(expected));
    for (const [key, markup] of Object.entries(expected)) expect(actual[key], key).toBe(markup);
  });
});
