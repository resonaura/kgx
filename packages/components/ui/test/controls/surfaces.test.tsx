/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import {
  Box,
  Card,
  KgxCard,
  KgxSelect,
  KgxUiProvider,
  Select,
  UiNode,
  composeStyles,
  corners,
  rgba,
  resolveInteractiveStyle,
} from '../support/index.js';
import type { HostGlassRimProps } from '@kgx/host';
import { NativeIrHostAdapter } from '@kgx/renderer-mobile/compilers';

class Host extends NativeIrHostAdapter {
  readonly rims: HostGlassRimProps[] = [];
  renderGlassRim(props: HostGlassRimProps) {
    this.rims.push(props);
    return null;
  }
}
function native(child: React.ReactNode, reducedTransparency = false) {
  const host = new Host();
  renderToStaticMarkup(
    <KgxUiProvider host={host} mode="dark" reducedTransparency={reducedTransparency}>
      {child}
    </KgxUiProvider>,
  );
  return host;
}
it('layers an optically customized rim with the ordinary border and inherits the component corner shape', () => {
  const host = native(
    <Box
      id="surface"
      style={{
        border: { width: 3, color: rgba(255, 0, 0, 1) },
        corners: corners(18, 'superellipse'),
        glassRim: { preset: 'card', opacity: 0.6, tintColor: rgba(0, 255, 0, 1) },
      }}
    >
      Content
    </Box>,
  );
  expect(
    host.takeRecords().find((record) => record.node.id === 'surface')?.node.paint,
  ).toMatchObject({ borderWidthPx: 3, borderColorRgba: [1, 0, 0, 1] });
  expect(host.rims).toEqual([
    { preset: 'card', radiusPx: 18, continuous: true, opacity: 0.6, tintColor: rgba(0, 255, 0, 1) },
  ]);
});
it('preserves independent rim settings through composition, interaction and serialization, including explicit removal', () => {
  const style = composeStyles(
    {
      glassRim: { preset: 'card', opacity: 0.46 },
      border: { width: 1, color: rgba(255, 0, 0, 1) },
    },
    { glassRim: { opacity: 0.7 }, states: { hover: { glassRim: { opacity: 0.8 } } } },
  );
  const hovered = resolveInteractiveStyle(style, { hovered: true });
  expect(new UiNode({ kind: 'box', style: hovered }).toIR().style).toMatchObject({
    border: { width: 1 },
    glassRim: { preset: 'card', opacity: 0.8 },
  });
  expect(native(<Box style={composeStyles(style, { glassRim: false })} />).rims).toHaveLength(0);
  expect(native(<Box style={style} />, true).rims).toHaveLength(0);
});
it('gives new and legacy cards the neutral server surface with the rim as their only outline, and permits a frame', () => {
  for (const child of [<Card key="card" id="card" />, <KgxCard key="legacy" id="card" />]) {
    const host = native(child);
    const record = host.takeRecords().find((record) => record.node.id === 'card');
    expect(record?.node.paint.fillKind).toBe('solid');
    expect(record?.node.paint.borderWidthPx).toBe(0);
    expect(host.rims).toHaveLength(1);
    expect(host.rims[0]?.opacity).toBe(0.46);
  }
  const host = native(
    <Card
      id="card"
      style={{ border: { width: 2, color: rgba(0, 0, 255, 1) }, glassRim: { opacity: 0.2 } }}
    />,
  );
  expect(
    host.takeRecords().find((record) => record.node.id === 'card')?.node.paint.borderWidthPx,
  ).toBe(2);
  expect(host.rims[0]?.opacity).toBe(0.2);
});
it('uses pointer cursor on interactive or pressable cards and leaves static cards default', () => {
  const html = renderToStaticMarkup(
    <KgxUiProvider>
      <Card id="static-card">Static</Card>
      <Card id="interactive-card" interactive>
        Interactive
      </Card>
      <Card id="pressable-card" onPress={() => undefined}>
        Pressable
      </Card>
    </KgxUiProvider>,
  );
  const extract = (id: string) => {
    const match = html.match(new RegExp(`<[^>]+id="${id}"[^>]*>`));
    return match?.[0] ?? '';
  };
  expect(extract('static-card')).not.toContain('cursor:pointer');
  expect(extract('interactive-card')).toContain('cursor:pointer');
  expect(extract('pressable-card')).toContain('cursor:pointer');
});
it('routes old Select callers to the kit picker and retains native form value, required and disabled semantics', () => {
  const html = renderToStaticMarkup(
    <KgxUiProvider>
      <KgxSelect
        id="legacy"
        value="auto"
        label="Mode"
        options={[{ value: 'auto', label: 'Automatic' }]}
        required
        onChange={() => undefined}
      />
      <Select
        id="kit"
        name="mode"
        value="auto"
        items={[{ value: 'auto', label: 'Automatic' }]}
        disabled
      />
    </KgxUiProvider>,
  );
  expect(html).toContain('id="legacy"');
  expect(html).toContain('role="combobox"');
  expect(html).toContain('aria-haspopup="listbox"');
  expect(html).toContain('aria-required="true"');
  expect(html).toContain('name="mode"');
  expect(html).toContain('selected=""');
  expect(html).toContain('tabindex="-1"');
  expect(html).toContain('aria-hidden="true"');
});
