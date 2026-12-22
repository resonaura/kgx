/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Drawings as SVG, for renderers that hand them to an SVG engine. */
import { describe, expect, it } from 'vitest';
import { buildKgxSvgSource } from '../src/vector.js';

describe('a drawing as SVG', () => {
  it('has the words that are part of it, without the stroke of the lines', () => {
    const svg = buildKgxSvgSource({
      viewWidth: 32,
      viewHeight: 32,
      stroke: 'red',
      texts: [{ x: 16, y: 18, content: '2 < 3 & "4"', size: 7, weight: 600, anchor: 'middle' }],
    });
    expect(svg).toContain('font-size="7" font-weight="600" text-anchor="middle"');
    expect(svg).toContain('fill="#000" stroke="none">2 &lt; 3 &amp; &quot;4&quot;</text>');
  });

  it('is nothing when it has nothing to show', () => {
    expect(buildKgxSvgSource({ viewWidth: 32, viewHeight: 32 })).toBeUndefined();
  });
});
