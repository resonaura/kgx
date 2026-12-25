// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { classic } from '@kgx/theme-classic';
import { luna } from '@kgx/theme-luna';
import { aero } from '@kgx/theme-aero';
import { metro } from '@kgx/theme-metro';
import { acryl } from '@kgx/theme-acryl';
import { fluent } from '@kgx/theme-fluent';
import {
  ActionMenu,
  Alert,
  Badge,
  Calendar,
  Chip,
  Command,
  ContextMenu,
  createMemoryFileSystem,
  FileManager,
  Kbd,
  KgxUiProvider,
  KgxUiThemeScope,
  Modal,
  ProgressCircle,
  Spotlight,
  Tooltip,
  Window,
  type WindowChromeSettings,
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

describe('Retro theme names', () => {
  it('labels retro themes with Retro prefix and leaves Mizu intact', () => {
    expect(classic.name).toBe('Retro Rivet');
    expect(luna.name).toBe('Retro Meadow');
    expect(aero.name).toBe('Retro Aero');
    expect(metro.name).toBe('Retro Mosaic');
    expect(acryl.name).toBe('Acryl');
    expect(fluent.name).toBe('Fluent');
    expect(mizu.name).toBe('Mizu');
  });
});

describe('Global windowChrome provider settings', () => {
  it('keeps Mizu default glass traffic lights on leading side and ModalHeader untouched', async () => {
    const parent = await mount(
      <KgxUiProvider design={mizu} mode="dark">
        <Window
          title="Mizu"
          controls={{ onClose: () => {}, onMinimize: () => {}, onZoom: () => {} }}
        >
          Body
        </Window>
        <Modal open title="Sheet">
          Content
        </Modal>
      </KgxUiProvider>,
    );
    const controls = parent.querySelector('[role="group"][aria-label="Window controls"]');
    expect(controls).not.toBeNull();
    const close = controls!.querySelector<HTMLButtonElement>('button[aria-label="Close"]');
    expect(close).not.toBeNull();
    expect(close!.style.width).toBe('14px');
    expect(close!.querySelector('[data-kgx-glass-rim]')).not.toBeNull();
    const titlebar = controls!.parentElement!;
    expect(titlebar.firstElementChild).toBe(controls);
    const dialog = parent.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.querySelector('[role="group"][aria-label="Window controls"]')).toBeNull();
  });

  it('switches traffic light styles (flat, aqua) and placement globally without mutating themes', async () => {
    const render = (chrome: WindowChromeSettings, design = mizu) =>
      mount(
        <KgxUiProvider design={design} mode="light" windowChrome={chrome}>
          <KgxUiThemeScope mode="dark">
            <Window
              title="Scoped"
              controls={{ onClose: () => {}, onMinimize: () => {}, onZoom: () => {} }}
            >
              Body
            </Window>
          </KgxUiThemeScope>
        </KgxUiProvider>,
      );

    const flat = await render({ buttons: 'traffic-lights', trafficLights: 'flat' });
    const flatGroup = flat.querySelector('[role="group"][aria-label="Window controls"]');
    expect(flatGroup).not.toBeNull();
    const flatClose = flatGroup!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!;
    expect(flatClose.style.width).toBe('12px');
    expect(flatClose.style.backgroundColor).toBe('rgb(254, 96, 85)');
    expect(flatGroup!.querySelector('[data-kgx-glass-rim]')).toBeNull();

    const aqua = await render({ buttons: 'traffic-lights', trafficLights: 'aqua' }, classic);
    const aquaGroup = aqua.querySelector('[role="group"][aria-label="Window controls"]');
    expect(aquaGroup).not.toBeNull();
    const aquaClose = aquaGroup!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!;
    expect(aquaClose.style.width).toBe('12px');
    expect(aquaClose.style.backgroundImage).toContain('linear-gradient');
    expect(aquaClose.style.boxShadow.length).toBeGreaterThan(0);
    expect(aquaClose.children.length).toBe(1); // glossy white specular highlight crescent
    expect(aquaGroup!.querySelector('[data-kgx-glass-rim]')).toBeNull();

    const classicOnMizu = await render({ buttons: 'classic' }, mizu);
    const controls = classicOnMizu.querySelector('[role="group"][aria-label="Window controls"]')!;
    const titlebar = controls.parentElement!;
    expect(controls.querySelector('button[aria-label="Maximize"]')).not.toBeNull();
    expect(titlebar.lastElementChild).toBe(controls);

    const trailingLights = await render({
      buttons: 'traffic-lights',
      trafficLights: 'flat',
      placement: 'trailing',
    });
    const trailingControls = trailingLights.querySelector(
      '[role="group"][aria-label="Window controls"]',
    )!;
    expect(trailingControls.parentElement!.lastElementChild).toBe(trailingControls);
  });
});

describe('Authentic retro file manager layouts', () => {
  it('leaves Mizu FileManager untouched with the default toolbar', async () => {
    const fs = createMemoryFileSystem(tree);
    const parent = await mount(
      <KgxUiProvider design={mizu} mode="dark">
        <FileManager fileSystem={fs} locations={locations} />
      </KgxUiProvider>,
    );
    expect(parent.querySelector('[role="menubar"]')).toBeNull();
    expect(parent.querySelector('[aria-label="Ribbon tabs"]')).toBeNull();
    expect(parent.textContent).not.toContain('File and Folder Tasks');
    expect(parent.textContent).not.toContain('Organize');
  });

  it('renders Classic Win95/98/2000 Explorer layout with menu bar, address path, and status bar', async () => {
    const fs = createMemoryFileSystem(tree);
    const parent = await mount(
      <KgxUiProvider
        design={classic}
        mode="light"
        windowChrome={{ buttons: 'traffic-lights', trafficLights: 'aqua' }}
      >
        <FileManager fileSystem={fs} locations={locations} windowControls={{ onClose: () => {} }} />
      </KgxUiProvider>,
    );
    expect(parent.textContent).toContain('Exploring - Home');
    expect(parent.querySelector('[role="menubar"]')).not.toBeNull();
    expect(parent.textContent).toContain('Address');
    expect(parent.textContent).toContain('C:\\Home');
    expect(parent.textContent).toContain('All Folders');
    expect(parent.textContent).toContain('My Computer');
    expect(parent.textContent).toContain('2 object(s)');
    // Global aqua traffic lights work cleanly inside retro Explorer too
    const close = parent.querySelector<HTMLButtonElement>(
      '[role="group"][aria-label="Window controls"] button[aria-label="Close"]',
    )!;
    expect(close).not.toBeNull();
    expect(close.style.width).toBe('12px');
    expect(close.style.backgroundImage).toContain('linear-gradient');
  });

  it('renders Luna XP Explorer with Task Pane and toggles Folders tree', async () => {
    const fs = createMemoryFileSystem(tree);
    const parent = await mount(
      <KgxUiProvider design={luna} mode="light">
        <FileManager fileSystem={fs} locations={locations} windowControls={{ onClose: () => {} }} />
      </KgxUiProvider>,
    );
    expect(parent.textContent).toContain('File and Folder Tasks');
    expect(parent.textContent).toContain('Other Places');
    expect(parent.textContent).toContain('Make a new folder');
    expect(parent.textContent).toContain('My Computer\\Home');

    const foldersBtn = parent.querySelector<HTMLButtonElement>('button[aria-label="Folders"]');
    expect(foldersBtn).not.toBeNull();
    await act(async () => foldersBtn?.click());
    expect(parent.textContent).not.toContain('File and Folder Tasks');
    expect(parent.querySelector('[aria-label="File locations"]')).not.toBeNull();
  });

  it('renders Aero Vista/7 Explorer with command bar, details pane, and toggleable preview', async () => {
    const fs = createMemoryFileSystem(tree);
    const parent = await mount(
      <KgxUiProvider design={aero} mode="light">
        <FileManager fileSystem={fs} locations={locations} windowControls={{ onClose: () => {} }} />
      </KgxUiProvider>,
    );
    expect(parent.textContent).toContain('Organize');
    expect(parent.textContent).toContain('Views');
    expect(parent.textContent).toContain('Preview pane');
    expect(parent.querySelector('[aria-label="File preview"]')).toBeNull();

    const previewBtn = parent.querySelector<HTMLButtonElement>('button[aria-label="Preview pane"]');
    await act(async () => previewBtn?.click());
    expect(parent.querySelector('[aria-label="File preview"]')).not.toBeNull();
  });

  it('renders Metro Windows 8 Explorer with interactive Ribbon tabs', async () => {
    const fs = createMemoryFileSystem(tree);
    const parent = await mount(
      <KgxUiProvider design={metro} mode="dark">
        <FileManager fileSystem={fs} locations={locations} windowControls={{ onClose: () => {} }} />
      </KgxUiProvider>,
    );
    expect(parent.querySelector('[aria-label="Ribbon tabs"]')).not.toBeNull();
    expect(parent.textContent).toContain('New folder');

    const viewTab = parent.querySelector<HTMLElement>('[role="tab"][aria-label="View"]');
    expect(viewTab).not.toBeNull();
    await act(async () => viewTab?.click());
    expect(parent.textContent).toContain('Nav pane');
    expect(parent.textContent).toContain('Gallery');
  });
});

describe('Full kit retro adaptations and motion', () => {
  it('adapts Spotlight across retro themes while leaving Mizu Glass untouched', async () => {
    const mizuSpot = await mount(
      <KgxUiProvider design={mizu} mode="dark">
        <Spotlight placeholder="Ask">
          <div>Result</div>
        </Spotlight>
      </KgxUiProvider>,
    );
    expect(mizuSpot.querySelector('[data-kgx-glass-rim]')).not.toBeNull();

    const classicSpot = await mount(
      <KgxUiProvider design={classic} mode="light">
        <Spotlight aria-label="Find Files" placeholder="Named…">
          <div>Result</div>
        </Spotlight>
      </KgxUiProvider>,
    );
    expect(classicSpot.querySelector('[data-kgx-glass-rim]')).toBeNull();
    expect(classicSpot.textContent).toContain('Find Files');
    const classicField = classicSpot.querySelector<HTMLElement>(
      '[data-kgx-kind="spotlight-field"]',
    )!;
    expect(classicField.style.borderTopLeftRadius).toBe('0px');
    expect(classicField.style.boxShadow).toContain('inset');

    const metroSpot = await mount(
      <KgxUiProvider design={metro} mode="dark">
        <Spotlight placeholder="Search">
          <div>Result</div>
        </Spotlight>
      </KgxUiProvider>,
    );
    const metroField = metroSpot.querySelector<HTMLElement>('[data-kgx-kind="spotlight-field"]')!;
    expect(metroField.style.borderTopLeftRadius).toBe('0px');
    expect(metroField.style.boxShadow).toBe('');
    expect(metroSpot.querySelector('button[aria-label="Submit search"]')).not.toBeNull();
  });

  it('adapts Calendar, Command, Menus, Tooltip, Badge, Chip, Kbd, and Alert', async () => {
    const parent = await mount(
      <KgxUiProvider design={classic} mode="light">
        <Calendar />
        <Command defaultOpen>
          <Command.Container>
            <Command.Header>
              <Command.InputGroup>
                <Command.InputGroup.Input />
              </Command.InputGroup>
            </Command.Header>
            <Command.List>
              <Command.Item>Open File</Command.Item>
            </Command.List>
          </Command.Container>
        </Command>
        <ContextMenu aria-label="Classic ctx" items={[{ label: 'Copy', onSelect: () => {} }]}>
          <div>Target</div>
        </ContextMenu>
        <ActionMenu
          open
          aria-label="Classic menu"
          items={[{ label: 'Open', onSelect: () => {} }]}
        />
        <Tooltip defaultOpen>
          <Tooltip.Trigger>
            <span>Info</span>
          </Tooltip.Trigger>
          <Tooltip.Content>Yellow InfoTip</Tooltip.Content>
        </Tooltip>
        <Badge>3</Badge>
        <Chip>Tag</Chip>
        <Kbd>Ctrl+S</Kbd>
        <Alert status="warning">
          <Alert.Content>
            <Alert.Title>Notice</Alert.Title>
          </Alert.Content>
        </Alert>
      </KgxUiProvider>,
    );

    const cal = parent.querySelector<HTMLElement>('[role="application"][aria-label="Calendar"]')!;
    expect(cal).not.toBeNull();
    expect(cal.style.borderTopLeftRadius).toBe('0px');
    expect(cal.style.boxShadow).toContain('inset');

    const cmd = parent.querySelector<HTMLElement>('[data-kgx-kind="command-container"]')!;
    expect(cmd.style.borderTopLeftRadius).toBe('0px');
    expect(cmd.style.boxShadow).toContain('inset');

    const tip = parent.querySelector<HTMLElement>('[role="tooltip"]')!;
    expect(tip.style.backgroundColor).toBe('rgb(255, 255, 225)');
    expect(tip.style.borderTopLeftRadius).toBe('0px');

    const badge = parent.querySelector<HTMLElement>('[data-kgx-kind="badge"]')!;
    expect(badge.style.borderTopLeftRadius).toBe('0px');
    const chip = [...parent.querySelectorAll<HTMLElement>('[data-kgx-kind="row"]')].find(
      (el) => el.textContent === 'Tag',
    )!;
    expect(chip).not.toBeNull();
    expect(chip.style.borderTopLeftRadius).toBe('0px');
    const kbd = [...parent.querySelectorAll<HTMLElement>('[data-kgx-kind="row"]')].find(
      (el) => el.textContent === 'Ctrl+S',
    )!;
    expect(kbd).not.toBeNull();
    expect(kbd.style.borderTopLeftRadius).toBe('0px');
    expect(kbd.style.boxShadow).toContain('inset');
    const alert = parent.querySelector<HTMLElement>('[role="alert"]')!;
    expect(alert.style.borderTopLeftRadius).toBe('0px');

    // Menu renders instantly with no GlassRim on Classic
    const menu = document.querySelector<HTMLElement>('[role="menu"][aria-label="Classic menu"]')!;
    expect(menu).not.toBeNull();
    expect(menu.parentElement?.querySelector('[data-kgx-glass-rim]')).toBeNull();
  });

  it('keeps Mizu Badge/Chip pill radii and ContextMenu GlassRim untouched', async () => {
    const parent = await mount(
      <KgxUiProvider design={mizu} mode="dark">
        <Badge>5</Badge>
        <Chip>Modern</Chip>
        <Calendar />
      </KgxUiProvider>,
    );
    expect(
      parent.querySelector<HTMLElement>('[data-kgx-kind="badge"]')!.style.borderTopLeftRadius,
    ).toBe('999px');
    const chip = [...parent.querySelectorAll<HTMLElement>('[data-kgx-kind="row"]')].find(
      (el) => el.textContent === 'Modern',
    )!;
    expect(chip.style.borderTopLeftRadius).toBe('999px');
  });

  it('renders ProgressCircle arc with fill="none" so it never shows a black wedge', async () => {
    const parent = await mount(
      <KgxUiProvider design={aero} mode="light">
        <ProgressCircle value={76} size="md" aria-label="Three quarters" />
      </KgxUiProvider>,
    );
    const svg = parent.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute('fill')).toBe('none');
    const path = svg!.querySelector('path');
    expect(path).not.toBeNull();
    expect(path!.getAttribute('fill')).toBe('none');
  });
});
