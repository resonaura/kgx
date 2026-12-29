// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import { DesktopShell } from '../../src/core/shell.js';
import { createMockSystem } from '../../src/mocks/index.js';
import { linkTo } from '../../src/programs/links.js';
import { ShellProvider } from '../../src/view/context.js';
import { useStatus } from '../../src/view/status.js';
import { screen } from '../fixtures/screen.js';

const FRAME = { id: 'one', frame: { x: 0, y: 0, width: 1000, height: 700 }, scale: 1 };
const PAGES = {
  wifi: 'Wi-Fi',
  bluetooth: 'Bluetooth',
  sound: 'Sound',
  battery: 'Battery',
  input: 'Keyboard',
  focus: 'Notifications',
};
const show = vi.fn();

function Open({ id, locked }: { readonly id: string; readonly locked: boolean }) {
  return useStatus(id, show, locked ? 'lockscreen' : 'menubar').find((item) => item.id === id)
    ?.panel;
}

it('leads from every panel to its page of the settings, and from a locked screen nowhere', () => {
  const system = createMockSystem({ content: () => null, startMs: 0 });
  const shell = new DesktopShell(
    system.ports,
    [{ ...FRAME, insets: { top: 0, right: 0, bottom: 0, left: 0 } }],
    {},
  );
  const open = vi.spyOn(shell, 'openWith').mockImplementation(() => undefined);
  for (const [id, name] of Object.entries(PAGES)) {
    for (const locked of [false, true]) {
      const page = screen(
        <ShellProvider value={shell}>
          <Open id={id} locked={locked} />
        </ShellProvider>,
      );
      const last = page.all('[data-kgx-kind="shell-panel-row"]').at(-1);
      const leads = last?.textContent?.endsWith('Settings…') ?? false;
      expect([id, locked, leads]).toEqual([id, locked, !locked]);
      if (last && !locked) {
        page.click(last);
        expect(open.mock.lastCall?.[1]).toEqual([linkTo('page', name)]);
      }
      page.close();
    }
  }
});
