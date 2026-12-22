// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigationPanes, SolidMaterial, colorToken, px } from '@kgx/ir';
import {
  AdaptiveContainer,
  BrowserAdaptiveSource,
  SafeAreaTaken,
  KgxUiProvider,
  Box,
  KgxDialog,
  useAdaptive,
  useAdaptiveValue,
  useBreakpoint,
  type AdaptiveFacts,
  type AdaptiveSource,
} from '../../src/index.js';
import { foldBetween } from '../../src/adaptive/browser.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

/** Stands in for the browser's layout: the test says how big an element with an id is. */
const sizes = new Map<string, { x?: number; y?: number; width: number; height: number }>();
const observed = new Map<Element, () => void>();
class TestResizeObserver implements ResizeObserver {
  constructor(private readonly notify: ResizeObserverCallback) {}
  observe(element: Element) {
    observed.set(element, () => this.notify([], this));
  }
  unobserve(element: Element) {
    observed.delete(element);
  }
  disconnect() {
    for (const [element] of observed) if (!element.isConnected) observed.delete(element);
  }
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  sizes.clear();
  observed.clear();
  vi.stubGlobal('ResizeObserver', TestResizeObserver);
  const size = (element: Element) => sizes.get(element.id) ?? { width: 0, height: 0 };
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function read(
    this: HTMLElement,
  ) {
    return size(this).width;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function read(
    this: HTMLElement,
  ) {
    return size(this).height;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function read(
    this: HTMLElement,
  ) {
    const { x = 0, y = 0, width, height } = size(this);
    return new DOMRect(x, y, width, height);
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function resize(id: string, next: { x?: number; y?: number; width: number; height: number }) {
  sizes.set(id, next);
  act(() => {
    for (const [element, notify] of observed) if (element.id === id) notify();
  });
}

class Source implements AdaptiveSource {
  readonly listeners = new Set<() => void>();
  constructor(private facts: AdaptiveFacts) {}
  get = () => this.facts;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  update(facts: AdaptiveFacts) {
    this.facts = { ...this.facts, ...facts };
    act(() => {
      for (const listener of this.listeners) listener();
    });
  }
}

const window = { viewportWidth: 1200, viewportHeight: 800 };

describe('adaptive containers', () => {
  it('answers to the container and renders again only when the answer changes', () => {
    sizes.set('side', { width: 300, height: 800 });
    const renders = { breakpoint: 0, columns: 0, outside: 0 };
    const Breakpoint = () => {
      renders.breakpoint += 1;
      return <i data-kind="breakpoint">{useBreakpoint()}</i>;
    };
    const Columns = () => {
      renders.columns += 1;
      return <i data-kind="columns">{useAdaptiveValue({ base: 1, md: 2, xl: 4 })}</i>;
    };
    const Outside = () => {
      renders.outside += 1;
      return <i data-kind="outside">{useBreakpoint()}</i>;
    };
    act(() =>
      root.render(
        <KgxUiProvider {...window}>
          <Outside />
          <AdaptiveContainer id="side">
            <Breakpoint />
            <Columns />
          </AdaptiveContainer>
        </KgxUiProvider>,
      ),
    );
    const text = (kind: string) => container.querySelector(`[data-kind="${kind}"]`)?.textContent;
    expect([text('outside'), text('breakpoint'), text('columns')]).toEqual(['lg', 'xs', '1']);

    const before = { ...renders };
    for (let width = 301; width < 560; width += 1) resize('side', { width, height: 800 });
    expect(renders).toEqual(before);

    resize('side', { width: 600, height: 800 });
    expect(text('breakpoint')).toBe('sm');
    expect(renders.outside).toBe(before.outside);
    resize('side', { width: 800, height: 800 });
    expect([text('breakpoint'), text('columns')]).toEqual(['md', '2']);
  });

  it('points responsive styles at the container', () => {
    sizes.set('side', { width: 300, height: 800 });
    act(() =>
      root.render(
        <KgxUiProvider {...window}>
          <AdaptiveContainer id="side">
            <Box id="inside" style={{ responsive: { md: { layout: { width: px(77) } } } }} />
          </AdaptiveContainer>
          <Box id="outside" style={{ responsive: { md: { layout: { width: px(77) } } } }} />
        </KgxUiProvider>,
      ),
    );
    const width = (id: string) => container.querySelector<HTMLElement>(`#${id}`)?.style.width;
    expect(width('outside')).toBe('77px');
    expect(width('inside')).not.toBe('77px');
    resize('side', { width: 900, height: 800 });
    expect(width('inside')).toBe('77px');
  });

  it('keeps a draft, its focus and its caret across every size', () => {
    sizes.set('page', { width: 1100, height: 800 });
    const Editor = () => {
      const panes = useAdaptive(navigationPanes);
      return (
        <>
          <Box style={{ layout: { display: panes === 1 ? 'none' : 'flex' } }}>list</Box>
          <input data-kind="draft" />
        </>
      );
    };
    act(() =>
      root.render(
        <KgxUiProvider {...window}>
          <AdaptiveContainer id="page">
            <Editor />
          </AdaptiveContainer>
        </KgxUiProvider>,
      ),
    );
    const draft = container.querySelector<HTMLInputElement>('[data-kind="draft"]');
    if (!draft) throw new Error('the editor did not render');
    draft.focus();
    draft.value = 'half a thought';
    draft.setSelectionRange(4, 6);
    for (const width of [700, 320, 1500, 500, 1100]) resize('page', { width, height: 800 });
    const after = container.querySelector<HTMLInputElement>('[data-kind="draft"]');
    expect(after).toBe(draft);
    expect(document.activeElement).toBe(draft);
    expect([after?.value, after?.selectionStart, after?.selectionEnd]).toEqual([
      'half a thought',
      4,
      6,
    ]);
  });

  it('nests, and gives each container the insets that reach it', () => {
    const source = new Source({ safeArea: { top: 50, right: 0, bottom: 30, left: 0 } });
    sizes.set('outer', { x: 0, y: 0, width: 1200, height: 800 });
    sizes.set('inner', { x: 0, y: 400, width: 400, height: 400 });
    const seen: Record<string, unknown> = {};
    const Probe = ({ name }: { readonly name: string }) => {
      seen[name] = useAdaptive((environment) => environment);
      return null;
    };
    act(() =>
      root.render(
        <KgxUiProvider {...window} adaptive={source}>
          <AdaptiveContainer id="outer">
            <Probe name="outer" />
            <AdaptiveContainer id="inner">
              <Probe name="inner" />
            </AdaptiveContainer>
          </AdaptiveContainer>
        </KgxUiProvider>,
      ),
    );
    expect(seen.outer).toMatchObject({ breakpoint: 'lg', safeArea: { top: 50, bottom: 30 } });
    expect(seen.inner).toMatchObject({
      breakpoint: 'xs',
      window: { width: 1200, height: 800 },
      safeArea: { top: 0, bottom: 30 },
      keyboard: 0,
    });
    source.update({ keyboard: 340 });
    expect(seen.inner).toMatchObject({ keyboard: 340 });
  });

  it('gives a dialog the whole window, wherever it was opened from', () => {
    // A phone with a home indicator, and a page scrolled up by two hundred.
    sizes.set('page', { x: 16, y: -200, width: 358, height: 1400 });
    let place = '';
    const Room = () => {
      const { container, safeArea, breakpoint } = useAdaptive((environment) => environment);
      place = `${container.width}x${container.height} ${breakpoint} ${safeArea.bottom}`;
      return null;
    };
    act(() =>
      root.render(
        <KgxUiProvider
          viewportWidth={844}
          viewportHeight={390}
          adaptive={{
            safeArea: { top: 0, right: 0, bottom: 21, left: 0 },
            input: { available: ['touch'], active: 'touch', hover: false },
          }}
          portal={(node) => <div id="over">{node}</div>}
        >
          <AdaptiveContainer id="page">
            <KgxDialog open title="Scene" onClose={() => undefined}>
              <Room />
            </KgxDialog>
          </AdaptiveContainer>
        </KgxUiProvider>,
      ),
    );
    expect(place).toBe('844x390 md 21');
    expect(container.querySelector('#over')).not.toBeNull();
  });

  it('leaves out an edge that a neighbour keeps clear, also after a rotation', () => {
    const source = new Source({ safeArea: { top: 20, right: 0, bottom: 10, left: 59 } });
    const Insets = () => {
      const { top, left } = useAdaptive((environment) => environment.safeArea);
      return <i data-kind="insets">{`${top} ${left}`}</i>;
    };
    act(() =>
      root.render(
        <KgxUiProvider {...window} adaptive={source}>
          <SafeAreaTaken edges={['left']}>
            <Insets />
          </SafeAreaTaken>
        </KgxUiProvider>,
      ),
    );
    const text = () => container.querySelector('[data-kind="insets"]')?.textContent;
    expect(text()).toBe('20 0');
    source.update({ safeArea: { top: 59, right: 0, bottom: 34, left: 7 } });
    expect(text()).toBe('59 0');
  });

  it('polls for a position only while something at the edges makes one matter', () => {
    vi.useFakeTimers();
    const source = new Source({});
    sizes.set('page', { width: 1200, height: 800 });
    act(() =>
      root.render(
        <KgxUiProvider {...window} adaptive={source}>
          <AdaptiveContainer id="page">
            <i />
          </AdaptiveContainer>
        </KgxUiProvider>,
      ),
    );
    expect(vi.getTimerCount()).toBe(0);
    source.update({ keyboard: 300 });
    expect(vi.getTimerCount()).toBe(1);
    source.update({ keyboard: 0 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('switches with the input in use and leaves no listeners behind', () => {
    const source = new Source({
      device: 'tablet',
      input: { available: ['touch', 'pointer'], active: 'touch', hover: false },
    });
    const Size = () => <i>{useAdaptiveValue({ base: 28, input: { touch: 44 } })}</i>;
    act(() =>
      root.render(
        <KgxUiProvider {...window} adaptive={source}>
          <AdaptiveContainer extent={{ width: 400, height: 300 }}>
            <Size />
          </AdaptiveContainer>
        </KgxUiProvider>,
      ),
    );
    expect(container.querySelector('i')?.textContent).toBe('44');
    source.update({ input: { available: ['touch', 'pointer'], active: 'pointer', hover: true } });
    expect(container.querySelector('i')?.textContent).toBe('28');
    act(() => root.render(null));
    expect(source.listeners.size).toBe(0);
  });

  it('shares one environment between nested providers', () => {
    const source = new Source({ device: 'tv' });
    const Device = () => <i>{useAdaptive((environment) => environment.device)}</i>;
    act(() =>
      root.render(
        <KgxUiProvider {...window} adaptive={source}>
          <KgxUiProvider mode="light">
            <Device />
          </KgxUiProvider>
        </KgxUiProvider>,
      ),
    );
    expect(container.querySelector('i')?.textContent).toBe('tv');
    expect(source.listeners.size).toBe(1);
  });

  it('draws in a scope of its own theme inside a container', () => {
    act(() =>
      root.render(
        <KgxUiProvider {...window}>
          <AdaptiveContainer extent={{ width: 320, height: 200 }}>
            <Box id="painted" style={{ material: new SolidMaterial(colorToken('accent')) }} />
          </AdaptiveContainer>
        </KgxUiProvider>,
      ),
    );
    expect(container.querySelector<HTMLElement>('#painted')?.style.backgroundColor).not.toBe('');
  });
});

describe('the browser source', () => {
  it('reads the page, follows the input in use and stops listening', () => {
    const source = new BrowserAdaptiveSource();
    const changed = vi.fn<() => void>();
    const stop = source.subscribe(changed);
    expect(source.get()).toMatchObject({ device: 'browser', direction: 'ltr', textScale: 1 });
    expect(source.get().input?.active).toBe('pointer');
    globalThis.window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    expect(source.get().input?.active).toBe('keyboard');
    globalThis.window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    globalThis.window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse' }));
    expect(source.get().input?.active).toBe('pointer');
    const calls = changed.mock.calls.length;
    expect(calls).toBe(2);
    const probes = () => document.querySelectorAll('body > [aria-hidden="true"]').length;
    expect(probes()).toBe(1);
    stop();
    expect(probes()).toBe(0);
    globalThis.window.dispatchEvent(new Event('resize'));
    expect(changed).toHaveBeenCalledTimes(calls);
  });

  it('finds a fold between two window segments', () => {
    const left = new DOMRect(0, 0, 540, 720);
    expect(foldBetween([left, new DOMRect(560, 0, 540, 720)])).toEqual({
      x: 540,
      y: 0,
      width: 20,
      height: 720,
      occluding: true,
    });
    expect(foldBetween([left, new DOMRect(540, 0, 540, 720)])?.occluding).toBe(false);
    expect(foldBetween([new DOMRect(0, 0, 700, 400), new DOMRect(0, 430, 700, 400)])).toEqual({
      x: 0,
      y: 400,
      width: 700,
      height: 30,
      occluding: true,
    });
    expect(foldBetween([left])).toBeUndefined();
  });
});
