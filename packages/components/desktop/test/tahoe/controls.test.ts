/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  CONTROL_CATALOG,
  ControlCenterStore,
  DEFAULT_CONTROL_LAYOUT,
  packControlGrid,
} from '../../src/controls/index.js';
import { runControlAction } from '../../src/controls/actions.js';
import { DesktopShell } from '../../src/core/shell.js';
import { createMockNearby } from '../../src/nearby/mock.js';
import { createMemoryStore, createMockSystem } from '../../src/mocks/system.js';

describe('Tahoe ControlCenterStore & 4-column grid packer', () => {
  it('packs the default Tahoe layout with Wi-Fi (2x1), Now Playing (2x2), Bluetooth & AirDrop (1x1) on rows 0-1', () => {
    const packed = packControlGrid(DEFAULT_CONTROL_LAYOUT);
    const byId = new Map(packed.slots.map((s) => [s.controlId, s]));
    expect(byId.get('wifi')).toMatchObject({ col: 0, row: 0, colSpan: 2, rowSpan: 1 });
    expect(byId.get('now-playing')).toMatchObject({ col: 2, row: 0, colSpan: 2, rowSpan: 2 });
    expect(byId.get('bluetooth')).toMatchObject({ col: 0, row: 1, colSpan: 1, rowSpan: 1 });
    expect(byId.get('airdrop')).toMatchObject({ col: 1, row: 1, colSpan: 1, rowSpan: 1 });
    expect(byId.get('focus')).toMatchObject({ col: 0, row: 2, colSpan: 2, rowSpan: 1 });
    expect(byId.get('display')).toMatchObject({ col: 0, row: 3, colSpan: 4, rowSpan: 1 });
    expect(byId.get('sound')).toMatchObject({ col: 0, row: 4, colSpan: 4, rowSpan: 1 });
  });

  it('excludes Home and Shazam while including all requested Screenshot and Accessibility controls', () => {
    const ids = new Set(CONTROL_CATALOG.map((c) => c.id));
    expect(ids.has('home')).toBe(false);
    expect(ids.has('recognize-music')).toBe(false);
    expect(ids.has('capture-screen')).toBe(true);
    expect(ids.has('record-selection')).toBe(true);
    expect(ids.has('screenshot-toolbar')).toBe(true);
    expect(ids.has('night-shift')).toBe(true);
    expect(ids.has('background-sounds')).toBe(true);
    expect(ids.has('reduce-motion')).toBe(true);
    expect(ids.has('invert-colors')).toBe(true);
    // What nothing stands behind is not offered.
    expect(ids.has('voice-control')).toBe(false);
    expect(ids.has('true-tone')).toBe(false);
  });

  it('supports adding, resizing, reordering, removing, pinning to Menu Bar, and JSON persistence', () => {
    const store = createMemoryStore();
    const cc = new ControlCenterStore(store);

    const added = cc.addControl('battery');
    expect(added).not.toBeNull();
    expect(added?.size).toBe('2x1');

    // Cycle resize 2x1 -> 1x1
    cc.resizeControl(added!.instanceId);
    expect(cc.state().items.find((i) => i.instanceId === added!.instanceId)?.size).toBe('1x1');

    // Pin to Menu Bar
    cc.togglePinToMenuBar('night-shift');
    expect(cc.state().pinnedToMenuBar).toEqual(['night-shift']);

    // Move added item to index 0
    cc.moveControl(added!.instanceId, 0);
    expect(cc.state().items[0]?.instanceId).toBe(added!.instanceId);

    // Reload from persisted store
    const reloaded = new ControlCenterStore(store);
    expect(reloaded.state().items[0]?.controlId).toBe('battery');
    expect(reloaded.state().items[0]?.size).toBe('1x1');
    expect(reloaded.state().pinnedToMenuBar).toEqual(['night-shift']);

    reloaded.removeControl(added!.instanceId);
    expect(reloaded.state().items.some((i) => i.instanceId === added!.instanceId)).toBe(false);
    cc.dispose();
    reloaded.dispose();
  });

  it('toggles Display effects, Accessibility flags, and Now Playing cleanly', () => {
    const cc = new ControlCenterStore();
    cc.setDisplayEffect('screenSaverActive', true);
    expect(cc.state().display.screenSaverActive).toBe(true);

    const nearby = createMockNearby();
    const { ports } = createMockSystem({ startMs: 0, content: () => null });
    const frame = { x: 0, y: 0, width: 1280, height: 800 };
    const shell = new DesktopShell({ ...ports, nearby }, [
      { id: 'main', frame, scale: 1, insets: { left: 0, right: 0, top: 0, bottom: 0 } },
    ]);
    runControlAction('airdrop', shell);
    expect(nearby.state().wishes.visible).toBe('while');
    runControlAction('airdrop', shell);
    expect(nearby.state().wishes.visible).toBe('everyone');
    runControlAction('airdrop', shell);
    expect(nearby.state().wishes.visible).toBe('off');
    shell.controls.dispose();
    shell.capture.dispose();

    cc.toggleNowPlaying();
    expect(cc.state().nowPlaying.playing).toBe(true);
    expect(cc.state().nowPlaying.title).not.toBe('Not Playing');

    expect(cc.toggleAccessibility('accessibilityKeyboard')).toBe(true);
    expect(cc.state().accessibility.accessibilityKeyboard).toBe(true);
    cc.dispose();
  });
});
