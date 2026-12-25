/* SPDX-License-Identifier: Apache-2.0. */

import { describe, expect, it } from 'vitest';
import { createDefaultShaderRegistry, DEFAULT_VIEWPORT, Theme } from '@kgx/ir';
import type { RenderContext } from '@kgx/host';
import { styleFor } from '../src/style.js';

const context: RenderContext = {
  theme: Theme.default,
  viewport: DEFAULT_VIEWPORT,
  shaderRegistry: createDefaultShaderRegistry(),
};
const scrolling = { layout: { overflowY: 'auto' } } as const;

describe('a box that is not shown', () => {
  it('takes no room and paints nothing, for the engine has no other word for it', () => {
    const style = styleFor({ layout: { display: 'none', width: 'full', height: 200 } }, context);
    expect(style).toMatchObject({
      visibility: 'hidden',
      position: 'absolute',
      width: 0,
      height: 0,
    });
    expect(styleFor({ layout: {} }, context).visibility).toBeUndefined();
  });
});

describe('overscroll of a box that scrolls', () => {
  it('leaves the engine default alone until something asks for another', () => {
    expect(styleFor(scrolling, context).overscroll).toBeUndefined();
  });

  it('takes the overscroll inherited from the provider', () => {
    const inherited: RenderContext = { ...context, overscroll: { response: 0.3 } };
    expect(styleFor(scrolling, inherited).overscroll).toMatchObject({ response: 0.3 });
    expect(styleFor({ layout: {} }, inherited).overscroll).toBeUndefined();
    const off: RenderContext = { ...context, overscroll: false };
    expect(styleFor(scrolling, off).overscroll).toEqual({ maxTravel: 0 });
  });

  it('stops at the edge when motion is reduced', () => {
    const still: RenderContext = {
      ...context,
      viewport: { ...DEFAULT_VIEWPORT, reducedMotion: true },
    };
    expect(styleFor(scrolling, still).overscroll).toEqual({ maxTravel: 0 });
  });
});
