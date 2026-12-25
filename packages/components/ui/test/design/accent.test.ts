/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { rgba } from '@kgx/ir';
import { resolveColorToSrgb } from '@kgx/host';
import { resolveSwitchThumbColor } from '../../src/styles/controls.js';
import { createKgxUiTheme } from '../support/index.js';

it('keeps the thumb of a switch white on every colour, and dark on an almost white one', () => {
  for (const mode of ['light', 'dark'] as const) {
    const theme = createKgxUiTheme(mode);
    const thumb = (r: number, g: number, b: number, checked = true): number =>
      resolveColorToSrgb(resolveSwitchThumbColor(checked, rgba(r, g, b), theme), theme)[0];
    expect(thumb(255, 204, 0)).toBe(255);
    expect(thumb(0, 122, 255)).toBe(255);
    expect(thumb(255, 255, 255, false)).toBe(255);
    expect(thumb(255, 255, 255)).toBeLessThan(80);
  }
});
