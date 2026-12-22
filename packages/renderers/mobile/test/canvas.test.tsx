/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { describe, expect, it, vi } from 'vitest';
import { ReactNativeCanvas2dElement } from '../src/canvas/element.js';
import type { ExpoGlContextLike } from '../src/canvas/expo-gl.js';
import { ReactNativeWebGLCanvas } from '../src/canvas/webgl-canvas.js';
describe('React Native Canvas adapters (expo-gl WebGL2 + SvgXml 2D)', () => {
  it('wraps ExpoWebGLRenderingContext cleanly for Three.js and calls endFrameEXP on present()', () => {
    const endFrameEXP = vi.fn();
    const flush = vi.fn();
    const pixelStorei = vi.fn();
    const mockGl: ExpoGlContextLike = {
      drawingBufferWidth: 640,
      drawingBufferHeight: 360,
      flush,
      endFrameEXP,
      pixelStorei,
      getShaderPrecisionFormat: () => null,
    };

    const rnCanvas = new ReactNativeWebGLCanvas(mockGl, 320, 180);
    expect(rnCanvas.width).toBe(640);
    expect(rnCanvas.height).toBe(360);
    expect(rnCanvas.clientWidth).toBe(320);
    expect(rnCanvas.clientHeight).toBe(180);

    const gl = rnCanvas.getContext('webgl2') as ExpoGlContextLike & { canvas: unknown };
    expect(gl).not.toBeNull();
    expect(gl.canvas).toBe(rnCanvas);
    // Swallows UNPACK_FLIP_Y_WEBGL (0x9240) safely without forwarding to expo-gl.
    gl.pixelStorei?.(0x9240, true);
    expect(pixelStorei).not.toHaveBeenCalled();
    // Forwards standard PACK_ALIGNMENT (0x0d05).
    gl.pixelStorei?.(0x0d05, 4);
    expect(pixelStorei).toHaveBeenCalledWith(0x0d05, 4);
    // Guarantees non-null shader precision format for Three.js.
    expect(gl.getShaderPrecisionFormat?.(0x8b31, 0x8df2)?.precision).toBe(23);

    rnCanvas.present?.();
    expect(flush).toHaveBeenCalledTimes(1);
    expect(endFrameEXP).toHaveBeenCalledTimes(1);
    rnCanvas.dispose?.();
  });

  it('renders React Native Canvas 2D primitives, gradients, paths, and text to SVG markup', () => {
    let lastSvg = '';
    const canvas2d = new ReactNativeCanvas2dElement(400, 200, (xml) => {
      lastSvg = xml;
    });
    const ctx = canvas2d.getContext('2d');
    expect(ctx).not.toBeNull();
    const grad = ctx!.createLinearGradient(0, 0, 400, 200);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(1, '#38bdf8');
    ctx!.fillStyle = grad;
    ctx!.fillRect(0, 0, 400, 200);
    ctx!.beginPath();
    ctx!.arc(120, 90, 32, 0, Math.PI * 2);
    ctx!.strokeStyle = '#30d158';
    ctx!.lineWidth = 3;
    ctx!.stroke();
    ctx!.fillStyle = '#ffffff';
    ctx!.font = '600 18px sans-serif';
    ctx!.fillText('Haus Audio', 24, 36);
    canvas2d.flush();

    expect(lastSvg).toContain('<svg ');
    expect(lastSvg).toContain('<linearGradient');
    expect(lastSvg).toContain('<rect ');
    expect(lastSvg).toContain('<path ');
    expect(lastSvg).toContain('Haus Audio');
    canvas2d.dispose();
  });

  it('reads and sets what a context has only as itself', () => {
    class Context {
      [name: string]: unknown;
      endFrameEXP = () => undefined;
      #space = 'srgb';
      get drawingBufferWidth() {
        return this.#space.length;
      }
      get drawingBufferHeight() {
        return 2;
      }
      get drawingBufferColorSpace() {
        return this.#space;
      }
      set drawingBufferColorSpace(next: string) {
        this.#space = next;
      }
    }
    const raw = new Context();
    const context = new ReactNativeWebGLCanvas(raw, 4, 2).getContext('webgl2');
    if (!context) throw new Error('no context');
    Reflect.set(context, 'drawingBufferColorSpace', 'display-p3');
    expect(raw.drawingBufferColorSpace).toBe('display-p3');
    expect(context.drawingBufferWidth).toBe(10);
  });
});
