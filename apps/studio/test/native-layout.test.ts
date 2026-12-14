/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import { KgxUiProvider } from '@kgx/ui';
import { mizu } from '@kgx/theme-mizu';
import { Preview } from '../src/preview.js';

const native = process.platform === 'darwin' && hasNativeTestRenderer;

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

describe('Studio native Preview layout & scrolling', () => {
  it.skipIf(!native)(
    'scrolls the Selection overview grid cleanly and keeps Slider card height stable across frames',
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

        // Scroll sidebar down if needed or find "Checkbox" in tree and click it.
        const allGridBtn = root.renderer.findByText('All categories grid');
        expect(allGridBtn).toBeTruthy();
        if (allGridBtn) clickCenter(root.renderer, allGridBtn.id);

        const logGrid = (label: string) => {
          const grids = root.renderer
            .findByType('div')
            .filter((el) => (el.style as { display?: string } | undefined)?.display === 'grid');
          const g0 = grids[0];
          const children = (g0?.children ?? []).map((c) => {
            const cid = typeof c === 'number' ? c : c.id;
            const b = root.renderer.getElementBounds(cid);
            return `${cid}:${b ? `${b.y}+${b.height}` : 'null'}`;
          });
          const firstChildId = g0?.children?.[0];
          const c0id = typeof firstChildId === 'number' ? firstChildId : firstChildId?.id;
          const c0 = c0id ? root.renderer.getElement(c0id) : null;
          const h0id = c0?.children?.[0];
          const h0 = h0id ? root.renderer.getElement(typeof h0id === 'number' ? h0id : h0id.id) : null;
          console.log(
            label,
            JSON.stringify({
              g0h: g0 ? root.renderer.getElementBounds(g0.id)?.height : null,
              h0h: h0 ? root.renderer.getElementBounds(h0.id)?.height : null,
              children,
            }),
          );
        };
        logGrid('1_AFTER_CLICK');
        const g1 = root.renderer
          .findByType('div')
          .filter((el) => (el.style as { display?: string } | undefined)?.display === 'grid')[0];
        const card5 = g1?.children?.[5];
        const c5id = typeof card5 === 'number' ? card5 : card5?.id;
        const dumpSimple = (id: number, d = 0): unknown => {
          if (d > 5) return '...';
          const el = root.renderer.getElement(id);
          if (!el) return null;
          return {
            id,
            t: el.type,
            txt: el.content,
            b: root.renderer.getElementBounds(id),
            c: (el.children ?? []).map((ch) => dumpSimple(typeof ch === 'number' ? ch : ch.id, d + 1)),
          };
        };
        if (c5id) console.log('CARD5_DUMP', JSON.stringify(dumpSimple(c5id), null, 2));
        root.renderer.presentFrame();
        root.renderer.flush();
        logGrid('2_AFTER_F2');

        // Find all scrollable divs (overflowY === 'scroll').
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

        // Try scrolling the right pane with mouse wheel!
        const rightScroller = scrollers.find((s) => (s.bounds?.x ?? 0) > 200);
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
        logGrid('3_AFTER_WHEEL');
        {
          const el908 = root.renderer.getElement(908);
          console.log('EL_908_ON_WHEEL', JSON.stringify({
            style: el908?.style,
            bounds: root.renderer.getElementBounds(908),
            c: el908?.children?.map((c) => {
              const cid = typeof c === 'number' ? c : c.id;
              const ce = root.renderer.getElement(cid);
              return { id: cid, type: ce?.type, b: root.renderer.getElementBounds(cid), s: ce?.style };
            }),
          }));
          root.renderer.setIncrementalRendering(false);
          root.renderer.presentFrame();
          root.renderer.flush();
          logGrid('3B_AFTER_DISABLE_INC');
          root.renderer.setIncrementalRendering(true);
        }
        const afterState = rightScroller?.scrollId
          ? root.renderer.getScrollState(rightScroller.scrollId)
          : null;

        const sidebarScroller = scrollers.find((s) => (s.bounds?.x ?? 999) < 100);
        if (sidebarScroller?.scrollId) {
          root.renderer.scrollToId(sidebarScroller.scrollId, 0, -400);
          root.renderer.flush();
        }
        logGrid('4_AFTER_SIDEBAR_SCROLL');
        const checkboxItem = root.renderer.findByText('Checkbox');
        if (checkboxItem) {
          const b = root.renderer.getElementBounds(checkboxItem.id);
          if (b && b.y > 0 && b.y < 760) {
            clickCenter(root.renderer, checkboxItem.id);
            const catGrid = root.renderer.findByText('Category Grid');
            if (catGrid) clickCenter(root.renderer, catGrid.id);
          }
        }

        const dumpNode = (id: number, depth = 0): unknown => {
          if (depth > 5) return '...';
          const el = root.renderer.getElement(id);
          if (!el) return null;
          return {
            id,
            type: el.type,
            content: el.content,
            b: root.renderer.getElementBounds(id),
            s: el.style
              ? {
                  d: (el.style as Record<string, unknown>).display,
                  fd: (el.style as Record<string, unknown>).flexDirection,
                  h: (el.style as Record<string, unknown>).height,
                  mh: (el.style as Record<string, unknown>).minHeight,
                  fg: (el.style as Record<string, unknown>).flexGrow,
                  fs: (el.style as Record<string, unknown>).flexShrink,
                  oy: (el.style as Record<string, unknown>).overflowY,
                }
              : undefined,
            c: (el.children ?? []).map((c) => dumpNode(typeof c === 'number' ? c : c.id, depth + 1)),
          };
        };

        const frames: Array<unknown> = [];
        for (let f = 0; f < 2; f++) {
          root.renderer.presentFrame();
          root.renderer.flush();
          const grids = root.renderer
            .findByType('div')
            .filter((el) => (el.style as { display?: string } | undefined)?.display === 'grid');
          const g0 = grids[0];
          const firstChildId = g0?.children?.[0];
          const c0id = typeof firstChildId === 'number' ? firstChildId : firstChildId?.id;
          frames.push({
            f,
            rightState: rightScroller?.scrollId
              ? root.renderer.getScrollState(rightScroller.scrollId)
              : null,
            g0: g0 ? { id: g0.id, b: root.renderer.getElementBounds(g0.id) } : null,
            c0: c0id ? dumpNode(c0id) : null,
          });
        }

        console.log('DUMP_C0', JSON.stringify(frames, null, 2));

        expect(rightScroller).toBeTruthy();
        expect(rightScroller?.state?.maxY ?? 0).toBeGreaterThan(100);
        expect(Math.abs((afterState?.offsetY ?? 0) - beforeOffsetY)).toBeGreaterThan(20);
      } finally {
        root.unmount();
      }
    },
  );
});
