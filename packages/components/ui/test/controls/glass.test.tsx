/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DOM_HOST_ADAPTER,
  Glass,
  GlassLayer,
  HausUiProvider,
  NativeIrHostAdapter,
  Text,
} from '../support/index.js';

describe('Glass', () => {
  it('draws its Liquid Glass backdrop on a hidden sibling layer behind the content', () => {
    // Ported from Haus packages/ui/test/shader/backdrop.test.ts (Haus `main` @ dec03d2e).
    const html = renderToStaticMarkup(
      <HausUiProvider mode="dark">
        <Glass id="test-glass-card">
          <Text>Inner content</Text>
        </Glass>
      </HausUiProvider>,
    );
    expect(html).not.toMatch(/id="test-glass-card"[^>]*data-haus-shader=/);
    expect(html).toMatch(/aria-hidden="true"[^>]*data-haus-shader="haus\.liquid-glass\.v1"/);
  });
});

describe('GlassLayer', () => {
  it('fills its parent behind the content, ignores the pointer and is hidden from assistive technology', () => {
    const html = renderToStaticMarkup(
      <HausUiProvider mode="dark" host={DOM_HOST_ADAPTER}>
        <GlassLayer radiusPx={18} />
      </HausUiProvider>,
    );
    expect(html).toContain('data-haus-kind="glass-layer"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/position:absolute/);
    expect(html).toMatch(/pointer-events:none/);
  });

  it('renders as a Liquid Glass shader layer on the native host, with clamped strengths', () => {
    const host = new NativeIrHostAdapter();
    renderToStaticMarkup(
      <HausUiProvider mode="dark" host={host}>
        <GlassLayer blurPx={99} refractionStrength={-99} />
      </HausUiProvider>,
    );
    const layer = host.takeRecords().find((record) => record.props.dataKind === 'glass-layer');
    expect(layer?.shaders.map((shader) => shader.shaderId)).toContain('haus.liquid-glass.v1');
    const node = JSON.stringify(layer?.node);
    expect(node).toContain('"blurRadiusPx":32');
    expect(node).toContain('"refractionStrength":{"type":"f32","value":-40}');
  });
});
