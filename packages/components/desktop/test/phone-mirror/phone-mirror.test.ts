/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { createDesktop, openWindow, resizeRect } from '@kgx/spaces';
import {
  createMockMirrorProvider,
  createWebMirrorProvider,
  LANDSCAPE_WINDOW,
  mapViewportToDevice,
  PHONE_MIRROR,
  phoneMirrorIcon,
  phoneMirrorMenus,
  PhoneMirrorSession,
  PORTRAIT_WINDOW,
} from '../../src/programs/index.js';

describe('Phone Mirror subsystem', () => {
  it('maps window viewport pixels into clamped normalized [0, 1] device coordinates', () => {
    expect(mapViewportToDevice(0, 0, 328, 720)).toEqual({ x: 0, y: 0 });
    expect(mapViewportToDevice(164, 360, 328, 720)).toEqual({ x: 0.5, y: 0.5 });
    expect(mapViewportToDevice(500, -20, 328, 720)).toEqual({ x: 1, y: 0 });
  });

  it('preserves iPhone aspect ratio when opening on a short viewport', () => {
    const ratio = PHONE_MIRROR.width / PHONE_MIRROR.height;
    const desktop = createDesktop([
      {
        id: 'main',
        frame: { x: 0, y: 0, width: 1280, height: 640 },
        insets: { top: 28, right: 0, bottom: 72, left: 0 },
        scale: 2,
      },
    ]);
    const opened = openWindow(desktop, {
      id: 1,
      app: 'phone-mirror',
      title: 'Phone Mirror',
      width: PHONE_MIRROR.width,
      height: PHONE_MIRROR.height,
      limits: { ...PHONE_MIRROR.limits!, aspectRatio: ratio },
    });
    const rect = opened.windows[1]!.rect;
    expect(rect.height).toBeLessThanOrEqual(540);
    expect(Math.abs(rect.width / rect.height - ratio)).toBeLessThan(0.02);
  });

  it('preserves aspect ratio on resizeRect when aspectRatio limit is set', () => {
    const ratio = PHONE_MIRROR.width / PHONE_MIRROR.height;
    const resized = resizeRect(
      { x: 100, y: 100, width: PHONE_MIRROR.width, height: PHONE_MIRROR.height },
      'se',
      80,
      10,
      { minWidth: 260, minHeight: 260, maxWidth: 960, maxHeight: 960, aspectRatio: ratio },
    );
    expect(Math.abs(resized.width / resized.height - ratio)).toBeLessThan(0.02);
  });

  it('handles orientation resize, transport override, audio mute, shortcuts, and clipboard bridge', async () => {
    const onResizeWindow = vi.fn();
    const writeClipboard = vi.fn();
    const provider = createMockMirrorProvider();
    const session = new PhoneMirrorSession(provider, {
      onResizeWindow,
      readClipboard: async () => 'Hello from YuzuOS',
      writeClipboard,
    });

    expect(PHONE_MIRROR.id).toBe('phone-mirror');
    expect(PHONE_MIRROR.name).toBe('Phone Mirror');
    expect(phoneMirrorIcon.groups.length).toBeGreaterThanOrEqual(3);
    expect(phoneMirrorMenus(session).length).toBe(3);

    // Orientation flip triggers window resize callback
    await session.toggleOrientation();
    expect(session.state().orientation).toBe('landscape');
    expect(onResizeWindow).toHaveBeenLastCalledWith(
      LANDSCAPE_WINDOW.width,
      LANDSCAPE_WINDOW.height,
    );
    await session.toggleOrientation();
    expect(onResizeWindow).toHaveBeenLastCalledWith(PORTRAIT_WINDOW.width, PORTRAIT_WINDOW.height);

    // Transport manual override switches active transport & BLE HID flags
    await session.setTransport('airplay-ble');
    expect(session.state().activeTransport).toBe('airplay-ble');
    expect(session.state().bleHidAdvertising).toBe(true);

    // Audio mute toggle
    await session.toggleMute();
    expect(session.state().audioMuted).toBe(true);

    // Keyboard shortcuts (Cmd+1 Home, Cmd+2 Switcher, Cmd+3 Spotlight, Cmd+C/V Clipboard)
    expect(
      session.handleKeyDown({
        key: '1',
        code: 'Digit1',
        metaKey: true,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
      } as never),
    ).toBe(true);

    await session.copyFromPhone();
    expect(writeClipboard).toHaveBeenCalledWith('Copied from Phone Mirror testbench');

    await session.pasteToPhone();
    expect(await provider.bridgeClipboard('copy')).toBe('Hello from YuzuOS');

    // Disconnect tears down BLE HID advertising
    await session.disconnect();
    expect(session.state().phase).toBe('disconnected');
    expect(session.state().bleHidAdvertising).toBe(false);
    session.dispose();
  });

  it('keeps browser mode cleanly disconnected with zero fake devices or pseudo-OS canvas', async () => {
    const web = createWebMirrorProvider();
    expect(web.drawFrame).toBeUndefined();
    expect(web.state().browserMode).toBe(true);
    expect(web.state().phase).toBe('disconnected');
    expect(web.state().devices).toEqual([]);
    expect(web.state().daemonOnline).toBe(false);

    // Mock test double also has no pseudo-OS canvas renderer
    const mock = createMockMirrorProvider();
    expect(mock.drawFrame).toBeUndefined();

    // Hover reveal opens immediately and supports immediate collapse
    const session = new PhoneMirrorSession(web);
    expect(session.ui.state().hoveredTop).toBe(false);
    session.setHoveredTop(true);
    expect(session.ui.state().hoveredTop).toBe(true);
    session.setHoveredTop(false, true);
    expect(session.ui.state().hoveredTop).toBe(false);
    session.dispose();
  });
});
