/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/*
 * Ported from Haus packages/ui/test/controls/picker-gpui.test.tsx (Haus `main` @ dec03d2e).
 * Differences: runs in-process against `src/` with `KGX_CONTENT_HOST` (Haus spawned Node against
 * its `dist/` with `HAUS_CONTENT_HOST`, which only adds Haus's canvas and filmstrip leaves).
 * Needs the native test renderer (`hasNativeTestRenderer`); skipped without it, as in Haus.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import {
  ActionMenu,
  Button,
  Combobox,
  KgxPopover,
  KgxScrollArea,
  KgxUiProvider,
  Select,
} from '@kgx/ui';
import { px } from '@kgx/ir';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const h = React.createElement;
const native = process.platform === 'darwin' && hasNativeTestRenderer;
const ITEMS = Array.from({ length: 12 }, (_, idx) => ({
  value: `opt-${idx}`,
  label: `Option ${idx}`,
}));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Styled = { readonly style: Readonly<Record<string, unknown>> } | undefined;
const glassOf = (element: Styled): Record<string, unknown> => {
  const glass = element?.style.liquidGlass;
  if (typeof glass !== 'object' || glass === null) throw new Error('no Liquid Glass on element');
  return Object.fromEntries(Object.entries(glass));
};

describe('KGX engine Select and Combobox', () => {
  it.skipIf(!native)(
    'match Button glass optics, animate their exit, toggle on trigger clicks and place the popover by space',
    async () => {
      const testRoot = createTestRoot({ width: 900, height: 640 });
      const { renderer } = testRoot;
      const bounds = (testId: string) => {
        const element = renderer.findByTestId(testId);
        const box = element ? renderer.getElementBounds(element.id) : null;
        if (!box) throw new Error(`no bounds for ${testId}`);
        return box;
      };
      try {
        const tree = (
          mode: 'dark' | 'light',
          selectOpen: boolean,
          comboOpen: boolean,
          reduced = false,
        ) =>
          h(
            KgxUiProvider,
            { mode, contentHost: KGX_CONTENT_HOST, reducedMotion: reduced },
            h(
              'div',
              {
                style: {
                  width: 900,
                  height: 640,
                  padding: 24,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                },
              },
              h(Button, { id: 'ref-glass-btn', variant: 'glass' }, 'Glass'),
              h(Select, { id: 'engine-select', open: selectOpen, value: 'opt-0', items: ITEMS }),
              h(Combobox, { id: 'engine-combo', open: comboOpen, value: 'opt-0', items: ITEMS }),
            ),
          );

        // Popover glass: Button optics with the theme's opaque menu tint, no fill, no shadow.
        testRoot.render(tree('dark', true, true, true));
        const button = renderer.findByTestId('ref-glass-btn');
        const selectDark = renderer.findByTestId('engine-select-popover');
        const comboDark = renderer.findByTestId('engine-combo-popover');
        const {
          cornerRadius: buttonRadius,
          tintColor: _buttonTint,
          tintOpacity: _buttonTintOpacity,
          ...optics
        } = glassOf(button);
        expect(buttonRadius).toBe(999);
        const darkMenu = {
          ...optics,
          cornerRadius: 15.77,
          tintColor: 'rgb(26, 26, 26)',
          tintOpacity: 0.84,
        };
        expect(glassOf(selectDark)).toMatchObject(darkMenu);
        expect(glassOf(comboDark)).toMatchObject(darkMenu);
        for (const element of [button, selectDark, comboDark]) {
          expect(element?.style.boxShadow ?? null).toBeNull();
        }
        expect(selectDark?.style.backgroundColor ?? null).toBeNull();
        expect(comboDark?.style.backgroundColor ?? null).toBeNull();

        testRoot.render(tree('light', true, false, true));
        expect(glassOf(renderer.findByTestId('engine-select-popover'))).toMatchObject({
          tintColor: 'rgb(255, 255, 255)',
          tintOpacity: 0.84,
          isDark: false,
        });

        // Closing with motion keeps the popover mounted until its spring settles.
        testRoot.render(tree('dark', true, false));
        await wait(260);
        renderer.flush();
        testRoot.render(tree('dark', false, false));
        expect(renderer.findByTestId('engine-select-popover')).toBeDefined();
        await wait(420);
        renderer.flush();
        expect(renderer.findByTestId('engine-select-popover')).toBeUndefined();

        // Uncontrolled Select: a click opens; a click while open closes without the outside
        // press reopening it; a double click while open closes and stays closed.
        const interactive = () =>
          h(
            KgxUiProvider,
            { mode: 'dark', contentHost: KGX_CONTENT_HOST, reducedMotion: false },
            h(
              'div',
              { style: { width: 900, height: 640, padding: 24, display: 'flex' } },
              h(Select, { id: 'interactive-select', value: 'opt-0', items: ITEMS }),
            ),
          );
        testRoot.render(interactive());
        const trigger = bounds('interactive-select');
        const cx = trigger.x + trigger.width * 0.5;
        const cy = trigger.y + trigger.height * 0.5;
        const clickTrigger = async (waitMs: number) => {
          renderer.nativeSimulateMouseDown(cx, cy, 0);
          renderer.nativeSimulateMouseUp(cx, cy, 0);
          if (waitMs > 0) await wait(waitMs);
          renderer.flush();
        };
        const open = () => renderer.findByTestId('interactive-select-popover') !== undefined;

        await clickTrigger(220);
        expect(open()).toBe(true);
        // Glyph caches must not keep the alpha of the first fade frame, and re-rendering the
        // parent must leave the settled menu text fully visible.
        for (let i = 0; i < 5; i++) {
          testRoot.render(interactive());
          renderer.flush();
          await wait(30);
        }
        const row = bounds('interactive-select-opt-opt-1');
        const shots = mkdtempSync(join(tmpdir(), 'kgx-picker-alpha-'));
        let opaqueTextPixels = 0;
        try {
          const shot = join(shots, 'open.png');
          renderer.captureScreenshot(shot);
          const image = await loadImage(shot);
          const canvas = createCanvas(image.width, image.height);
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          const ratio = image.width / 900;
          const pixels = context.getImageData(
            Math.ceil((row.x + 20) * ratio),
            Math.ceil((row.y + 4) * ratio),
            Math.floor((row.width - 40) * ratio),
            Math.floor((row.height - 8) * ratio),
          ).data;
          for (let i = 0; i < pixels.length; i += 4) {
            const [r = 0, g = 0, b = 0] = [pixels[i], pixels[i + 1], pixels[i + 2]];
            if (r > 225 && g > 225 && b > 225) opaqueTextPixels++;
          }
        } finally {
          rmSync(shots, { recursive: true });
        }
        expect(opaqueTextPixels).toBeGreaterThan(30);

        await clickTrigger(420);
        expect(open()).toBe(false);
        await clickTrigger(220);
        expect(open()).toBe(true);
        await clickTrigger(40);
        await clickTrigger(420);
        expect(open()).toBe(false);

        // In the lower half of the viewport the popover opens above its trigger, even if it fits
        // below.
        testRoot.render(
          h(
            KgxUiProvider,
            {
              mode: 'dark',
              contentHost: KGX_CONTENT_HOST,
              viewport: { width: 900, height: 640 },
              reducedMotion: true,
            },
            h(
              'div',
              {
                style: {
                  width: 900,
                  height: 640,
                  padding: 24,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                },
              },
              h(Select, {
                id: 'lower-select',
                open: true,
                value: 'opt-0',
                items: ITEMS.slice(0, 3),
              }),
            ),
          ),
        );
        const lowerTrigger = bounds('lower-select');
        const lowerPopover = bounds('lower-select-popover');
        expect(lowerPopover.y + lowerPopover.height).toBeLessThanOrEqual(lowerTrigger.y);

        // Scrolling an ancestor re-evaluates placement: above while low, below once scrolled up.
        const scrollRef: { current: { scrollTo?: (options: ScrollToOptions) => void } | null } = {
          current: null,
        };
        testRoot.render(
          h(
            KgxUiProvider,
            {
              mode: 'dark',
              contentHost: KGX_CONTENT_HOST,
              viewport: { width: 900, height: 640 },
              reducedMotion: true,
            },
            h(
              KgxScrollArea,
              {
                id: 'outer-scroll',
                scrollRef,
                style: { layout: { width: px(900), height: px(640) } },
              },
              h(
                'div',
                {
                  style: {
                    width: 900,
                    height: 1400,
                    flexShrink: 0,
                    paddingTop: 480,
                    paddingLeft: 24,
                    display: 'flex',
                    flexDirection: 'column',
                  },
                },
                h(Select, {
                  id: 'scroll-select',
                  open: true,
                  value: 'opt-0',
                  items: ITEMS.slice(0, 3),
                }),
              ),
            ),
          ),
        );
        const beforeTrigger = bounds('scroll-select');
        const beforePopover = bounds('scroll-select-popover');
        expect(beforePopover.y + beforePopover.height).toBeLessThanOrEqual(beforeTrigger.y);
        scrollRef.current?.scrollTo?.({ top: 440, behavior: 'instant' });
        renderer.flush();
        renderer.dispatchNativeEvents();
        await wait(60);
        renderer.flush();
        const afterTrigger = bounds('scroll-select');
        expect(bounds('scroll-select-popover').y).toBeGreaterThanOrEqual(
          afterTrigger.y + afterTrigger.height,
        );
      } finally {
        testRoot.unmount();
      }
    },
    20_000,
  );

  it.skipIf(!native)(
    'flips horizontal popovers near the right edge and anchors top-placed ActionMenu above its trigger',
    async () => {
      const testRoot = createTestRoot({ width: 900, height: 640 });
      const { renderer } = testRoot;
      try {
        testRoot.render(
          h(
            KgxUiProvider,
            {
              mode: 'dark',
              contentHost: KGX_CONTENT_HOST,
              viewport: { width: 900, height: 640, reducedMotion: true },
            },
            h(
              'div',
              { style: { position: 'relative', width: 900, height: 640 } },
              h(
                'div',
                { style: { position: 'absolute', left: 780, top: 80, width: 100, height: 32 } },
                h(
                  KgxPopover,
                  {
                    id: 'right-flip-popover',
                    open: true,
                    placement: 'right',
                    placementStrategy: 'flip',
                    onOpenChange: () => undefined,
                    trigger: h('div', {
                      testId: 'right-flip-trigger',
                      style: { width: 100, height: 32 },
                    }),
                  },
                  h('div', { style: { width: 180, height: 80 } }),
                ),
              ),
              h(
                'div',
                { style: { position: 'absolute', left: 360, top: 580, width: 64, height: 48 } },
                h(ActionMenu, {
                  id: 'bottom-top-menu',
                  open: true,
                  placement: 'top',
                  align: 'start',
                  items: [{ label: 'Open' }, { label: 'Quit' }],
                  trigger: h('div', {
                    testId: 'bottom-top-trigger',
                    style: { width: 64, height: 48 },
                  }),
                }),
              ),
            ),
          ),
        );
        renderer.flush();
        renderer.dispatchNativeEvents();
        await wait(40);
        renderer.flush();

        const rightTrigger = renderer.findByTestId('right-flip-trigger');
        const rightPopover = renderer.findByTestId('right-flip-popover');
        expect(rightTrigger).toBeDefined();
        expect(rightPopover).toBeDefined();
        const rightTriggerBounds = renderer.getElementBounds(rightTrigger!.id);
        const rightPopoverBounds = renderer.getElementBounds(rightPopover!.id);
        expect(rightTriggerBounds).toBeTruthy();
        expect(rightPopoverBounds).toBeTruthy();
        expect(rightPopoverBounds!.x + rightPopoverBounds!.width).toBeLessThanOrEqual(
          rightTriggerBounds!.x,
        );

        const bottomTrigger = renderer.findByTestId('bottom-top-trigger');
        const bottomMenu = renderer.findByTestId('bottom-top-menu');
        expect(bottomTrigger).toBeDefined();
        expect(bottomMenu).toBeDefined();
        const bottomTriggerBounds = renderer.getElementBounds(bottomTrigger!.id);
        const bottomMenuBounds = renderer.getElementBounds(bottomMenu!.id);
        expect(bottomTriggerBounds).toBeTruthy();
        expect(bottomMenuBounds).toBeTruthy();
        expect(bottomMenuBounds!.y + bottomMenuBounds!.height).toBeLessThanOrEqual(
          bottomTriggerBounds!.y,
        );
      } finally {
        testRoot.unmount();
      }
    },
    10_000,
  );
});
