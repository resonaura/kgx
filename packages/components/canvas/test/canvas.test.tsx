/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import {
  Canvas,
  computeCanvasSize,
  OrbitRig,
  presentCanvas,
  resolveCanvasDpr,
  ThreeCanvas,
} from '../src/index.js';
import { HausUiProvider } from '@kazumigx/ui';
import { NativeIrHostAdapter } from '@kazumigx/renderer-mobile/compilers';

describe('Universal Canvas & ThreeCanvas', () => {
  it('computes responsive DPR backing dimensions and respects maxBackingPixels budget', () => {
    expect(resolveCanvasDpr(undefined, 3)).toBe(2);
    expect(resolveCanvasDpr([1, 1.5], 2)).toBe(1.5);
    expect(resolveCanvasDpr(1.25, 3)).toBe(1.25);

    const normal = computeCanvasSize(400, 200, 2, 1_600_000);
    expect(normal).toEqual({
      width: 400,
      height: 200,
      pixelWidth: 800,
      pixelHeight: 400,
      dpr: 2,
    });

    const capped = computeCanvasSize(2000, 1000, 2, 1_000_000);
    expect(capped.pixelWidth * capped.pixelHeight).toBeLessThanOrEqual(1_005_000);
    expect(capped.width).toBe(2000);
    expect(capped.height).toBe(1000);
  });

  it('presentCanvas invokes present() or flush() cleanly across backends', () => {
    const presentSpy = vi.fn();
    const flushSpy = vi.fn();
    presentCanvas({ width: 10, height: 10, getContext: () => null, present: presentSpy });
    expect(presentSpy).toHaveBeenCalledTimes(1);

    presentCanvas({ width: 10, height: 10, getContext: () => null, flush: flushSpy });
    expect(flushSpy).toHaveBeenCalledTimes(1);
    expect(() => presentCanvas(null)).not.toThrow();
  });

  it('renders <Canvas> and <ThreeCanvas> cleanly in SSR DOM and NativeIrHostAdapter', () => {
    const domHtml = renderToStaticMarkup(
      <Canvas id="test-canvas-2d" context="2d" width={320} height={180} ariaLabel="2D plot" />,
    );
    expect(domHtml).toContain('data-haus-kind="canvas"');
    expect(domHtml).toContain('id="test-canvas-2d"');

    const threeHtml = renderToStaticMarkup(
      <ThreeCanvas id="test-three-scene" width={400} height={240} ariaLabel="3D speakers" />,
    );
    expect(threeHtml).toContain('data-haus-kind="canvas"');
    expect(threeHtml).toContain('id="test-three-scene"');

    const irHost = new NativeIrHostAdapter();
    renderToStaticMarkup(
      <HausUiProvider host={irHost}>
        <ThreeCanvas id="ir-three" width={300} height={200} />
      </HausUiProvider>,
    );
    const records = irHost.takeRecords();
    const canvasRec = records.find((r) => r.props.id === 'ir-three');
    expect(canvasRec?.props.surface).toBe('canvas');
  });

  it('OrbitRig orbits on drag, zooms on wheel, settles damping, and disambiguates tap vs drag', () => {
    const rig = new OrbitRig({
      azimuth: 0,
      polar: 1.0,
      radius: 6,
      minRadius: 3,
      maxRadius: 10,
      damping: 12,
    });
    const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
    rig.applyToCamera(camera);
    const startX = camera.position.x;

    // Small movement (< threshold) counts as tap with accurate NDC.
    rig.onPointerDown(200, 100);
    rig.onPointerMove(202, 101);
    const tap = rig.onPointerUp(202, 101, 400, 200);
    expect(tap.isTap).toBe(true);
    expect(tap.wasDragging).toBe(false);
    expect(tap.ndcX).toBeCloseTo(0.01, 2);
    expect(tap.ndcY).toBeCloseTo(-0.01, 2);

    // Larger movement rotates orbit and moves camera smoothly.
    rig.onPointerDown(100, 100);
    expect(rig.onPointerMove(220, 130)).toBe(true);
    const drag = rig.onPointerUp(220, 130, 400, 200);
    expect(drag.wasDragging).toBe(true);
    expect(drag.isTap).toBe(false);

    const stillMoving = rig.update(camera, 0.016);
    expect(stillMoving).toBe(true);
    expect(camera.position.x).not.toBeCloseTo(startX, 2);

    // Wheel zoom updates radius within clamp bounds.
    expect(rig.onWheel(-120, 0)).toBe(true);
    for (let i = 0; i < 120; i++) rig.update(camera, 0.05);
    expect(rig.update(camera, 0.05)).toBe(false);
    expect(camera.position.length()).toBeLessThan(6);
  });
});
