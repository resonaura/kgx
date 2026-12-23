/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { Agenda, Box, CalendarDateTime, KgxUiProvider, type AgendaEvent } from '@kgx/ui';
import { colorToken, pct, px } from '@kgx/ir';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const native = process.platform === 'darwin' && hasNativeTestRenderer;

const EVENTS: readonly AgendaEvent[] = [
  {
    id: 'ev-1',
    title: 'Shader Compiler Sprint',
    start: new CalendarDateTime(2026, 12, 14, 0, 0, 0),
    end: new CalendarDateTime(2026, 12, 16, 23, 59, 0),
    isAllDay: true,
    color: colorToken('hueGreen'),
  },
  {
    id: 'ev-2',
    title: 'Metal Pipeline Triage',
    start: new CalendarDateTime(2026, 12, 15, 9, 0, 0),
    end: new CalendarDateTime(2026, 12, 15, 10, 15, 0),
    color: colorToken('hueBlue'),
  },
];

async function settleFrames(
  renderer: ReturnType<typeof createTestRoot>['renderer'],
): Promise<void> {
  for (let i = 0; i < 4; i++) {
    renderer.flush();
    renderer.dispatchNativeEvents();
    await new Promise((r) => setTimeout(r, 25));
  }
  renderer.flush();
  renderer.dispatchNativeEvents();
  renderer.presentFrame();
}

describe('KGX native/WASM Agenda layout', () => {
  // The line of the present time is one of the tracks, and in the evening it is out of the window.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 15, 9, 0) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.skipIf(!native)(
    'paints week headers, spanning all-day bar, and timed events in the right-hand days viewport',
    async () => {
      const testRoot = createTestRoot({ width: 900, height: 640 });
      const { renderer } = testRoot;
      const tmpShot = path.join(os.tmpdir(), `kgx-agenda-week-${process.pid}.png`);
      try {
        testRoot.render(
          <KgxUiProvider mode="dark" contentHost={KGX_CONTENT_HOST}>
            <Box style={{ layout: { width: pct(100), height: px(580) } }}>
              <Agenda defaultDate="2026-12-15" defaultView="week" allowsSwipe events={EVENTS} />
            </Box>
          </KgxUiProvider>,
        );
        await settleFrames(renderer);

        const allText = renderer.findByType('text');
        const findMatching = (sub: string) => allText.filter((el) => el.text?.includes(sub));
        const headerMatches = findMatching('Sun');
        const allDayMatches = findMatching('Shader Compiler Sprint');
        const timedMatches = findMatching('Metal Pipeline Triage');

        expect(headerMatches.length).toBeGreaterThanOrEqual(3);
        expect(allDayMatches.length).toBeGreaterThan(0);
        expect(timedMatches.length).toBeGreaterThan(0);

        const allDayBounds = renderer.getElementBounds(allDayMatches[0]!.id);
        const timedBounds = renderer.getElementBounds(timedMatches[0]!.id);
        const trackBounds = renderer
          .findByType('div')
          .filter((d) => d.style?.motionBind)
          .map((d) => renderer.getElementBounds(d.id))
          .filter((b): b is NonNullable<typeof b> => b !== null);

        expect(allDayBounds).not.toBeNull();
        expect(allDayBounds!.x).toBeGreaterThan(150);
        expect(allDayBounds!.width).toBeGreaterThan(60);
        expect(timedBounds).not.toBeNull();
        expect(timedBounds!.x).toBeGreaterThan(250);
        expect(timedBounds!.width).toBeGreaterThan(40);
        const wideTrackBounds = trackBounds.filter((bounds) => bounds.width > 1000);
        expect(wideTrackBounds.length).toBeGreaterThanOrEqual(4);

        const painted = renderer.getPaintedText();
        expect(painted).toContain('Shader Compiler Sprint');
        expect(painted).toContain('Metal Pipeline Triage');

        renderer.captureScreenshot(tmpShot);
        const image = await loadImage(tmpShot);
        const canvas = createCanvas(image.width, image.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const { data: rgba } = ctx.getImageData(0, 0, image.width, image.height);
        expect(image.width).toBeGreaterThan(0);

        // Verify visible green pixels are actually painted in the all-day bar region (Mon 14..Wed 16)
        const scaleX = image.width / 900;
        const scaleY = image.height / 640;
        let greenAllDayPixels = 0;
        for (let py = Math.round(92 * scaleY); py <= Math.round(122 * scaleY); py++) {
          for (let pxX = Math.round(190 * scaleX); pxX <= Math.round(520 * scaleX); pxX++) {
            const idx = (py * image.width + pxX) * 4;
            const r = rgba[idx]!;
            const g = rgba[idx + 1]!;
            const b = rgba[idx + 2]!;
            if (g > 110 && g > r + 40 && g >= b) {
              greenAllDayPixels++;
            }
          }
        }
        expect(greenAllDayPixels).toBeGreaterThan(100);
      } finally {
        if (fs.existsSync(tmpShot)) fs.rmSync(tmpShot, { force: true });
        testRoot.unmount();
      }
    },
  );

  it.skipIf(!native)('paints month spanning bars at positive non-zero column offsets', async () => {
    const testRoot = createTestRoot({ width: 900, height: 640 });
    const { renderer } = testRoot;
    try {
      testRoot.render(
        <KgxUiProvider mode="dark" contentHost={KGX_CONTENT_HOST}>
          <Box style={{ layout: { width: pct(100), height: px(580) } }}>
            <Agenda defaultDate="2026-12-15" defaultView="month" events={EVENTS} />
          </Box>
        </KgxUiProvider>,
      );
      await settleFrames(renderer);

      const spanningMatches = renderer
        .findByType('text')
        .filter((el) => el.text?.includes('Shader Compiler Sprint'));
      expect(spanningMatches.length).toBeGreaterThan(0);
      const spanBounds = renderer.getElementBounds(spanningMatches[0]!.id);
      expect(spanBounds).not.toBeNull();
      expect(spanBounds!.x).toBeGreaterThan(100);
      expect(spanBounds!.width).toBeGreaterThan(60);
    } finally {
      testRoot.unmount();
    }
  });
});
