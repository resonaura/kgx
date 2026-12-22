// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AdaptiveContainer,
  AdaptiveRow,
  KgxDialog,
  KgxUiProvider,
  NavigationList,
  TabShell,
  Text,
  useColumns,
  type AdaptiveFacts,
} from '../../src/index.js';
import { px } from '@kgx/ir';
import { EXPANDED, minimizeOnScroll } from '../../src/primitives/navigation/mobile/minimize.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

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
const touch = { available: ['touch'], active: 'touch', hover: false } as const;
const show = (node: React.ReactNode, facts?: Pick<AdaptiveFacts, 'keyboard' | 'input'>) =>
  act(() =>
    root.render(
      <KgxUiProvider
        viewportWidth={390}
        viewportHeight={844}
        adaptive={{ safeArea: { top: 59, right: 0, bottom: 34, left: 0 }, ...facts }}
      >
        {node}
      </KgxUiProvider>,
    ),
  );

const tabs = [
  { value: 'home', label: 'Home' },
  { value: 'rooms', label: 'Rooms' },
  { value: 'menu', label: 'More' },
] as const;

describe('a bar that steps back while the page is read', () => {
  const travel = (...offsets: number[]) => offsets.reduce(minimizeOnScroll, EXPANDED).minimized;

  it('follows the direction, not each small movement', () => {
    expect(travel(10, 20)).toBe(false);
    expect(travel(10, 40, 80)).toBe(true);
    expect(travel(100, 95, 90)).toBe(true);
    expect(travel(100, 85)).toBe(false);
    expect(travel(100, 85, 100)).toBe(false);
  });

  it('is whole at the top, also while the page is pulled past it', () => {
    expect(travel(300, 4)).toBe(false);
    expect(travel(300, -60)).toBe(false);
    expect(travel(-60, -20, 0)).toBe(false);
  });
});

describe('TabShell', () => {
  const shell = (onValueChange = vi.fn()) => (
    <TabShell id="tabs" items={tabs} value="home" aria-label="Main" onValueChange={onValueChange}>
      <TabShell.Page id="page">
        <Text>Page</Text>
      </TabShell.Page>
    </TabShell>
  );

  it('leads to the main places and says which one is open', () => {
    const onValueChange = vi.fn();
    show(shell(onValueChange));
    const bar = container.querySelector('[role="tablist"]');
    expect(bar?.getAttribute('aria-label')).toBe('Main');
    expect(container.querySelector('#tabs-home')?.getAttribute('aria-selected')).toBe('true');
    act(() => container.querySelector<HTMLElement>('#tabs-rooms')?.click());
    expect(onValueChange).toHaveBeenCalledWith('rooms');
  });

  it('leaves the page room to scroll clear of the bar and the home indicator', () => {
    show(shell());
    const spacer = [...container.querySelectorAll<HTMLElement>('#page [aria-hidden="true"]')].at(
      -1,
    );
    expect(spacer?.style.height).toBe('98px');
  });

  it('changes to the pages of one thing and back, one row at a time', () => {
    vi.useFakeTimers();
    const onBack = vi.fn();
    const onPage = vi.fn();
    const at = (open: boolean) =>
      show(
        <TabShell
          id="tabs"
          items={tabs}
          value="menu"
          nested={
            open
              ? {
                  'aria-label': 'Willow Hub',
                  backLabel: 'Servers',
                  items: ['overview', 'disks', 'logs'].map((id) => ({ value: id, label: id })),
                  value: 'overview',
                  onValueChange: onPage,
                  onBack,
                }
              : undefined
          }
        />,
      );
    const row = (selector: string) => container.querySelector(selector)?.closest('[inert]');
    at(false);
    expect(container.querySelector('#tabs-nested')).toBeNull();
    at(true);
    act(() => vi.runAllTimers());
    expect(row('#tabs-home')).not.toBeNull();
    expect(row('#tabs-nested-disks')).toBeNull();
    act(() => container.querySelector<HTMLElement>('#tabs-nested-disks')?.click());
    expect(onPage).toHaveBeenCalledWith('disks');
    act(() => container.querySelector<HTMLElement>('#tabs-back')?.click());
    expect(onBack).toHaveBeenCalledTimes(1);
    at(false);
    // Still drawn while it slides away, and out of reach.
    expect(row('#tabs-nested-disks')).not.toBeNull();
    expect(row('#tabs-home')).toBeNull();
    act(() => vi.runAllTimers());
    expect(container.querySelector('#tabs-nested')).toBeNull();
    vi.useRealTimers();
  });

  it('gives way to the keyboard', () => {
    show(shell(), { keyboard: 320 });
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(container.textContent).toContain('Page');
  });
});

it('lists every place with its count, and skips empty groups', () => {
  const onSelect = vi.fn();
  show(
    <NavigationList
      idPrefix="menu-"
      sections={[
        { title: 'HOME', items: [{ value: 'devices', label: 'Devices', badge: 29 }] },
        { title: 'EMPTY', items: [] },
      ]}
      onSelect={onSelect}
    />,
  );
  const row = container.querySelector<HTMLElement>('#menu-devices');
  expect(row?.getAttribute('aria-label')).toBe('Devices, 29');
  expect(container.textContent).not.toContain('EMPTY');
  act(() => row?.click());
  expect(onSelect).toHaveBeenCalledWith('devices');
});

it('arranges by the room of the container, not of the window', () => {
  function Columns() {
    return <Text id="columns">{String(useColumns({ min: 250, limit: 3 }))}</Text>;
  }
  const at = (width: number) =>
    show(
      <AdaptiveContainer extent={{ width, height: 600 }}>
        <Columns />
        <AdaptiveRow id="row">
          <Text>Appearance</Text>
        </AdaptiveRow>
      </AdaptiveContainer>,
    );
  at(320);
  expect(container.querySelector('#columns')?.textContent).toBe('1');
  expect(container.querySelector<HTMLElement>('#row')?.style.flexDirection).toBe('column');
  at(900);
  expect(container.querySelector('#columns')?.textContent).toBe('3');
  expect(container.querySelector<HTMLElement>('#row')?.style.flexDirection).toBe('row');
});

describe('a dialog in a phone-sized window', () => {
  const dialog = (
    <KgxDialog title="Lamp" onClose={() => undefined} style={{ layout: { width: px(640) } }}>
      <Text>Brightness</Text>
    </KgxDialog>
  );
  const panel = () => document.querySelector<HTMLElement>('[role="dialog"]');

  it('is a sheet at the bottom under a finger, clear of the home indicator', () => {
    show(dialog, { input: touch });
    expect(panel()?.style.width).toBe('100%');
    expect(panel()?.parentElement?.style).toMatchObject({
      flexDirection: 'column',
      justifyContent: 'flex-end',
    });
    // One of them is the room of the border that the rim of glass took the place of.
    expect(panel()?.style.paddingBottom).toBe('45px');
  });

  it('stands on the keyboard while a field in it is edited', () => {
    show(dialog, { input: touch, keyboard: 320 });
    expect(panel()?.parentElement?.style.paddingBottom).toBe('328px');
  });

  it('stays in the middle for a pointer, and never gets wider than the window', () => {
    show(dialog);
    expect(panel()?.parentElement?.style.justifyContent).toBe('center');
    expect(panel()?.style.maxWidth).toBe('100%');
  });
});
