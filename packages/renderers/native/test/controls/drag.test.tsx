/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

/*
 * Ported from the KazumiGX case of Haus packages/ui/test/controls/lens-drag.test.ts @ 93580b8f
 * ("drags and commits KazumiGX controls far outside bounds …"). Differences:
 * - Runs in-process against `src/` (Haus spawned Node against `dist/`, which can be stale).
 * - The `HomeCategoryDock` assertions (dock value, hover suppressed during drag) stay in Haus:
 *   the suppression is that Haus component's own `suppressHover` logic, not renderer behaviour.
 * Needs the native test renderer (`hasNativeTestRenderer`); skipped without it, as in Haus.
 */

import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kazumigx/react/testing';
import { HausUiProvider, SegmentedControl, Slider, Switch, TabBar } from '@kazumigx/ui';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const h = React.createElement;

interface MotionBind {
  readonly property: string;
  readonly sourceId: string;
}
const isMotionBind = (value: unknown): value is MotionBind =>
  typeof value === 'object' &&
  value !== null &&
  'property' in value &&
  typeof value.property === 'string' &&
  'sourceId' in value &&
  typeof value.sourceId === 'string';
const native = process.platform === 'darwin' && hasNativeTestRenderer;

describe('KGX engine drag', () => {
  it.skipIf(!native)(
    'drags and commits controls far outside their bounds on the main thread',
    async () => {
      const testRoot = createTestRoot({ width: 900, height: 640 });
      try {
        let segValue = 'day';
        let tabValue = 'home';
        let switchChecked = false;
        let sliderValue = 20;
        let sliderCommitted = -1;

        testRoot.render(
          h(
            HausUiProvider,
            { mode: 'dark', contentHost: KGX_CONTENT_HOST },
            h(
              'div',
              {
                style: {
                  width: 900,
                  height: 640,
                  padding: 24,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 24,
                },
              },
              h(SegmentedControl, {
                id: 'drag-seg',
                value: segValue,
                items: [
                  { value: 'day', label: 'Day' },
                  { value: 'night', label: 'Night' },
                ],
                onValueChange: (next: string) => {
                  segValue = next;
                },
              }),
              h(TabBar, {
                id: 'drag-tabs',
                value: tabValue,
                items: [
                  { value: 'home', label: 'Home' },
                  { value: 'rooms', label: 'Rooms' },
                ],
                onValueChange: (next: string) => {
                  tabValue = next;
                },
              }),
              h(Switch, {
                id: 'drag-switch',
                checked: switchChecked,
                onCheckedChange: (next: boolean) => {
                  switchChecked = next;
                },
              }),
              h(
                'div',
                { style: { width: 260, height: 44 } },
                h(Slider, {
                  id: 'drag-slider',
                  value: sliderValue,
                  min: 0,
                  max: 100,
                  onValueChange: (next: number) => {
                    sliderValue = next;
                  },
                  onChangeEnd: (next: number) => {
                    sliderCommitted = next;
                  },
                }),
              ),
            ),
          ),
        );

        const r = testRoot.renderer;
        const centerOf = (testId: string) => {
          const el = r.findByTestId(testId);
          if (!el) throw new Error(`no element ${testId}`);
          const b = r.getElementBounds(el.id);
          if (!b) throw new Error(`no bounds for ${testId}`);
          return { cx: b.x + b.width * 0.5, cy: b.y + b.height * 0.5, bounds: b };
        };

        const segDay = centerOf('drag-seg-day');
        const segNight = centerOf('drag-seg-night');
        r.nativeSimulateMouseDown(segDay.cx, segDay.cy, 0);
        r.nativeSimulateMouseMove(segNight.cx, segDay.cy + 300, 0);
        r.nativeSimulateMouseUp(segNight.cx, segDay.cy + 300, 0);

        const tabHome = centerOf('drag-tabs-home');
        const tabRooms = centerOf('drag-tabs-rooms');
        r.nativeSimulateMouseDown(tabHome.cx, tabHome.cy, 0);
        r.nativeSimulateMouseMove(tabRooms.cx, tabHome.cy + 260, 0);
        r.nativeSimulateMouseUp(tabRooms.cx, tabHome.cy + 260, 0);

        const sw = centerOf('drag-switch');
        r.nativeSimulateMouseDown(sw.cx, sw.cy, 0);
        await new Promise((done) => setTimeout(done, 260));
        r.flush();
        const thumb = r.findByTestId('drag-switch-thumb');
        const bind: unknown = thumb?.style.motionBind;
        const binds: readonly unknown[] = Array.isArray(bind) ? bind : [bind];
        const opacitySource = binds
          .filter(isMotionBind)
          .find((b) => b.property === 'opacity')?.sourceId;
        const liftedThumbOpacity = opacitySource
          ? r.getMotionValue(opacitySource)
          : thumb?.style.opacity;
        r.nativeSimulateMouseMove(sw.cx + 120, sw.cy + 200, 0);
        r.nativeSimulateMouseUp(sw.cx + 120, sw.cy + 200, 0);

        const sl = centerOf('drag-slider');
        r.nativeSimulateMouseDown(sl.cx, sl.cy, 0);
        r.nativeSimulateMouseMove(sl.bounds.x + 500, sl.cy + 180, 0);
        r.nativeSimulateMouseUp(sl.bounds.x + 500, sl.cy + 180, 0);

        expect({
          segValue,
          tabValue,
          liftedThumbOpacity,
          switchChecked,
          sliderValue,
          sliderCommitted,
        }).toEqual({
          segValue: 'night',
          tabValue: 'rooms',
          liftedThumbOpacity: 0,
          switchChecked: true,
          sliderValue: 100,
          sliderCommitted: 100,
        });
      } finally {
        testRoot.unmount();
      }
    },
    15_000,
  );
});
