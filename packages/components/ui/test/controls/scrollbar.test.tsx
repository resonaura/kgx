// @vitest-environment happy-dom
/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scrollbarContract } from '@kgx/contracts';
import { colorToken, pct, px } from '@kgx/ir';
import { KGX_DOM_SCROLLBAR_CSS } from '@kgx/renderer-dom';
import { aero } from '@kgx/theme-aero';
import { base } from '@kgx/theme-base';
import { classic } from '@kgx/theme-classic';
import { luna } from '@kgx/theme-luna';
import { metro } from '@kgx/theme-metro';
import { mizu } from '@kgx/theme-mizu';
import { silk } from '@kgx/theme-silk';
import { resolveTheme, type KgxTheme } from '@kgx/theme';
import {
  Box,
  KgxUiProvider,
  ScrollView,
  computeThumbGeometry,
  resolveScrollableAxes,
  resolveScrollbarConfig,
  splitScrollContainerStyles,
} from '../../src/index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mockOverflowElement(
  el: HTMLElement,
  dims: { clientHeight: number; scrollHeight: number; clientWidth?: number; scrollWidth?: number },
): void {
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: dims.clientHeight });
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: dims.scrollHeight });
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: dims.clientWidth ?? 240 });
  Object.defineProperty(el, 'scrollWidth', { configurable: true, value: dims.scrollWidth ?? 240 });
}

describe('Custom theme-aware overlay scrollbar', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    vi.useRealTimers();
    act(() => root.unmount());
    host.remove();
  });

  it('computes proportional clamped thumb geometry accurately', () => {
    expect(
      computeThumbGeometry({ offset: 0, viewportSize: 200, contentSize: 200 }, 194, 28).scrollable,
    ).toBe(false);

    const mid = computeThumbGeometry(
      { offset: 400, viewportSize: 200, contentSize: 1000 },
      200,
      28,
    );
    expect(mid.scrollable).toBe(true);
    expect(mid.thumbLength).toBe(40);
    expect(mid.thumbOffset).toBe(80);

    const tiny = computeThumbGeometry(
      { offset: 5000, viewportSize: 100, contentSize: 10000 },
      100,
      28,
    );
    expect(tiny.thumbLength).toBe(28);
    expect(tiny.thumbOffset).toBe(36);
  });

  it('resolves style-system overflow axes and scrollbar config cleanly', () => {
    expect(resolveScrollableAxes({ layout: { overflow: 'auto' } }, 1024)).toEqual({
      vertical: true,
      horizontal: true,
    });
    expect(
      resolveScrollableAxes({ layout: { overflowY: 'scroll', overflowX: 'hidden' } }, 1024),
    ).toEqual({
      vertical: true,
      horizontal: false,
    });

    const cfg = resolveScrollbarConfig(
      {
        layout: {
          overflowY: 'auto',
          scrollbarVisibility: 'always',
          scrollbar: { sizePx: 7, radiusPx: 999 },
        },
      },
      1024,
    );
    expect(cfg.visibility).toBe('always');
    expect(cfg.spec.sizePx).toBe(7);

    const split = splitScrollContainerStyles(
      {
        layout: { maxHeight: px(280), overflowY: 'auto' },
        border: { width: 1, style: 'solid', color: colorToken('border') },
      },
      1024,
      { vertical: true, horizontal: false },
    );
    expect(split.frameStyle.layout?.overflow).toBe('hidden');
    expect(split.frameStyle.border?.width).toBe(1);
    expect(split.viewportStyle.border).toBeUndefined();
    expect(split.viewportStyle.layout?.maxHeight).toEqual(px(280));
    expect(split.viewportStyle.layout?.overflowY).toBe('auto');
    // A share of the frame would be a share of the share the frame has already.
    const share = splitScrollContainerStyles({ layout: { maxHeight: pct(50) } }, 1024, {
      vertical: true,
      horizontal: false,
    });
    expect(share.frameStyle.layout?.maxHeight).toEqual(pct(50));
    expect(share.viewportStyle.layout?.maxHeight).toBeUndefined();
  });

  it('hides native scrollbars via injected CSS and works reliably under React StrictMode', () => {
    expect(KGX_DOM_SCROLLBAR_CSS).toContain('scrollbar-width: none');
    expect(KGX_DOM_SCROLLBAR_CSS).toContain('::-webkit-scrollbar');

    vi.useFakeTimers();
    const scrollRef = React.createRef<HTMLDivElement>();

    act(() => {
      root.render(
        <React.StrictMode>
          <KgxUiProvider mode="dark">
            <ScrollView
              scrollRef={scrollRef}
              scrollbar={{ hideDelayMs: 500 }}
              style={{ layout: { height: px(160) } }}
            >
              <div style={{ height: 800 }}>Long content</div>
            </ScrollView>
          </KgxUiProvider>
        </React.StrictMode>,
      );
    });

    const viewport = scrollRef.current!;
    expect(viewport).toBeTruthy();
    expect(viewport.getAttribute('data-kgx-kind')).toBe('scroll');
    expect(document.head.querySelector('style[data-kgx-scrollbar-css]')).toBeTruthy();
    mockOverflowElement(viewport, { clientHeight: 160, scrollHeight: 800 });

    act(() => {
      viewport.scrollTop = 120;
      viewport.dispatchEvent(new Event('scroll'));
    });

    const bar = host.querySelector<HTMLElement>('[role="scrollbar"][data-orientation="vertical"]');
    expect(bar).toBeTruthy();
    expect(bar!.getAttribute('data-visibility')).toBe('whenScrolling');
    expect(bar!.getAttribute('data-visible')).toBe('true');

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(bar!.getAttribute('data-visible')).toBe('false');
  });

  it('moves its thumb by the layer alone, also once it is there again', () => {
    vi.useFakeTimers();
    const boxRef = React.createRef<HTMLDivElement>();
    const commits = vi.fn();
    act(() => {
      root.render(
        <React.Profiler id="box" onRender={commits}>
          <KgxUiProvider mode="dark">
            <Box boxRef={boxRef} style={{ layout: { height: px(200), overflowY: 'auto' } }} />
          </KgxUiProvider>
        </React.Profiler>,
      );
    });
    const viewport = boxRef.current!;
    const scrollTo = (top: number, scrollHeight = 1000) =>
      act(() => {
        mockOverflowElement(viewport, { clientHeight: 200, scrollHeight });
        viewport.scrollTop = top;
        viewport.dispatchEvent(new Event('scroll'));
      });
    const thumb = () => host.querySelector<HTMLElement>('[data-kgx-kind="scrollbar-thumb"]');
    scrollTo(1);
    commits.mockClear();
    for (const top of [100, 200, 400]) scrollTo(top);
    expect(commits).not.toHaveBeenCalled();
    expect(thumb()?.style.transform).toContain('79px'); // Half of a track of 196 less a thumb of 39.
    scrollTo(0, 200);
    expect(thumb()).toBeNull();
    scrollTo(400);
    expect(thumb()?.style.transform).toContain('79px');
  });

  it('upgrades Box with style.layout.overflow="auto" automatically and supports track click jump', () => {
    const boxRef = React.createRef<HTMLDivElement>();

    act(() => {
      root.render(
        <KgxUiProvider mode="light">
          <Box
            boxRef={boxRef}
            style={{
              layout: {
                height: px(200),
                overflowY: 'auto',
                scrollbarVisibility: 'always',
                scrollbar: { sizePx: 8, radiusPx: 999, thumbColor: colorToken('accent') },
              },
            }}
          >
            <div style={{ height: 1000 }}>Scrollable Box</div>
          </Box>
        </KgxUiProvider>,
      );
    });

    const viewport = boxRef.current!;
    expect(viewport.getAttribute('data-kgx-scroll-viewport')).toBe('true');
    mockOverflowElement(viewport, { clientHeight: 200, scrollHeight: 1000 });
    const scrollToSpy = vi
      .spyOn(viewport, 'scrollTo')
      .mockImplementation((arg?: ScrollToOptions | number, y?: number) => {
        if (typeof arg === 'number') {
          if (typeof y === 'number') viewport.scrollTop = y;
          return;
        }
        if (typeof arg?.top === 'number') viewport.scrollTop = arg.top;
      });

    act(() => {
      viewport.dispatchEvent(new Event('scroll'));
    });

    const bar = host.querySelector<HTMLElement>('[role="scrollbar"][data-orientation="vertical"]');
    expect(bar).toBeTruthy();
    expect(bar!.getAttribute('data-visible')).toBe('true');

    vi.spyOn(bar!, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      right: 8,
      bottom: 194,
      width: 8,
      height: 194,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    act(() => {
      bar!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, clientY: 150, pointerId: 1 }),
      );
    });
    expect(scrollToSpy).toHaveBeenCalled();
    expect(viewport.scrollTop).toBeGreaterThan(200);

    const thumb = host.querySelector<HTMLElement>('[data-kgx-kind="scrollbar-thumb"]');
    expect(thumb).toBeTruthy();
    const startTop = viewport.scrollTop;
    act(() => {
      thumb!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, clientY: 130, pointerId: 2 }),
      );
    });
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, clientY: 165, pointerId: 2 }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, clientY: 165, pointerId: 2 }),
      );
    });
    expect(viewport.scrollTop).toBeGreaterThan(startTop);
  });

  it('skins scrollbarContract across all theme families cleanly', () => {
    const themes: readonly [string, KgxTheme, number][] = [
      ['base', base, 0],
      ['classic', classic, 0],
      ['metro', metro, 0],
      ['luna', luna, 3],
      ['aero', aero, 3],
      ['silk', silk, 999],
      ['mizu', mizu, 999],
    ];

    for (const [name, theme, expectedRadius] of themes) {
      const resolved = resolveTheme(theme);
      const thumb = resolved.component(scrollbarContract.name).slot('thumb');
      expect(thumb.state, name).toBe('bound');
      if (thumb.state === 'bound' && thumb.binding.kind === 'style') {
        expect(thumb.binding.style.corners?.topLeft, name).toBe(expectedRadius);
      }
      act(() => {
        root.render(
          <KgxUiProvider design={theme}>
            <ScrollView scrollbarVisibility="always" style={{ layout: { height: px(120) } }}>
              <div>{name}</div>
            </ScrollView>
          </KgxUiProvider>,
        );
      });
      expect(host.querySelector('[data-kgx-kind="scroll-frame"]')).toBeTruthy();
    }
  });
});
