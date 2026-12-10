/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DOM_HOST_ADAPTER, HausUiProvider } from '../support/index.js';
import { VirtualSections } from '../../src/web/index.js';

type Room = { readonly id: string; readonly devices: number };
const ROOMS: readonly Room[] = [
  { id: 'kitchen', devices: 8 },
  { id: 'hall', devices: 3 },
  { id: 'porch', devices: 5 },
];

function render() {
  const estimateHeight = vi.fn(
    (room: Room, columns: number) => Math.ceil(room.devices / columns) * 100,
  );
  const html = renderToStaticMarkup(
    <HausUiProvider mode="dark" host={DOM_HOST_ADAPTER}>
      <VirtualSections
        items={ROOMS}
        getKey={(room) => room.id}
        estimateHeight={estimateHeight}
        renderSection={(room) => <h2>{room.id}</h2>}
        scrollRef={{ current: null }}
      />
    </HausUiProvider>,
  );
  return { html, estimateHeight };
}

describe('VirtualSections', () => {
  it('reserves the estimated height of every section before measuring', () => {
    const { html, estimateHeight } = render();
    expect(html).toContain('data-section-count="3"');
    // One column until a column probe reports the grid: 800 + 300 + 500.
    expect(html).toMatch(
      /^<div style="[^"]*height:1600px[^"]*"[^>]*data-haus-kind="virtual-sections"/,
    );
    expect(estimateHeight.mock.calls.every(([, columns]) => columns === 1)).toBe(true);
    expect(html).toContain('overflow-anchor:none');
  });

  it('renders no column probe unless one is given', () => {
    expect(render().html).not.toContain('visibility:hidden');
  });
});
