// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KgxUiProvider, useAdaptive } from '@kgx/ui';
import {
  DEVICES,
  PreviewWindowControls,
  PreviewWindowFrame,
  PreviewWindowProvider,
  previewFacts,
  type DeviceId,
} from '../src/device.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const shown = { part: 100, keyboard: true, rtl: false };

describe('the window of a preview', () => {
  it.each(Object.keys(DEVICES) as DeviceId[])('keeps what is on %s inside of it', (device) => {
    const { window, safeArea, fold, keyboard = 0 } = previewFacts({ ...shown, device });
    if (!window) return;
    expect(keyboard).toBeLessThan(window.height * 0.7);
    expect((safeArea?.left ?? 0) + (safeArea?.right ?? 0)).toBeLessThan(window.width / 2);
    if (fold) expect(fold.x + fold.width).toBeLessThanOrEqual(window.width);
  });

  it('has no keyboard, fold or edges of a device that was chosen before', () => {
    expect(previewFacts({ ...shown, device: 'tv' }).keyboard).toBe(0);
    expect(previewFacts({ ...shown, device: 'phone' }).fold).toBeUndefined();
    expect(previewFacts({ ...shown, device: 'studio' })).toMatchObject({
      safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
      shape: 'rect',
    });
  });

  it('turns the component around, and tells it so', () => {
    let mounted = 0;
    function Told() {
      useState(() => (mounted += 1));
      return <p>{useAdaptive(({ direction }) => direction)}</p>;
    }
    act(() =>
      root.render(
        <KgxUiProvider>
          <PreviewWindowProvider>
            <PreviewWindowControls />
            <PreviewWindowFrame>
              <Told />
            </PreviewWindowFrame>
          </PreviewWindowProvider>
        </KgxUiProvider>,
      ),
    );
    const text = () => container.querySelector('p')?.textContent;
    expect(text()).toBe('ltr');
    const box = [...container.querySelectorAll<HTMLElement>('[role="checkbox"], input')].at(-1);
    act(() => box?.click());
    expect(text()).toBe('rtl');
    expect(mounted).toBe(1);
    // The DOM of the test does not write this property out, but keeps it.
    const turned = [...container.querySelectorAll<HTMLElement>('div')].filter(
      ({ style }) => style.direction === 'rtl',
    );
    expect(turned).toHaveLength(1);
  });
});
