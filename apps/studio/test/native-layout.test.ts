/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import { KgxUiProvider } from '@kgx/ui';
import { mizu } from '@kgx/theme-mizu';
import { Preview, usePreviewNavigation } from '../src/preview.js';
import { StudioShell } from '../src/studio.js';

const native = hasNativeTestRenderer;

function clickCenter(
  renderer: ReturnType<typeof createTestRoot>['renderer'],
  elementId: number,
): void {
  const b = renderer.getElementBounds(elementId);
  expect(b, `Expected bounds for element ${elementId}`).toBeTruthy();
  if (!b) return;
  renderer.nativeSimulateClick(b.x + b.width / 2, b.y + b.height / 2);
  renderer.flush();
}

function measureFirstGridCards(
  renderer: ReturnType<typeof createTestRoot>['renderer'],
): readonly number[] {
  const grids = renderer
    .findByType('div')
    .filter((el) => (el.style as { display?: string } | undefined)?.display === 'grid');
  const firstGrid = grids[0];
  if (!firstGrid) return [];
  return (firstGrid.children ?? []).map((cid) =>
    Math.round(renderer.getElementBounds(cid)?.height ?? 0),
  );
}

describe('Studio native Preview layout & scrolling', () => {
  it.skipIf(!native)(
    'scrolls the right pane cleanly and keeps overview grid card heights stable without wrap-cache inflation',
    () => {
      const root = createTestRoot({ width: 1100, height: 760 });
      try {
        root.render(
          React.createElement(
            KgxUiProvider,
            { design: mizu, mode: 'dark', contentHost: KGX_CONTENT_HOST },
            React.createElement(Preview, { name: 'Mizu', variant: 'filled' }),
          ),
        );
        root.renderer.flush();

        const allGridBtn = root.renderer.findByText('All categories grid');
        expect(allGridBtn).toBeTruthy();
        if (allGridBtn) clickCenter(root.renderer, allGridBtn.id);

        // Locate right-pane scroll viewport (x > 200).
        const scrollers = root.renderer
          .findByType('div')
          .filter((el) => (el.style as { overflowY?: string } | undefined)?.overflowY === 'scroll')
          .map((el) => {
            const scrollId = (el.style as { scrollId?: string } | undefined)?.scrollId;
            return {
              id: el.id,
              scrollId,
              bounds: root.renderer.getElementBounds(el.id),
              state: scrollId ? root.renderer.getScrollState(scrollId) : null,
            };
          });

        const rightScroller = scrollers.find((s) => (s.bounds?.x ?? 0) > 200);
        expect(rightScroller).toBeTruthy();
        expect(rightScroller?.state?.maxY ?? 0).toBeGreaterThan(100);

        // Verify card heights remain compact (not poisoned to 800-995px) and do not oscillate.
        const baselineHeights = measureFirstGridCards(root.renderer);
        expect(baselineHeights.length).toBeGreaterThan(0);
        for (const h of baselineHeights) {
          expect(h).toBeGreaterThan(40);
          expect(h).toBeLessThan(450);
        }

        for (let frame = 0; frame < 4; frame++) {
          root.renderer.presentFrame();
          root.renderer.flush();
          expect(measureFirstGridCards(root.renderer)).toEqual(baselineHeights);
        }

        // Scroll right pane with mouse wheel and verify scroll offset advances.
        const beforeOffsetY = rightScroller?.state?.offsetY ?? 0;
        if (rightScroller?.bounds) {
          root.renderer.nativeSimulateScrollWheel(
            rightScroller.bounds.x + 200,
            rightScroller.bounds.y + 200,
            0,
            -240,
          );
          root.renderer.flush();
        }
        const afterState = rightScroller?.scrollId
          ? root.renderer.getScrollState(rightScroller.scrollId)
          : null;
        expect(Math.abs((afterState?.offsetY ?? 0) - beforeOffsetY)).toBeGreaterThan(20);
      } finally {
        root.unmount();
      }
    },
    30_000,
  );

  it.skipIf(!native)(
    'renders the entire StudioShell (Toolbar, NavigationSplitView, inspector) in native/WASM and fires renderer switch back to DOM',
    () => {
      let switchedTo: string | null = null;
      function NativeStudioHarness() {
        const nav = usePreviewNavigation('Mizu', 'filled');
        return React.createElement(StudioShell, {
          renderer: 'wasm',
          onRendererChange: (next) => {
            switchedTo = next;
          },
          columnVisibility: 'all',
          onColumnVisibilityChange: () => {},
          themeId: 'mizu',
          onThemeIdChange: () => {},
          iconPack: 'lucide',
          onIconPackChange: () => {},
          appearance: 'theme',
          onAppearanceChange: () => {},
          variant: 'filled',
          onVariantChange: () => {},
          highContrast: false,
          onHighContrastChange: () => {},
          reducedTransparency: false,
          onReducedTransparencyChange: () => {},
          reducedMotion: false,
          onReducedMotionChange: () => {},
          nav,
        });
      }

      const root = createTestRoot({ width: 1100, height: 760 });
      try {
        root.render(
          React.createElement(
            KgxUiProvider,
            { design: mizu, mode: 'dark', contentHost: KGX_CONTENT_HOST },
            React.createElement(NativeStudioHarness),
          ),
        );
        root.renderer.flush();
        root.renderer.presentFrame();

        for (const label of ['KazumiGX · WASM', 'All categories grid', 'Theme', 'High contrast']) {
          const el = root.renderer.findByText(label);
          expect(el, `Expected "${label}" in WASM StudioShell`).toBeTruthy();
          const b = root.renderer.getElementBounds(el!.id);
          expect(b).not.toBeNull();
          expect(b!.width).toBeGreaterThan(0);
          expect(b!.height).toBeGreaterThan(0);
          expect(b!.y + b!.height).toBeLessThanOrEqual(760);
        }

        const searchEl = root.renderer.findByType('input')[0];
        expect(searchEl).toBeTruthy();
        const searchBounds = root.renderer.getElementBounds(searchEl!.id)!;
        expect(searchBounds.y).toBeLessThan(65);
        expect(searchBounds.x).toBeLessThan(250);

        const settingEl = root.renderer.findByText('High contrast')!;
        const switcherEl = root.renderer.findByText('KazumiGX · WASM')!;
        const settingBounds = root.renderer.getElementBounds(settingEl.id)!;
        const switcherBounds = root.renderer.getElementBounds(switcherEl.id)!;
        expect(switcherBounds.y).toBeLessThan(65);
        // At the end of the preview, between the sidebar (256) and the inspector (300 of 1100).
        expect(switcherBounds.x).toBeGreaterThan((256 + 800) / 2);
        expect(switcherBounds.x + switcherBounds.width).toBeLessThan(800);
        expect(settingBounds.x).toBeGreaterThan(800);
        expect(settingBounds.y).toBeGreaterThan(switcherBounds.y);

        // Scrolling the sidebar list leaves the pinned search input fixed at the top
        root.renderer.nativeSimulateScrollWheel(100, 300, 0, -240);
        root.renderer.flush();
        const searchBoundsAfter = root.renderer.getElementBounds(searchEl!.id)!;
        expect(Math.round(searchBoundsAfter.y)).toBe(Math.round(searchBounds.y));

        const domTab = root.renderer.findByText('DOM');
        expect(domTab).toBeTruthy();
        clickCenter(root.renderer, domTab!.id);
        expect(switchedTo).toBe('dom');
      } finally {
        root.unmount();
      }
    },
  );
});
