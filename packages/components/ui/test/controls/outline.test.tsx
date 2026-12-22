/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** A glass surface has one outline: its rim, or a border that means something. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { colorToken, corners, insets, px, rgba, type BorderSpec } from '@kgx/ir';
import { Box, FloatingTabBar, GlassRim, Input, KgxUiProvider, TabBar } from '../../src/index.js';

const edge: BorderSpec = { width: 1, color: colorToken('materialEdge') };

function surface(border: BorderSpec, props: { reducedTransparency?: boolean } = {}, padded = true) {
  const html = renderToStaticMarkup(
    <KgxUiProvider mode="dark" {...props}>
      <Box
        id="glass"
        style={{
          border,
          corners: corners(26),
          layout: { height: px(80), ...(padded ? { padding: insets(12) } : {}) },
        }}
      >
        <i data-kept="yes" />
        <GlassRim preset="card" radiusPx={25} />
      </Box>
    </KgxUiProvider>,
  );
  const style = /id="glass"[^>]*style="([^"]*)"|style="([^"]*)"[^>]*id="glass"/.exec(html);
  return {
    html,
    style: style?.[1] ?? style?.[2] ?? '',
    rim: html.includes('data-kgx-glass-rim'),
  };
}

describe('the outline of a glass surface', () => {
  it('is the rim alone, and the text inside does not move', () => {
    const { style, rim, html } = surface(edge);
    expect(rim).toBe(true);
    expect(style).not.toMatch(/border:/);
    expect(style).toContain('padding-left:13px');
    expect(html).toContain('data-kept="yes"');
  });

  it('lets a picture that reaches the edge go on reaching it', () => {
    expect(surface(edge, {}, false).style).not.toMatch(/padding/);
  });

  it('takes the colour of the border it replaces', () => {
    const { html } = surface({ width: 1, color: rgba(255, 150, 60, 0.3) });
    expect(html).toContain('data-rim-mode="tint"');
    expect(html).not.toMatch(/border:1px/);
  });

  it('gives way to a border that says something, and to one somebody made wide', () => {
    const wrong = surface({ width: 1, color: colorToken('critical') });
    expect(wrong.rim).toBe(false);
    expect(wrong.style).toMatch(/border:1px/);
    const wide = surface({ width: 3, color: rgba(255, 0, 0, 1) });
    expect(wide.style).toMatch(/border:3px/);
  });

  it('leaves danger to a rim that is already red, and a selection to its border', () => {
    const key = (name: 'critical' | 'accent') =>
      renderToStaticMarkup(
        <KgxUiProvider mode="dark">
          <Box style={{ border: { width: 1, color: colorToken(name, 0.5) } }}>
            <GlassRim preset="circle" radiusPx={20} tintColor={colorToken('critical')} />
          </Box>
        </KgxUiProvider>,
      );
    expect(key('critical')).toContain('data-rim-mode="tint"');
    expect(key('critical')).not.toMatch(/border:1px/);
    expect(key('accent')).not.toContain('data-kgx-glass-rim');
    expect(key('accent')).toMatch(/border:1px/);
  });

  it('keeps the border where there is no rim to replace it', () => {
    expect(surface(edge, { reducedTransparency: true }).style).toMatch(/border:1px/);
  });

  it('is single on the controls of the kit', () => {
    const items = [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
    ];
    for (const control of [
      <Input key="input" placeholder="Name" />,
      <TabBar key="tabs" items={items} value="a" />,
      <FloatingTabBar key="bar" items={items} value="a" />,
    ]) {
      const html = renderToStaticMarkup(<KgxUiProvider mode="dark">{control}</KgxUiProvider>);
      expect(html).toContain('data-kgx-glass-rim');
      expect(html).not.toMatch(/border:(0\.5|1)px solid rgba\(255, 255, 255/);
    }
  });
});
