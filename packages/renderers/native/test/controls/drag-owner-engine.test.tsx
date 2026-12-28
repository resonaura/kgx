/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { Box, Input, KgxUiProvider, Slider } from '@kgx/ui';
import { SolidMaterial, colorToken, insets, px } from '@kgx/ir';
import { KGX_CONTENT_HOST } from '../../src/index.js';

const native = process.platform === 'darwin' && hasNativeTestRenderer;
const FILL = new SolidMaterial(colorToken('hueBlue'));

describe.skipIf(!native)('a drag in the engine', () => {
  let root: ReturnType<typeof createTestRoot>;
  let log: string[];
  beforeEach(() => {
    root = createTestRoot({ width: 400, height: 300 });
    log = [];
  });
  afterEach(() => root.unmount());

  /** Takes the pointer when it has gone a few points, as a widget or a window does. */
  const drags = (name: string) => {
    let from: number | null = null;
    return {
      onPointerDownEvent: (event: HostSurfacePointerEvent) => {
        from = event.clientX;
      },
      onPointerMoveEvent: (event: HostSurfacePointerEvent) => {
        if (from === null || Math.abs(event.clientX - from) < 4) return;
        event.setPointerCapture();
        log.push(`${name} moves`);
      },
      onPointerUpEvent: () => {
        from = null;
        log.push(`${name} drops`);
      },
      onPointerCancel: () => {
        from = null;
        log.push(`${name} lets go`);
      },
    };
  };
  const show = (inside: React.ReactNode) =>
    root.render(
      <KgxUiProvider mode="dark" contentHost={KGX_CONTENT_HOST}>
        <Box
          {...drags('outer')}
          style={{ layout: { width: px(300), height: px(200) }, material: FILL }}
        >
          {inside}
        </Box>
      </KgxUiProvider>,
    );
  const drag = (y = 20): void => {
    root.renderer.nativeSimulateMouseDown(50, y);
    root.renderer.nativeSimulateMouseMove(60, y, 0);
    root.renderer.nativeSimulateMouseMove(70, y, 0);
    root.renderer.nativeSimulateMouseUp(70, y);
  };
  const middleOf = (id: string): number => {
    const element = root.renderer.findByTestId(id);
    const bounds = element && root.renderer.getElementBounds(element.id);
    if (!bounds) throw new Error(`No ${id}`);
    return bounds.y + bounds.height / 2;
  };

  it('moves what was taken, and not what is around it', () => {
    show(
      <Box
        {...drags('inner')}
        style={{ layout: { width: px(100), height: px(50) }, material: FILL }}
      />,
    );
    drag();
    expect(log).toEqual(['outer lets go', 'inner moves', 'inner moves', 'inner drops']);
  });

  it('stays in a dialog that is opened from what can be dragged', () => {
    show(
      <Box
        onBackdropPress={() => undefined}
        style={{ layout: { position: 'fixed', inset: insets(0) }, material: FILL }}
      />,
    );
    drag();
    expect(log).toEqual(['outer lets go']);
  });

  it('of a slider or of text does not move what they are on', () => {
    let value = 0;
    show(
      <Slider
        id="slider"
        value={value}
        min={0}
        max={100}
        onValueChange={(next) => (value = next)}
      />,
    );
    drag(middleOf('slider'));
    expect(value).toBeGreaterThan(0);
    expect(log.filter((line) => line.endsWith('moves'))).toEqual([]);
    log = [];
    show(<Input id="field" value="some text to select" onChange={() => undefined} />);
    drag(middleOf('field'));
    expect(log.filter((line) => line.endsWith('moves'))).toEqual([]);
  });

  it('is heard by the box itself when nothing in it wants it', () => {
    show(null);
    drag();
    expect(log).toEqual(['outer moves', 'outer moves', 'outer drops']);
  });
});
