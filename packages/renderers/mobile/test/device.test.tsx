// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

/** What a native window adds to a browser one: its own animations, the back button, safe areas. */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Keyboard } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultShaderRegistry, DEFAULT_VIEWPORT, Theme, type UiMotionSpec } from '@kgx/ir';
import type { RenderContext, UiContentHost } from '@kgx/host';

vi.mock('react-native', async () => import('react-native-web'));
vi.mock('react-native-svg', () => ({ SvgXml: () => null }));
vi.mock('expo-gl', () => ({}));

const { NativeAdaptiveSource, REACT_NATIVE_CONTENT_HOST, REACT_NATIVE_HOST } =
  await import('../src/host.js');
const { BackStack } = await import('../src/host/back.js');

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const context: RenderContext = {
  theme: Theme.default.forAppearance('dark'),
  viewport: { ...DEFAULT_VIEWPORT, width: 390, height: 844 },
  shaderRegistry: createDefaultShaderRegistry(),
};
const host = REACT_NATIVE_CONTENT_HOST as Required<UiContentHost>;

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
  vi.restoreAllMocks();
});

const show = (node: React.ReactNode) => act(() => root.render(node));
const find = (selector: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`nothing matches ${selector}`);
  return element;
};

describe('a view that moves', () => {
  const box = (motion: React.ComponentProps<typeof Probe>['motion']) => <Probe motion={motion} />;
  function Probe({ motion }: { readonly motion: UiMotionSpec }) {
    return host.renderBox({ id: 'panel', motion, children: <input id="draft" /> }, context);
  }
  const at = () => getComputedStyle(find('#panel')).transform;

  it('starts at its place, goes to a new one, and keeps what is inside', async () => {
    show(box({ initial: false, animate: { x: 0 }, durationMs: 30 }));
    const draft = find('#draft');
    expect(at()).toContain('translateX(0px)');
    show(box({ initial: false, animate: { x: -390 }, durationMs: 30 }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 120)));
    expect(at()).toContain('translateX(-390px)');
    expect(find('#draft')).toBe(draft);
  });

  // In tests the web implementation jumps to the end, so only the end is checked here.
  it('ends in its place after coming in', async () => {
    show(box({ initial: { y: 600, opacity: 0 }, animate: { y: 0, opacity: 1 }, durationMs: 30 }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 120)));
    expect(at()).toContain('translateY(0px)');
    expect(getComputedStyle(find('#panel')).opacity).toBe('1');
  });
});

describe('going back', () => {
  it('closes the last thing opened first, and says when nothing is left', () => {
    const first = vi.fn();
    const second = vi.fn();
    const stack = new BackStack();
    const removeFirst = stack.add(first);
    const removeSecond = stack.add(second);
    expect(stack.fire()).toBe(true);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    removeSecond();
    stack.fire();
    expect(first).toHaveBeenCalledTimes(1);
    removeFirst();
    expect(stack.fire()).toBe(false);
  });

  it('needs no keyboard events of a browser', () => {
    const listen = vi.spyOn(window, 'addEventListener');
    REACT_NATIVE_HOST.subscribeEscape?.(() => undefined)();
    expect(listen).not.toHaveBeenCalledWith('keydown', expect.anything());
  });
});

describe('the environment of a native window', () => {
  it('reports touch, type size and the safe area the app hands over', () => {
    const source = new NativeAdaptiveSource();
    const changed = vi.fn();
    const stop = source.subscribe(changed);
    source.setSafeArea({ top: 59, right: 0, bottom: 34, left: 0 });
    source.setSafeArea({ top: 59, right: 0, bottom: 34, left: 0 });
    expect(changed).toHaveBeenCalledTimes(1);
    expect(source.get()).toMatchObject({
      safeArea: { top: 59, bottom: 34 },
      input: { active: 'touch' },
      keyboard: 0,
    });
    stop();
  });

  it('forgets a keyboard that closed while no screen was there to hear it', () => {
    const open = vi.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    // The web implementation has no keyboard to measure.
    Object.assign(Keyboard, {
      metrics: () => ({ screenX: 0, screenY: 500, width: 390, height: 344 }),
    });
    const source = new NativeAdaptiveSource();
    source.subscribe(vi.fn())();
    expect(source.get().keyboard).toBe(344);
    open.mockReturnValue(false);
    source.subscribe(vi.fn())();
    expect(source.get().keyboard).toBe(0);
  });
});
