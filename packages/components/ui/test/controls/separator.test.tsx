/* SPDX-License-Identifier: Apache-2.0. */
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { base } from '@kgx/theme-base';
import { luna } from '@kgx/theme-luna';
import type { HostDividerProps } from '@kgx/host';
import { NativeIrHostAdapter } from '@kgx/renderer-mobile/compilers';
import { KgxUiProvider, Separator } from '../../src/index.js';

function markup(props: Parameters<typeof Separator>[0] = {}) {
  return renderToStaticMarkup(h(KgxUiProvider, { mode: 'dark' }, h(Separator, props)));
}

describe('Separator', () => {
  it('preserves horizontal/vertical semantics and hides decorative dividers from accessibility', () => {
    expect(markup({ id: 'line' })).toContain('role="separator"');
    expect(markup({ id: 'line' })).toContain('aria-orientation="horizontal"');
    expect(markup({ orientation: 'vertical' })).toContain('aria-orientation="vertical"');
    const decorative = markup({ isDecorative: true, orientation: 'vertical' });
    expect(decorative).toContain('role="none"');
    expect(decorative).toContain('aria-hidden="true"');
    expect(decorative).not.toContain('aria-orientation');
  });

  it('composes the existing Divider geometry with variants and explicit style overrides', () => {
    const values: HostDividerProps[] = [];
    for (const variant of ['default', 'secondary', 'tertiary'] as const)
      markup({
        variant,
        render: (props) => {
          values.push(props);
          return h('span', { 'data-custom': true });
        },
      });
    expect(values.map((props) => props.style?.opacity)).toEqual([1, 0.65, 0.35]);
    expect(values[0]?.style?.layout?.height).toEqual({ unit: 'px', value: 1 });
    let vertical: HostDividerProps | undefined;
    markup({
      orientation: 'vertical',
      style: { opacity: 0.8 },
      render: (props) => {
        vertical = props;
        return h('span');
      },
    });
    expect(vertical?.orientation).toBe('vertical');
    expect(vertical?.style?.layout?.width).toEqual({ unit: 'px', value: 1 });
    expect(vertical?.style?.opacity).toBe(0.8);
  });

  it('carries the selected theme and semantics through the existing mobile IR host', () => {
    const records = [];
    for (const design of [base, luna]) {
      const host = new NativeIrHostAdapter();
      renderToStaticMarkup(
        h(
          KgxUiProvider,
          { host, design, mode: 'light' },
          h(Separator, { orientation: 'vertical' }),
        ),
      );
      const line = host.takeRecords().find((record) => record.kind === 'divider');
      expect(line).toBeDefined();
      records.push(line);
    }
    expect(records[0]?.props).toMatchObject({ orientation: 'vertical', isDecorative: false });
    expect(records[1]?.props).toMatchObject({ orientation: 'vertical', isDecorative: false });
    expect(records[0]?.node.layout.width).toEqual({ kind: 'px', value: 1 });
    expect(records[0]?.node.paint.fillColorRgba).not.toEqual(records[1]?.node.paint.fillColorRgba);
  });
});
