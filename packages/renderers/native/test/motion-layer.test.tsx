// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KazumiGXContext, type NativeRenderer, type StyleDesc } from '@kgx/react';
import type { HostMotionLayerHandle, ImperativeLayerValues } from '@kgx/host';
import { KgxImperativeMotionBox } from '../src/motion-layer.js';
import { KgxAnimatedPressable } from '../src/pressable.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

function createFakeMotionRenderer() {
  const values = new Map<string, number>();
  const renderer: NativeRenderer = {
    applyBatch: () => [],
    setMotionValue(id: string, value: number) {
      values.set(id, value);
    },
    getMotionValue(id: string) {
      return values.get(id) ?? null;
    },
    configureMotionValue(id: string, configJson: string) {
      if (configJson.includes('"remove"')) values.delete(id);
    },
    animateMotionValue(id: string, specJson: string) {
      const parsed = JSON.parse(specJson) as { to?: number };
      if (typeof parsed.to === 'number') values.set(id, parsed.to);
    },
  };
  return { renderer, values };
}

function propsOf(element: Element | null | undefined): Record<string, unknown> {
  const key = element && Object.keys(element).find((name) => name.startsWith('__reactProps$'));
  if (!key) throw new Error('Missing React props on host element');
  return Reflect.get(element, key);
}

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('main');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('KgxImperativeMotionBox', () => {
  it('re-seeds Rust MotionValues across React.Activity hide/show and avoids baking stale scale', () => {
    const { renderer, values } = createFakeMotionRenderer();
    let handle: HostMotionLayerHandle | null = null;
    let setCovered!: (next: boolean) => void;
    let setInitial!: (next: ImperativeLayerValues) => void;

    function Harness() {
      const [covered, _setCovered] = React.useState(false);
      const [initial, _setInitial] = React.useState<ImperativeLayerValues>({
        x: 0,
        y: 0,
        scale: 1,
      });
      setCovered = _setCovered;
      setInitial = _setInitial;
      return (
        <KazumiGXContext.Provider value={{ renderer }}>
          <React.Activity mode={covered ? 'hidden' : 'visible'}>
            <KgxImperativeMotionBox
              initial={initial}
              motionLayerRef={(next) => {
                handle = next;
              }}
              divProps={{ 'data-tile': 'true' }}
              baseStyle={{ width: 64, height: 64 }}
            />
          </React.Activity>
        </KazumiGXContext.Provider>
      );
    }

    act(() => root.render(<Harness />));
    // Magnify then settle at drawn=1.5 (scale=1/1.5), then switch back to drawn=1 (initial scale=1).
    act(() => {
      handle?.set({ x: 0, y: 0, scale: 1 / 1.5 });
    });
    act(() => {
      setInitial({ x: 0, y: 0, scale: 1 });
    });
    act(() => {
      handle?.set({ x: 0, y: 0, scale: 1 });
    });

    const node = container.querySelector('[data-tile="true"]');
    const beforeStyle = propsOf(node).style as StyleDesc;
    // Committed static StyleDesc must NOT carry stale 1/1.5 scale once initial is back to 1.
    expect(beforeStyle.transform?.scale).toBeUndefined();
    const rawBinds = beforeStyle.motionBind;
    const binds = Array.isArray(rawBinds) ? rawBinds : rawBinds ? [rawBinds] : [];
    const scaleBind = binds.find((b) => b.property === 'scale');
    expect(scaleBind).toBeDefined();
    if (!scaleBind) return;
    expect(values.get(scaleBind.sourceId)).toBe(1);

    // Hide Activity (Lock Screen): cleanup removes MotionValues from Rust registry.
    act(() => setCovered(true));
    expect(values.size).toBe(0);

    // Show Activity (Unlock): MotionValues are synchronously re-seeded AND subsequent identical
    // `.set({ scale: 1 })` calls are never dropped by stale sentRef cache.
    act(() => setCovered(false));
    expect(values.get(scaleBind.sourceId)).toBe(1);
    act(() => setCovered(true));
    expect(values.size).toBe(0);
    act(() => setCovered(false));
    act(() => {
      handle?.set({ x: 0, y: 0, scale: 1 });
    });
    expect(values.get(scaleBind.sourceId)).toBe(1);
  });
});

describe('KgxAnimatedPressable', () => {
  it('re-seeds engaged MotionValues when returning from React.Activity hidden mode', () => {
    const { renderer, values } = createFakeMotionRenderer();
    let setCovered!: (next: boolean) => void;

    function Harness() {
      const [covered, _setCovered] = React.useState(false);
      setCovered = _setCovered;
      return (
        <KazumiGXContext.Provider value={{ renderer }}>
          <React.Activity mode={covered ? 'hidden' : 'visible'}>
            <KgxAnimatedPressable
              role="button"
              transitionMs={120}
              resolved={{ opacity: 0.9, transform: { scale: 1 } }}
              nativeHover={{ borderColor: 'rgba(255,255,255,0.2)', opacity: 1 }}
              nativeActive={{ transform: { scale: 0.95 } }}
            />
          </React.Activity>
        </KazumiGXContext.Provider>
      );
    }

    act(() => root.render(<Harness />));
    const button = container.querySelector('[role="button"]');
    act(() => {
      (propsOf(button).onMouseEnter as () => void)();
    });
    expect(values.size).toBe(3);

    act(() => setCovered(true));
    expect(values.size).toBe(0);

    act(() => setCovered(false));
    expect(values.size).toBe(3);
    expect([...values.values()].sort()).toEqual([0, 0.9, 1]);
  });

  it('skips motion removal on unmount once the native window is closed', () => {
    let open = true;
    const removed: string[] = [];
    const renderer: NativeRenderer = {
      applyBatch: () => [],
      isWindowOpen: () => open,
      setMotionValue() {},
      configureMotionValue(id, configJson) {
        if (configJson.includes('"remove"')) removed.push(id);
      },
      animateMotionValue() {},
    };
    let handle: HostMotionLayerHandle | null = null;
    act(() =>
      root.render(
        <KazumiGXContext.Provider value={{ renderer }}>
          <KgxImperativeMotionBox
            initial={{ x: 0, y: 0, scale: 1 }}
            motionLayerRef={(next) => {
              handle = next;
            }}
            divProps={{}}
            baseStyle={{ width: 64, height: 64 }}
          />
          <KgxAnimatedPressable
            role="button"
            transitionMs={120}
            resolved={{ opacity: 0.9, transform: { scale: 1 } }}
            nativeHover={{ opacity: 1 }}
          />
        </KazumiGXContext.Provider>,
      ),
    );
    act(() => {
      handle?.set({ x: 12, y: 24, scale: 1.1 });
      (propsOf(container.querySelector('[role="button"]')).onMouseEnter as () => void)();
    });
    open = false;
    act(() => root.unmount());
    expect(removed).toEqual([]);
    root = createRoot(container);
  });

  it('aborts remaining channel removals cleanly if configureMotionValue throws on unmount', () => {
    let calls = 0;
    const renderer: NativeRenderer = {
      applyBatch: () => [],
      isWindowOpen: () => true,
      setMotionValue() {},
      configureMotionValue() {
        calls += 1;
        throw new Error('The KGX UI thread is not running');
      },
    };
    let handle: HostMotionLayerHandle | null = null;
    act(() =>
      root.render(
        <KazumiGXContext.Provider value={{ renderer }}>
          <KgxImperativeMotionBox
            initial={{ x: 0, y: 0, scale: 1 }}
            motionLayerRef={(next) => {
              handle = next;
            }}
            divProps={{}}
            baseStyle={{ width: 64, height: 64 }}
          />
        </KazumiGXContext.Provider>,
      ),
    );
    act(() => {
      handle?.set({ x: 10, y: 20, scale: 1.2 });
    });
    expect(() => act(() => root.unmount())).not.toThrow();
    expect(calls).toBe(1);
    root = createRoot(container);
  });

  it('binds scale with atomic inputRange divisor when scaleDivisor changes (dock hover re-enter)', () => {
    const { renderer, values } = createFakeMotionRenderer();
    let handle: HostMotionLayerHandle | null = null;
    let setDivisor!: (next: number) => void;

    function Harness() {
      const [divisor, _setDivisor] = React.useState(1);
      setDivisor = _setDivisor;
      return (
        <KazumiGXContext.Provider value={{ renderer }}>
          <KgxImperativeMotionBox
            initial={{ x: 0, y: 0, scale: 1, scaleDivisor: divisor }}
            motionLayerRef={(next) => {
              handle = next;
            }}
            divProps={{ 'data-dock-box': 'true' }}
            baseStyle={{ width: 48 * divisor, height: 48 * divisor }}
          />
        </KazumiGXContext.Provider>
      );
    }

    act(() => root.render(<Harness />));
    act(() => {
      handle?.set({ x: 0, y: 0, scale: 1.25 });
    });
    const readScaleBind = () => {
      const node = container.querySelector('[data-dock-box="true"]');
      const style = propsOf(node).style as StyleDesc;
      const binds = Array.isArray(style.motionBind)
        ? style.motionBind
        : style.motionBind
          ? [style.motionBind]
          : [];
      return { style, scaleBind: binds.find((b) => b.property === 'scale') };
    };

    const atRest = readScaleBind();
    expect(atRest.style.width).toBe(48);
    expect(atRest.scaleBind?.inputRange).toBeUndefined();
    expect(values.get(atRest.scaleBind!.sourceId)).toBe(1.25);

    // Switch drawn divisor 1 -> 1.6 WITHOUT calling handle.set again: width and scale divisor commit atomically.
    act(() => setDivisor(1.6));
    const enlarged = readScaleBind();
    expect(enlarged.style.width).toBeCloseTo(76.8, 4);
    expect(enlarged.scaleBind?.inputRange).toEqual([0, 1.6]);
    expect(enlarged.scaleBind?.outputRange).toEqual([0, 1]);
    expect(enlarged.scaleBind?.clamp).toBe(false);
    expect(values.get(enlarged.scaleBind!.sourceId)).toBe(1.25);

    // Switch back 1.6 -> 1: divisor clears atomically with width returning to 48.
    act(() => setDivisor(1));
    const restored = readScaleBind();
    expect(restored.style.width).toBe(48);
    expect(restored.scaleBind?.inputRange).toBeUndefined();
  });
});
