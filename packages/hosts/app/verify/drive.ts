/* SPDX-License-Identifier: Apache-2.0. */
import { Menu, Tray, nativeImage, powerMonitor, type MenuItem } from 'electron';
import type { ElectronShellApis } from '../src/electron/main.js';

// The real Electron menu, tray and power APIs, with the reader's clicks done by the check:
// a click goes through Electron's own MenuItem, the way a reader's click does.

function find(menu: Menu, label: string): MenuItem | undefined {
  for (const item of menu.items) {
    if (item.label === label) return item;
    const inner = item.submenu && find(item.submenu, label);
    if (inner) return inner;
  }
  return undefined;
}

export function drivenShell(log: (line: string) => void): ElectronShellApis {
  return {
    Tray,
    nativeImage,
    Menu: {
      buildFromTemplate(template) {
        const menu = Menu.buildFromTemplate(template);
        // The tray's menu opens only under a pointer; choose its item directly.
        if (find(menu, 'Tray item')) setTimeout(() => find(menu, 'Tray item')?.click(), 300);
        return menu;
      },
      setApplicationMenu(menu) {
        Menu.setApplicationMenu(menu);
        // Read it back from Electron: the item must be in the menu the OS now shows.
        setTimeout(() => {
          const current = Menu.getApplicationMenu();
          const item = current ? find(current, 'Conformance item') : undefined;
          if (item)
            log(`Application menu item found with accelerator ${String(item.accelerator)}.`);
          item?.click();
        }, 150);
      },
    },
    // Each idle-time query is followed by a lock event emitted on Electron's own powerMonitor.
    powerMonitor: new Proxy(powerMonitor, {
      get(target, key) {
        if (key === 'getSystemIdleTime')
          return () => {
            setTimeout(() => target.emit('lock-screen'), 100);
            return target.getSystemIdleTime();
          };
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }),
  };
}
