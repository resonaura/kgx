/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom

import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WindowFrame } from '../src/frame/frame.js';
import { screen, type Screen } from './fixtures/screen.js';

let shown: Screen | undefined;
afterEach(() => {
  shown?.close();
  shown = undefined;
});

describe('WindowFrame occlusion pruning', () => {
  it('mounts 8 resize grips when visible and omits them when occluded', () => {
    const onFocus = vi.fn();
    const onResize = vi.fn();

    const frame = (occluded: boolean) => (
      <WindowFrame
        title="Notes"
        rect={{ x: 40, y: 50, width: 500, height: 360 }}
        active={false}
        occluded={occluded}
        onFocus={onFocus}
        onResize={onResize}
      >
        <div>content</div>
      </WindowFrame>
    );

    shown = screen(frame(false));
    expect(shown.all('[data-kgx-kind="window-grip"]')).toHaveLength(8);

    shown.render(frame(true));
    expect(shown.all('[data-kgx-kind="window-grip"]')).toHaveLength(0);

    shown.render(frame(false));
    expect(shown.all('[data-kgx-kind="window-grip"]')).toHaveLength(8);
  });
});
