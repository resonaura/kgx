/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/*
 * Ported from Haus packages/ui/test/shader/backdrop.test.ts (Haus `main` @ dec03d2e): the cases
 * that cover this renderer alone.
 */

import { describe, expect, it, vi } from 'vitest';
import {
  COMPILED_GLASS_RIM_WGSL,
  COMPILED_LIQUID_GLASS_WGSL,
  COMPILED_PROGRESSIVE_BLUR_WGSL,
  COMPILED_VARIABLE_BLUR_WGSL,
} from '@kgx/shaders';
import {
  buildProbeFragmentShaderGlsl,
  buildSvgFilterPrimitives,
  mergeMotionLayerIntoStyle,
  transpileKgxWgslToGlsl,
} from '../src/index.js';
import { ShaderCompileQueue } from '../src/shader/queue.js';

describe('DOM backdrop shader pipeline', () => {
  it('transpiles the canonical WGSL shaders to GLSL ES 3.00', () => {
    const liquid = transpileKgxWgslToGlsl(COMPILED_LIQUID_GLASS_WGSL);
    expect(liquid).toContain('vec4 shade(ShaderInput wgsl_input)');
    expect(liquid).toContain('haus_bevel_disp');
    expect(liquid).toContain('sample_backdrop(');
    expect(liquid).toContain('vec2[8](');
    expect(liquid).not.toContain('->');

    const rim = transpileKgxWgslToGlsl(COMPILED_GLASS_RIM_WGSL);
    expect(rim).toContain('vec4 shade(ShaderInput wgsl_input)');
    expect(rim).toContain('else if');

    const blur = transpileKgxWgslToGlsl(COMPILED_PROGRESSIVE_BLUR_WGSL);
    expect(blur).toContain('vec4 shade(ShaderInput wgsl_input)');
    expect(blur).toContain('sample_backdrop(wgsl_input.uv)');

    const variable = transpileKgxWgslToGlsl(COMPILED_VARIABLE_BLUR_WGSL);
    expect(variable).toContain('vec4 shade(ShaderInput wgsl_input)');
    expect(variable).toContain('sample_backdrop(wgsl_input.uv)');
    expect(variable).not.toContain('->');

    const probe = buildProbeFragmentShaderGlsl(liquid);
    expect(probe).toContain('#version 300 es');
    expect(probe).toContain('kgx_eval_disp');
  });

  it('builds the SVG filter chain: chroma split, saturation matrix, overlay and additive rim', () => {
    const primitives = buildSvgFilterPrimitives({
      key: 'test',
      width: 240,
      height: 120,
      scale: 24,
      dispGUrl: 'data:image/png;base64,g',
      dispRUrl: 'data:image/png;base64,r',
      dispBUrl: 'data:image/png;base64,b',
      colorMatrix: '1.2 0 0 0 0 0 1.2 0 0 0 0 0 1.2 0 0 0 0 0 1 0',
      overlayUrl: 'data:image/png;base64,ov',
      additiveUrl: 'data:image/png;base64,add',
    });
    const byTag = (tag: string) => primitives.filter((primitive) => primitive.tag === tag);

    expect(byTag('feImage')).toHaveLength(5);
    expect(byTag('feDisplacementMap')).toHaveLength(3);
    expect(byTag('feBlend').every((blend) => blend.attrs.mode === 'screen')).toBe(true);
    expect(byTag('feComposite').map((composite) => composite.attrs.operator)).toEqual([
      'over',
      'arithmetic',
    ]);
    for (const image of byTag('feImage')) {
      expect(image.attrs.width).toBe('240');
      expect(image.attrs.height).toBe('120');
      expect(image.attrs.preserveAspectRatio).toBe('none');
    }
  });

  it('zeroes the inset axes a motion layer positions, so the offset is not applied twice', () => {
    const merged = mergeMotionLayerIntoStyle(
      {
        layout: {
          position: 'absolute',
          inset: { top: { unit: 'px', value: 8 }, left: { unit: 'px', value: 74 } },
        },
      },
      { left: 74, top: 8, width: 36, height: 24 },
    );
    expect(merged?.layout?.inset?.left).toEqual({ unit: 'px', value: 0 });
    expect(merged?.layout?.inset?.top).toEqual({ unit: 'px', value: 0 });
    expect(merged?.transform?.translateX).toBe(74);
    expect(merged?.transform?.translateY).toBe(8);
  });

  it('queues at most one compile per frame and pauses while pointer is down', () => {
    vi.useFakeTimers();
    const origRaf = globalThis.requestAnimationFrame;
    const origCancelRaf = globalThis.cancelAnimationFrame;
    // Drive through setTimeout fallback so fake timers control every step deterministically.
    (globalThis as { requestAnimationFrame?: typeof requestAnimationFrame }).requestAnimationFrame =
      undefined;
    (globalThis as { cancelAnimationFrame?: typeof cancelAnimationFrame }).cancelAnimationFrame =
      undefined;
    try {
      const target = new EventTarget();
      const queue = new ShaderCompileQueue<object>(target);
      const ran: string[] = [];
      const a = {};
      const b = {};
      queue.enqueue(a, () => ran.push('a'));
      queue.enqueue(b, () => ran.push('b'));

      // Active pointer drag blocks draining completely.
      target.dispatchEvent(new Event('pointerdown'));
      vi.advanceTimersByTime(1000);
      expect(ran).toEqual([]);

      // Releasing resumes draining after the quiet period, one task per turn.
      target.dispatchEvent(new Event('pointerup'));
      vi.advanceTimersByTime(499);
      expect(ran).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(ran).toEqual(['a']);
      vi.advanceTimersByTime(16);
      expect(ran).toEqual(['a', 'b']);

      // Deduplicates re-enqueued keys and handles missed pointerup via buttons === 0.
      queue.enqueue(a, () => ran.push('old'));
      queue.enqueue(a, () => ran.push('new'));
      target.dispatchEvent(new Event('pointerdown'));
      const moveReleased = Object.assign(new Event('pointermove'), { buttons: 0 });
      target.dispatchEvent(moveReleased);
      vi.advanceTimersByTime(500);
      expect(ran).toEqual(['a', 'b', 'new']);

      queue.clear();
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancelRaf;
      vi.useRealTimers();
    }
  });
});
