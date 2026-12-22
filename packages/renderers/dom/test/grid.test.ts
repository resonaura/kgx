/* SPDX-License-Identifier: Apache-2.0. */

import { expect, it } from 'vitest';
import { createDefaultShaderRegistry, DEFAULT_VIEWPORT, px, Theme } from '@kgx/ir';
import { compileStyleToReactCss } from '../src/react-dom.js';

const context = {
  theme: Theme.default.forAppearance('dark'),
  viewport: DEFAULT_VIEWPORT,
  shaderRegistry: createDefaultShaderRegistry(),
};
const tracks = (layout: Parameters<typeof compileStyleToReactCss>[0]['layout']) =>
  compileStyleToReactCss({ layout }, context).style.gridTemplateColumns;

it('keeps a fixed number of columns when no width is asked for', () => {
  expect(tracks({ gridColumns: 3, gap: px(12) })).toBe('repeat(3, minmax(0px, 1fr))');
});

it('lets columns wrap once they would get narrower than asked, and never overflows', () => {
  expect(tracks({ gridColumns: 4, gridMinColumnWidth: px(170), gap: px(12) })).toBe(
    'repeat(auto-fill, minmax(min(100%, max(170px, (100% - 3 * 12px) / 4 - 0.1px)), 1fr))',
  );
});
