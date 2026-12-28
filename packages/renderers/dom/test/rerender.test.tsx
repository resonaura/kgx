/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom

import type { RenderContext } from '@kgx/host';
import { Theme, createDefaultShaderRegistry } from '@kgx/ir';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOM_HOST_ADAPTER } from '../src/dom-host.js';
import { wrapSurfacePointerEvent } from '../src/dom-pointer.js';
import { DomCanvas } from '../src/dom-media.js';
import { preloadSvgFilterImages } from '../src/shader/svg-filter.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const theme = Theme.default.forAppearance('dark');

function makeContext(): RenderContext {
  return {
    theme,
    viewport: {
      width: 1440,
      height: 900,
      dpr: 2,
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
    },
    shaderRegistry: createDefaultShaderRegistry(),
  };
}

function mount(node: React.ReactElement) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return {
    container,
    rerender: (next: React.ReactElement) => act(() => root.render(next)),
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DOM renderer re-render and compositing stability', () => {
  it('only measures a pointer surface when local coordinates are needed, once per event', () => {
    const surface = document.createElement('div');
    const measure = vi
      .spyOn(surface, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(10, 20, 80, 60));
    const move = () =>
      wrapSurfacePointerEvent({
        currentTarget: surface,
        pointerId: 1,
        pointerType: 'mouse',
        clientX: 25,
        clientY: 42,
        button: 0,
        buttons: 1,
      });
    for (let step = 0; step < 30; step++) expect(move().clientX).toBe(25);
    expect(measure).not.toHaveBeenCalled();
    const event = move();
    expect(event.rect).toEqual({ left: 10, top: 20, width: 80, height: 60 });
    measure.mockReturnValue(new DOMRect(12, 30, 80, 60));
    expect(event.rect.left).toBe(10);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(move().rect.left).toBe(12);
  });

  it('does not loop when DomMeasuredBox receives an inline onBoundsChange callback', () => {
    const ctx = makeContext();
    const calls: number[] = [];
    function Host({ tick }: { readonly tick: number }) {
      const [width, setWidth] = React.useState(0);
      return DOM_HOST_ADAPTER.renderBox(
        {
          dataAttrs: { 'data-tick': String(tick), 'data-width': String(width) },
          onBoundsChange: (bounds) => {
            calls.push(bounds.width);
            setWidth(bounds.width);
          },
        },
        ctx,
      ) as React.ReactElement;
    }

    const mounted = mount(<Host tick={0} />);
    const afterMount = calls.length;
    expect(afterMount).toBeGreaterThanOrEqual(1);
    mounted.rerender(<Host tick={1} />);
    mounted.rerender(<Host tick={2} />);
    mounted.rerender(<Host tick={3} />);
    expect(calls.length).toBe(afterMount);
    mounted.unmount();
  });

  it('does not re-subscribe DomCanvas ResizeObserver on inline onLayout callbacks', () => {
    const ctx = makeContext();
    const observed = vi.fn();
    const disconnected = vi.fn();
    let triggerResize: (() => void) | null = null;
    class FakeResizeObserver {
      constructor(cb: () => void) {
        triggerResize = cb;
      }
      observe() {
        observed();
      }
      disconnect() {
        disconnected();
      }
    }
    let currentRect = { width: 200, height: 100 };
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockImplementation(
      () =>
        ({
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: currentRect.width,
          bottom: currentRect.height,
          width: currentRect.width,
          height: currentRect.height,
          toJSON: () => ({}),
        }) as DOMRect,
    );
    const prevRo = globalThis.ResizeObserver;
    Reflect.set(globalThis, 'ResizeObserver', FakeResizeObserver);
    try {
      const layoutCalls: Array<{ width: number; height: number }> = [];
      function Host({ tick }: { readonly tick: number }) {
        const [, setSize] = React.useState({ width: 0, height: 0 });
        return (
          <DomCanvas
            context={ctx}
            props={{
              width: 200,
              height: 100,
              dataAttrs: { 'data-tick': String(tick) },
              onLayout: (size) => {
                layoutCalls.push(size);
                setSize(size);
              },
            }}
          />
        );
      }

      const mounted = mount(<Host tick={0} />);
      expect(observed).toHaveBeenCalledTimes(1);
      expect(layoutCalls).toEqual([{ width: 200, height: 100 }]);
      mounted.rerender(<Host tick={1} />);
      mounted.rerender(<Host tick={2} />);
      expect(observed).toHaveBeenCalledTimes(1);
      expect(disconnected).not.toHaveBeenCalled();
      expect(layoutCalls).toHaveLength(1);

      currentRect = { width: 320, height: 180 };
      act(() => triggerResize?.());
      expect(layoutCalls.at(-1)).toEqual({ width: 320, height: 180 });
      const afterResize = layoutCalls.length;
      act(() => triggerResize?.());
      expect(layoutCalls.length).toBe(afterResize);
      mounted.unmount();
      expect(disconnected).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.set(globalThis, 'ResizeObserver', prevRo);
    }
  });

  it('omits identity transform on settled DomMotionBox rest states and emits non-identity offsets', () => {
    const ctx = makeContext();
    const renderMotion = (x: number, y: number) =>
      DOM_HOST_ADAPTER.renderBox(
        {
          dataKind: 'rest-motion',
          motion: {
            initial: false,
            animate: { x, y, scale: 1 },
            durationMs: 160,
          },
        },
        ctx,
      ) as React.ReactElement;

    const mounted = mount(renderMotion(0, 0));
    const el = mounted.container.querySelector<HTMLElement>('[data-kgx-kind="rest-motion"]');
    expect(el).not.toBeNull();
    expect(el?.style.transform ?? '').toBe('');

    mounted.rerender(renderMotion(12, 4));
    expect(el?.style.transform).toContain('translate3d(12px, 4px, 0)');
    mounted.unmount();
  });

  it('defers SVG filter readiness until all feImage data URLs decode, then serves from cache', async () => {
    const resolvers: Array<() => void> = [];
    class FakeImage {
      decoding = '';
      src = '';
      complete = false;
      naturalWidth = 0;
      decode(): Promise<void> {
        return new Promise((resolve) => {
          resolvers.push(resolve);
        });
      }
    }
    const prevImage = globalThis.Image;
    Reflect.set(globalThis, 'Image', FakeImage);
    try {
      const spec = {
        key: 'preload-test',
        width: 120,
        height: 48,
        scale: 12,
        dispGUrl: 'data:image/png;base64,kgx-test-g-1',
        dispRUrl: 'data:image/png;base64,kgx-test-r-1',
        dispBUrl: 'data:image/png;base64,kgx-test-b-1',
        colorMatrix: '1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0',
        overlayUrl: 'data:image/png;base64,kgx-test-ov-1',
        additiveUrl: 'data:image/png;base64,kgx-test-add-1',
      };
      const firstReady = vi.fn();
      preloadSvgFilterImages(spec, firstReady);
      expect(resolvers).toHaveLength(5);
      expect(firstReady).not.toHaveBeenCalled();

      for (const resolve of resolvers.slice(0, 4)) resolve();
      await Promise.resolve();
      expect(firstReady).not.toHaveBeenCalled();

      resolvers[4]?.();
      await Promise.resolve();
      expect(firstReady).toHaveBeenCalledTimes(1);

      const secondReady = vi.fn();
      preloadSvgFilterImages(spec, secondReady);
      expect(secondReady).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.set(globalThis, 'Image', prevImage);
    }
  });
});
