/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it, vi } from 'vitest';
import { createNativeAppHost, type NativeAppRenderer } from '../src/native/index.js';
import { UnsupportedError } from '../src/port/services.js';
import type { PlatformInfo } from '../src/platform.js';

const macos: PlatformInfo = { os: 'macos', engine: 'native' };

/** The engine's menu methods as `@kgx/native` has them, recording what it was sent. */
function engine() {
  const sent: unknown[] = [];
  let choose: ((id: string) => void) | undefined;
  const renderer: NativeAppRenderer = {
    setApplicationMenu: vi.fn((json: string) => {
      sent.push(JSON.parse(json));
    }),
    onApplicationMenu: vi.fn((callback: (id: string) => void) => {
      choose = callback;
    }),
  };
  return { renderer, sent, choose: (id: string) => choose?.(id) };
}

function host(renderer: NativeAppRenderer, platform: PlatformInfo = macos) {
  return createNativeAppHost({
    renderer,
    appId: 'dev.kgx.test',
    platform,
    exit: vi.fn(),
    launch: { argv: [], cwd: '/' },
  });
}

describe('native application menu', () => {
  it('sends the validated menu to the engine and reports the items chosen', async () => {
    const native = engine();
    const app = host(native.renderer);
    const chosen = vi.fn();
    const stop = app.applicationMenu.onSelect(chosen);
    await app.applicationMenu.set([
      { type: 'role', role: 'appMenu' },
      {
        type: 'submenu',
        label: 'File',
        items: [{ id: 'new', label: 'New', accelerator: 'CmdOrCtrl+N', enabled: true }],
      },
    ]);
    await app.applicationMenu.set([{ type: 'role', role: 'editMenu' }]);
    expect(native.sent).toEqual([
      [
        { type: 'role', role: 'appMenu' },
        {
          type: 'submenu',
          label: 'File',
          items: [
            { type: 'item', id: 'new', label: 'New', enabled: true, accelerator: 'CmdOrCtrl+N' },
          ],
        },
      ],
      [{ type: 'role', role: 'editMenu' }],
    ]);
    expect(native.renderer.onApplicationMenu).toHaveBeenCalledTimes(1);
    native.choose('new');
    stop();
    native.choose('new');
    expect(chosen.mock.calls).toEqual([['new']]);
    app.dispose();
  });

  it('refuses a malformed menu before the engine sees it', async () => {
    const native = engine();
    const app = host(native.renderer);
    await expect(
      app.applicationMenu.set([{ id: 'loose', label: 'Not in a menu' }]),
    ).rejects.toThrow('Invalid menu.');
    expect(native.renderer.setApplicationMenu).not.toHaveBeenCalled();
    app.dispose();
  });

  it('says why it is unsupported without the engine methods or off macOS', async () => {
    const old = host({});
    expect(old.applicationMenu.support).toEqual({
      supported: false,
      reason: expect.stringContaining('no application menu'),
    });
    await expect(old.applicationMenu.set([])).rejects.toBeInstanceOf(UnsupportedError);
    const linux = host(engine().renderer, { os: 'linux', engine: 'native' });
    expect(linux.applicationMenu.support.supported).toBe(false);
    old.dispose();
    linux.dispose();
  });
});
