// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AdaptiveContainer,
  DataGrid,
  KgxUiProvider,
  type DataGridColumn,
} from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

interface Device {
  readonly id: string;
  readonly name: string;
  readonly room: string;
  readonly power: number;
  readonly parts?: readonly Device[];
}
const devices: readonly Device[] = [
  { id: 'lamp', name: 'Lamp', room: 'Hall', power: 9 },
  {
    id: 'strip',
    name: 'Strip',
    room: 'Study',
    power: 40,
    parts: [{ id: 'socket', name: 'Socket', room: 'Study', power: 5 }],
  },
  { id: 'blind', name: 'Blind', room: 'Bedroom', power: 2 },
];
const columns: readonly DataGridColumn<Device>[] = [
  { id: 'name', header: 'Name', accessorKey: 'name', isRowHeader: true, allowsSorting: true },
  { id: 'room', header: 'Room', accessorKey: 'room' },
  { id: 'power', header: 'Power', accessorKey: 'power', allowsSorting: true },
];

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function show(width: number, props: Partial<React.ComponentProps<typeof DataGrid<Device>>> = {}) {
  act(() =>
    root.render(
      <KgxUiProvider viewportWidth={1400} viewportHeight={900}>
        <AdaptiveContainer extent={{ width, height: 600 }}>
          <DataGrid<Device>
            aria-label="Devices"
            data={devices}
            columns={columns}
            selectionMode="multiple"
            getChildren={(device) => device.parts}
            {...props}
          />
        </AdaptiveContainer>
      </KgxUiProvider>,
    ),
  );
}
const cards = () => [
  ...container.querySelectorAll<HTMLElement>('[data-kgx-kind="data-grid-card"]'),
];
const titles = () =>
  cards().map((card) => /Lamp|Strip|Socket|Blind/.exec(card.textContent ?? '')?.[0]);
const press = (label: string) => {
  const target =
    container.querySelector<HTMLElement>(`[aria-label="${label}"]`) ??
    [...container.querySelectorAll<HTMLElement>('button')].find(
      (item) => item.textContent === label,
    );
  if (!target) throw new Error(`no ${label}`);
  act(() => target.click());
};

describe('a data grid in a narrow container', () => {
  it('names every value instead of hiding columns behind a scroll', () => {
    show(900);
    expect(container.querySelector('[role="grid"]')).not.toBeNull();
    expect(cards()).toHaveLength(0);

    show(260);
    expect(container.querySelector('[role="grid"]')).toBeNull();
    expect(titles()).toEqual(['Lamp', 'Strip', 'Blind']);
    expect(cards()[0]?.textContent).toBe('LampRoomHallPower9');
  });

  it('keeps sorting, selection and expansion through a change of shape', () => {
    const onSelectionChange = vi.fn<(keys: unknown) => void>();
    show(260, { onSelectionChange });
    press('Power');
    expect(titles()).toEqual(['Blind', 'Lamp', 'Strip']);
    press('Power');
    expect(titles()).toEqual(['Strip', 'Lamp', 'Blind']);
    press('Expand row');
    expect(titles()).toEqual(['Strip', 'Socket', 'Lamp', 'Blind']);
    act(() => cards()[2]?.click());
    expect(onSelectionChange).toHaveBeenLastCalledWith(new Set(['lamp']));

    show(900, { onSelectionChange });
    const rows = [...container.querySelectorAll<HTMLElement>('[role="row"]')].slice(1);
    expect(rows.map((row) => /Lamp|Strip|Socket|Blind/.exec(row.textContent ?? '')?.[0])).toEqual([
      'Strip',
      'Socket',
      'Lamp',
      'Blind',
    ]);
    expect(rows.map((row) => row.getAttribute('aria-selected'))).toEqual([
      'false',
      'false',
      'true',
      'false',
    ]);
  });

  it('runs the row action once, and never for a disabled row', () => {
    const onRowAction = vi.fn<(key: unknown, row: Device) => void>();
    show(260, { onRowAction, selectionMode: 'none', disabledKeys: ['blind'] });
    act(() => cards()[0]?.click());
    act(() => cards()[2]?.click());
    expect(onRowAction.mock.calls).toEqual([['lamp', devices[0]]]);
  });

  it('keeps its columns when rows can be dragged, and says so when it is empty', () => {
    show(260, { onReorder: () => {} });
    expect(container.querySelector('[role="grid"]')).not.toBeNull();
    show(260, { data: [] });
    expect(container.textContent).toContain('No rows to display.');
  });
});
