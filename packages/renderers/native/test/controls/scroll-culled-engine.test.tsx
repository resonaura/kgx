/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { describe, expect, it } from 'vitest';
import type { PublicInstance } from '@kgx/react';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { px } from '@kgx/ir';
import type { KgxScrollHandle } from '@kgx/host';
import { KgxScrollArea, KgxUiProvider } from '@kgx/ui';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const h = React.createElement;
const native = process.platform === 'darwin' && hasNativeTestRenderer;
const WIDTH = 480;
const HEIGHT = 320;
const SIZE = 48;
const COUNT = 120;

describe('KGX engine scroll area', () => {
  it.skipIf(!native).each(['x', 'y'] as const)(
    'scrolls to a child that culling left out of the frame (%s)',
    (axis) => {
      const testRoot = createTestRoot({ width: WIDTH, height: HEIGHT });
      const { renderer } = testRoot;
      const scroll = React.createRef<KgxScrollHandle>();
      const target = React.createRef<PublicInstance>();
      const across = axis === 'x';
      const tree = (mark: number) =>
        h(
          KgxUiProvider,
          { mode: 'dark', contentHost: KGX_CONTENT_HOST, reducedMotion: true },
          h(
            KgxScrollArea,
            {
              id: `culled-${axis}`,
              orientation: across ? 'horizontal' : 'vertical',
              scrollRef: scroll,
              style: {
                layout: {
                  width: px(WIDTH),
                  height: px(HEIGHT),
                  direction: across ? 'row' : 'column',
                },
              },
            },
            h(
              'div',
              {
                style: {
                  display: 'flex',
                  flexDirection: across ? 'row' : 'column',
                  width: across ? COUNT * SIZE : SIZE,
                  flexShrink: 0,
                },
              },
              Array.from({ length: COUNT }, (_, at) =>
                h('div', {
                  key: at,
                  testId: `item-${at}`,
                  ref: at === 90 ? target : undefined,
                  style: {
                    width: SIZE,
                    height: SIZE,
                    flexShrink: 0,
                    backgroundColor: at === 0 && mark % 2 ? '#444' : '#666',
                  },
                }),
              ),
            ),
          ),
        );
      try {
        // What is far away is left out once the first frames told where everything is.
        for (let mark = 0; mark < 4; mark += 1) {
          testRoot.render(tree(mark));
          renderer.getWindowSize();
        }
        const id = renderer.findByTestId('item-90')?.id;
        if (id === undefined) throw new Error('no item 90');
        expect(renderer.getElementBounds(id)).toBeNull();

        const moved = scroll.current?.scrollElementIntoView(target.current, {
          axis,
          align: 'center',
        });
        expect(moved).toBe(true);
        testRoot.render(tree(4));
        const box = renderer.getElementBounds(id);
        expect(across ? box?.x : box?.y).toBeCloseTo(((across ? WIDTH : HEIGHT) - SIZE) / 2, 0);
      } finally {
        testRoot.unmount();
      }
    },
  );
});
