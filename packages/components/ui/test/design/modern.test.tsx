// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acryl } from '@kgx/theme-acryl';
import { classic } from '@kgx/theme-classic';
import { fluent } from '@kgx/theme-fluent';
import { mizu } from '@kgx/theme-mizu';
import {
  ActionMenu,
  Alert,
  Badge,
  Calendar,
  Chip,
  Command,
  createMemoryFileSystem,
  FileManager,
  Kbd,
  KgxIconProvider,
  KgxUiProvider,
  SegmentedControl,
  Spotlight,
  Tooltip,
  Window,
  type IconProvider,
} from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const dispose: (() => void)[] = [];
afterEach(() => {
  dispose.splice(0).forEach((fn) => fn());
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const tree = {
  id: 'root',
  name: 'Home',
  children: [
    { id: 'docs', name: 'Documents', children: [{ id: 'notes', name: 'Notes.txt', size: 1200 }] },
    { id: 'empty', name: 'Empty', children: [] },
  ],
};

const locations = [
  {
    title: 'Locations',
    items: [
      { id: 'root', label: 'Home', icon: 'home' },
      { id: 'docs', label: 'Documents', icon: 'folder' },
    ],
  },
];

async function mount(element: React.ReactNode) {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(860);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(460);
  const parent = document.createElement('div');
  document.body.append(parent);
  const root = createRoot(parent);
  await act(async () => {
    root.render(element);
  });
  dispose.push(() => act(() => root.unmount()));
  return parent;
}

describe('Acryl (Windows 10) and Fluent (Windows 11) adaptations', () => {
  it('adapts Acryl (Windows 10) components and Ribbon File Explorer with 0px corners', async () => {
    const fs = createMemoryFileSystem(tree);
    const parent = await mount(
      <KgxUiProvider design={acryl} mode="light">
        <FileManager fileSystem={fs} locations={locations} windowControls={{ onClose: () => {} }} />
        <Spotlight placeholder="Type here to search" />
        <Calendar defaultValue={{ year: 2026, month: 12, day: 15 }} />
        <Command defaultOpen>
          <Command.Container>
            <Command.Header>
              <Command.InputGroup>
                <Command.InputGroup.Input />
              </Command.InputGroup>
            </Command.Header>
            <Command.List>
              <Command.Item>Settings</Command.Item>
            </Command.List>
          </Command.Container>
        </Command>
        <Badge>7</Badge>
        <Chip>Acrylic</Chip>
        <Kbd>Win+E</Kbd>
        <Alert status="accent">
          <Alert.Content>
            <Alert.Title>Update</Alert.Title>
          </Alert.Content>
        </Alert>
      </KgxUiProvider>,
    );
    expect(parent.querySelector('[aria-label="Ribbon tabs"]')).not.toBeNull();
    const spotField = parent.querySelector<HTMLElement>('[data-kgx-kind="spotlight-field"]')!;
    expect(spotField.style.borderTopLeftRadius).toBe('0px');
    expect(spotField.getAttribute('style')).toContain('backdrop-filter');
    // Win10 Acryl uses a clean Acrylic search box, NOT Win8's chunky right square submit button
    expect(parent.querySelector('button[aria-label="Submit search"]')).toBeNull();
    const cal = parent.querySelector<HTMLElement>('[role="application"][aria-label="Calendar"]')!;
    expect(cal.style.borderTopLeftRadius).toBe('0px');
    expect(
      parent.querySelector<HTMLElement>('[data-kgx-kind="command-container"]')!.style
        .borderTopLeftRadius,
    ).toBe('0px');
    expect(
      parent.querySelector<HTMLElement>('[data-kgx-kind="badge"]')!.style.borderTopLeftRadius,
    ).toBe('0px');
    const alert = parent.querySelector<HTMLElement>('[role="status"]')!;
    expect(alert.style.borderTopLeftRadius).toBe('0px');
    expect(alert.style.borderLeftWidth).toBe('2px');
    expect(alert.style.boxShadow).toBe('');
  });

  it('adapts Fluent (Windows 11) components and Command Bar File Explorer with 4/8px radii', async () => {
    const fs = createMemoryFileSystem(tree);
    const parent = await mount(
      <KgxUiProvider design={fluent} mode="light">
        <FileManager fileSystem={fs} locations={locations} windowControls={{ onClose: () => {} }} />
        <Spotlight placeholder="Search apps, settings, and documents" />
        <Calendar defaultValue={{ year: 2026, month: 12, day: 15 }} />
        <Command defaultOpen>
          <Command.Container>
            <Command.Header>
              <Command.InputGroup>
                <Command.InputGroup.Input />
              </Command.InputGroup>
            </Command.Header>
            <Command.List>
              <Command.Item>Files</Command.Item>
            </Command.List>
          </Command.Container>
        </Command>
        <ActionMenu
          open
          aria-label="Fluent menu"
          items={[{ label: 'Refresh', onSelect: () => {} }]}
        />
        <Tooltip defaultOpen>
          <Tooltip.Trigger>
            <span>Help</span>
          </Tooltip.Trigger>
          <Tooltip.Content>WinUI 3 tip</Tooltip.Content>
        </Tooltip>
        <Badge>9</Badge>
        <Chip>Mica</Chip>
        <Kbd>Win+I</Kbd>
        <Alert status="warning">
          <Alert.Content>
            <Alert.Title>Restart required</Alert.Title>
          </Alert.Content>
        </Alert>
      </KgxUiProvider>,
    );
    expect(parent.querySelector('[aria-label="Ribbon tabs"]')).toBeNull();
    expect(parent.querySelector('[role="toolbar"][aria-label="Command bar"]')).not.toBeNull();
    expect(parent.textContent).toContain('New');
    expect(parent.textContent).toContain('Sort');
    const detailsBtn = parent.querySelector<HTMLButtonElement>('button[aria-label="Details"]')!;
    await act(async () => detailsBtn.click());
    expect(parent.querySelector('[aria-label="File preview"]')).not.toBeNull();

    const spotField = parent.querySelector<HTMLElement>('[data-kgx-kind="spotlight-field"]')!;
    expect(spotField.style.borderTopLeftRadius).toBe('8px');
    expect(spotField.getAttribute('style')).toContain('backdrop-filter');
    const cal = parent.querySelector<HTMLElement>('[role="application"][aria-label="Calendar"]')!;
    expect(cal.style.borderTopLeftRadius).toBe('8px');
    // WinUI 3 CalendarView uses circular pill selection for day cells
    const selectedDay = cal.querySelector<HTMLElement>('[role="gridcell"][aria-selected="true"]')!;
    expect(selectedDay).not.toBeNull();
    expect(selectedDay.style.borderTopLeftRadius).toBe('999px');
    expect(
      parent.querySelector<HTMLElement>('[data-kgx-kind="command-container"]')!.style
        .borderTopLeftRadius,
    ).toBe('8px');
    expect(parent.querySelector<HTMLElement>('[role="tooltip"]')!.style.borderTopLeftRadius).toBe(
      '4px',
    );
    expect(
      parent.querySelector<HTMLElement>('[data-kgx-kind="badge"]')!.style.borderTopLeftRadius,
    ).toBe('4px');
    const alert = parent.querySelector<HTMLElement>('[role="alert"]')!;
    expect(alert.style.borderTopLeftRadius).toBe('4px');
    expect(alert.style.boxShadow).toBe('');
    const menu = document.querySelector<HTMLElement>('[role="menu"][aria-label="Fluent menu"]')!;
    expect(menu).not.toBeNull();
    expect(menu.parentElement?.querySelector('[data-kgx-glass-rim]')).toBeNull();
  });

  it('uses dark surface tint for Acryl and Fluent window frames in dark mode', async () => {
    const acrylDark = await mount(
      <KgxUiProvider design={acryl} mode="dark">
        <FileManager
          fileSystem={createMemoryFileSystem(tree)}
          locations={locations}
          windowControls={{ onClose: () => {} }}
        />
      </KgxUiProvider>,
    );
    const acrylFrame = acrylDark.querySelector<HTMLElement>('[role="group"][aria-labelledby]')!;
    expect(acrylFrame.style.backgroundColor).toContain('rgba(31, 31, 31');
    expect(acrylFrame.getAttribute('style')).toContain('backdrop-filter');

    const fluentDark = await mount(
      <KgxUiProvider design={fluent} mode="dark">
        <FileManager
          fileSystem={createMemoryFileSystem(tree)}
          locations={locations}
          windowControls={{ onClose: () => {} }}
        />
      </KgxUiProvider>,
    );
    const fluentFrame = fluentDark.querySelector<HTMLElement>('[role="group"][aria-labelledby]')!;
    expect(fluentFrame.style.backgroundColor).toContain('rgba(32, 32, 32');
    expect(fluentFrame.getAttribute('style')).toContain('backdrop-filter');
  });

  it('gives hovered Classic menu items readable accentForeground ink', async () => {
    await mount(
      <KgxUiProvider design={classic} mode="light">
        <ActionMenu
          open
          aria-label="Classic contrast"
          items={[{ label: 'Open', onSelect: () => {} }]}
        />
      </KgxUiProvider>,
    );
    const menu = document.querySelector<HTMLElement>(
      '[role="menu"][aria-label="Classic contrast"]',
    )!;
    await act(async () => {
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    const menuItem = menu.querySelector<HTMLElement>('[role="menuitem"]')!;
    const label = menuItem.querySelector<HTMLElement>('span') ?? menuItem;
    expect(label.style.color).toBe('rgb(255, 255, 255)');
  });

  it('matches SegmentedControl track and indicator radii on Fluent, Acryl, and Mizu', async () => {
    const items = [
      { value: 'dom', label: 'DOM' },
      { value: 'wasm', label: 'WASM' },
    ];
    const fluentEl = await mount(
      <KgxUiProvider design={fluent} mode="light">
        <SegmentedControl aria-label="Renderer" items={items} value="dom" />
      </KgxUiProvider>,
    );
    const fluentGroup = fluentEl.querySelector<HTMLElement>('[role="radiogroup"]')!;
    expect(fluentGroup.style.borderTopLeftRadius).toBe('4px');
    const fluentLayers = fluentGroup.querySelectorAll<HTMLElement>('[aria-hidden="true"]');
    expect(fluentLayers[0]!.style.borderTopLeftRadius).toBe('4px');
    expect(fluentLayers[1]!.style.borderTopLeftRadius).toBe('4px');
    expect(fluentLayers[1]!.style.borderBottomWidth).toBe('1px');

    const acrylEl = await mount(
      <KgxUiProvider design={acryl} mode="light">
        <SegmentedControl aria-label="Renderer" items={items} value="dom" />
      </KgxUiProvider>,
    );
    const acrylGroup = acrylEl.querySelector<HTMLElement>('[role="radiogroup"]')!;
    expect(acrylGroup.style.borderTopLeftRadius).toBe('0px');
    const acrylLayers = acrylGroup.querySelectorAll<HTMLElement>('[aria-hidden="true"]');
    expect(acrylLayers[0]!.style.borderTopLeftRadius).toBe('0px');
    expect(acrylLayers[1]!.style.borderTopLeftRadius).toBe('0px');
    expect(acrylLayers[1]!.style.backgroundColor).toBe('rgb(255, 255, 255)');

    const mizuEl = await mount(
      <KgxUiProvider design={mizu} mode="dark">
        <SegmentedControl aria-label="Renderer" items={items} value="dom" />
      </KgxUiProvider>,
    );
    const mizuGroup = mizuEl.querySelector<HTMLElement>('[role="radiogroup"]')!;
    expect(mizuGroup.style.borderTopLeftRadius).toBe('999px');
  });

  it('renders window caption buttons through the active IconProvider in outline mode', async () => {
    const calls: Array<{ name: string; filled?: unknown; variant?: unknown; weight?: unknown }> =
      [];
    const customPack: IconProvider = {
      id: 'test-pack',
      label: 'Test Pack',
      options: [
        { kind: 'boolean', key: 'filled', label: 'Filled', defaultValue: false },
        {
          kind: 'select',
          key: 'variant',
          label: 'Variant',
          defaultValue: 'outline',
          options: [
            { value: 'outline', label: 'Outline' },
            { value: 'solid', label: 'Solid' },
          ],
        },
        {
          kind: 'select',
          key: 'weight',
          label: 'Weight',
          defaultValue: 'regular',
          options: [
            { value: 'regular', label: 'Regular' },
            { value: 'fill', label: 'Fill' },
          ],
        },
      ],
      resolve(name, options) {
        calls.push({
          name,
          filled: options?.filled,
          variant: options?.variant,
          weight: options?.weight,
        });
        return {
          body: '<path fill="none" stroke="currentColor" stroke-width="1.5" d="M3 3h18v18H3z"/>',
        };
      },
    };
    const parent = await mount(
      <KgxUiProvider design={fluent} mode="light">
        <KgxIconProvider
          iconPack={customPack}
          iconOptions={{ filled: true, variant: 'solid', weight: 'fill' }}
        >
          <Window
            title="Fluent"
            controls={{ onMinimize: () => {}, onZoom: () => {}, onClose: () => {} }}
          >
            Body
          </Window>
        </KgxIconProvider>
      </KgxUiProvider>,
    );
    const controls = parent.querySelector<HTMLElement>(
      '[role="group"][aria-label="Window controls"]',
    )!;
    expect(controls.querySelectorAll('path[d="M3 3h18v18H3z"]').length).toBe(3);
    expect(calls.find((c) => c.name === 'stop')).toMatchObject({
      filled: false,
      variant: 'outline',
      weight: 'regular',
    });
  });
});
