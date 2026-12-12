/* SPDX-License-Identifier: Apache-2.0. */
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MenuItemConstructorOptions } from 'electron';
import type { ElectronShellApis } from '../../src/electron/main.js';
import { fixture } from './fake.js';

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

class FakeTray extends EventEmitter {
  static made: FakeTray[] = [];
  tooltip = '';
  title = '';
  menu: unknown = null;
  destroyed = false;
  image: unknown;
  constructor(image: unknown) {
    super();
    this.image = image;
    FakeTray.made.push(this);
  }
  setImage(image: unknown) {
    this.image = image;
  }
  setToolTip(value: string) {
    this.tooltip = value;
  }
  setTitle(value: string) {
    this.title = value;
  }
  setContextMenu(menu: unknown) {
    this.menu = menu;
  }
  isDestroyed() {
    return this.destroyed;
  }
  destroy() {
    this.destroyed = true;
  }
}

function shellApis() {
  const built: MenuItemConstructorOptions[][] = [];
  const installed: unknown[] = [];
  const power = Object.assign(new EventEmitter(), {
    isOnBatteryPower: () => true,
    getSystemIdleTime: () => 42,
  });
  const images: Array<{ template: boolean }> = [];
  const apis = {
    Menu: {
      buildFromTemplate: (template: MenuItemConstructorOptions[]) => {
        built.push(template);
        return template;
      },
      setApplicationMenu: (menu: unknown) => installed.push(menu),
    },
    Tray: FakeTray,
    nativeImage: {
      createFromBuffer: (bytes: Buffer) => {
        const image = {
          template: false,
          isEmpty: () => bytes[0] !== 137,
          setTemplateImage(value: boolean) {
            image.template = value;
          },
        };
        images.push(image);
        return image;
      },
    },
    powerMonitor: power,
  };
  // The fakes keep only what the adapter calls; Electron's classes carry far more.
  const typed: ElectronShellApis = apis as never;
  return { built, installed, power, images, apis: typed };
}

function click(items: readonly MenuItemConstructorOptions[], label: string): void {
  for (const item of items) {
    if (item.label === label) return void item.click?.({} as never, undefined, {} as never);
    if (Array.isArray(item.submenu)) click(item.submenu, label);
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  FakeTray.made = [];
});

describe('Electron application menu, tray and power', () => {
  it('installs an application menu with roles and accelerators, and reports choices', async () => {
    const shell = shellApis();
    const app = await fixture({ shell: shell.apis });
    const chosen = vi.fn();
    app.host.applicationMenu.onSelect(chosen);
    await app.host.applicationMenu.set([
      { type: 'role', role: 'appMenu' },
      {
        type: 'submenu',
        label: 'File',
        items: [{ id: 'new', label: 'New', accelerator: 'CmdOrCtrl+N' }, { type: 'separator' }],
      },
    ]);
    const menu = shell.built.at(-1) ?? [];
    expect(shell.installed).toEqual([menu]);
    expect(menu[0]).toEqual({ role: 'appMenu', label: undefined });
    const file = menu[1]?.submenu;
    expect(Array.isArray(file) && file[0]?.accelerator).toBe('CmdOrCtrl+N');
    click(menu, 'New');
    await tick();
    expect(chosen).toHaveBeenCalledWith('new');
    app.dispose();
  });

  it('refuses unknown roles, keys and accelerators before building a menu', async () => {
    const shell = shellApis();
    const app = await fixture({ shell: shell.apis });
    const file = (item: unknown) => [{ type: 'submenu', label: 'File', items: [item] }];
    for (const menu of [
      file({ type: 'role', role: 'toggleDevTools' }),
      file({ id: 'a', label: 'A', accelerator: 'Cmd+<script>' }),
      file({ id: 'a', label: 'A', click: 'x' }),
      [{ id: 'a', label: 'A' }],
    ])
      await expect(app.host.applicationMenu.set(menu as never)).rejects.toThrow('Invalid menu');
    expect(shell.built).toEqual([]);
    app.dispose();
  });

  it('shows one tray icon, updates it in place, reports its menu and clicks, and removes it', async () => {
    const shell = shellApis();
    const app = await fixture({ shell: shell.apis });
    const chosen = vi.fn();
    const clicked = vi.fn();
    app.host.tray.onSelect(chosen);
    app.host.tray.onClick(clicked);
    const items = [{ id: 'open', label: 'Open' }];
    await app.host.tray.set({ icon: PNG, template: true, title: 'KGX', tooltip: 'Tip', items });
    await app.host.tray.set({ icon: PNG, tooltip: 'Other' });
    expect(FakeTray.made).toHaveLength(1);
    const tray = FakeTray.made[0];
    expect(tray?.tooltip).toBe('Other');
    expect(tray?.menu).toBeNull();
    expect(shell.images.map((image) => image.template)).toEqual([true, false]);
    click(shell.built[0] ?? [], 'Open');
    tray?.emit('click');
    await tick();
    expect(chosen).toHaveBeenCalledWith('open');
    expect(clicked).toHaveBeenCalledTimes(1);
    await app.host.tray.remove();
    expect(tray?.destroyed).toBe(true);
    await expect(app.host.tray.set({ icon: new Uint8Array([1, 2]) })).rejects.toThrow(
      'not a PNG or JPEG',
    );
    app.dispose();
  });

  it('reads the power state and forwards powerMonitor events until disposed', async () => {
    const shell = shellApis();
    const app = await fixture({ shell: shell.apis });
    await expect(app.host.power.onBattery()).resolves.toBe(true);
    await expect(app.host.power.idleSeconds()).resolves.toBe(42);
    const events = vi.fn();
    app.host.power.onChange(events);
    for (const name of ['lock-screen', 'on-ac', 'suspend']) shell.power.emit(name);
    await tick();
    expect(events.mock.calls).toEqual([['lock'], ['ac'], ['suspend']]);
    expect(shell.power.listenerCount('resume')).toBe(1);
    app.dispose();
    expect(shell.power.listenerCount('resume')).toBe(0);
  });

  it('reports all three unsupported, with a reason, when the APIs are not passed', async () => {
    const app = await fixture();
    for (const service of [app.host.applicationMenu, app.host.tray, app.host.power])
      expect(service.support).toEqual({ supported: false, reason: expect.stringMatching(/\w/) });
    await expect(app.host.power.onBattery()).rejects.toThrow('power');
    app.dispose();
  });
});
