// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { DesktopShell } from '../../src/index.js';
import { createMemoryStore, createMockSystem } from '../../src/mocks/index.js';
import { followBattery, NO_BATTERY } from '../../src/mocks/battery.js';
import { createValue } from '../../src/core/value.js';
import { CALL_MS, DockCall, DWELL_MS, HotCorners } from '../../src/system/corners.js';
import { DESK, type CornerWish } from '../../src/system/desk.js';
import { ShellProvider } from '../../src/view/context.js';
import { screen, type Screen } from '../fixtures/screen.js';

const FRAME = {
  id: 'one',
  frame: { x: 0, y: 0, width: 1440, height: 900 },
  insets: { top: 30, bottom: 80, left: 0, right: 0 },
  scale: 2,
};

describe('hot corners', () => {
  let page: Screen;
  let shell: DesktopShell;
  const corner = (wish: CornerWish): HTMLElement => {
    const system = createMockSystem({ content: () => null, startMs: 0 });
    shell = new DesktopShell(system.ports, [FRAME], {
      desk: { ...DESK, corners: { ...DESK.corners, topLeft: wish } },
    });
    page = screen(
      <ShellProvider value={shell}>
        <HotCorners screen={FRAME} />
      </ShellProvider>,
    );
    const [found, ...others] = page.all('[data-kgx-kind="hot-corner"]');
    if (!found) throw new Error('there is no corner');
    expect(others).toEqual([]);
    return found;
  };
  const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms));

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    page.close();
    vi.useRealTimers();
  });

  it('do their work once the pointer has rested, and once only', () => {
    const at = corner({ action: 'overview', key: 'none' });
    page.pointer(at, 'pointermove', 0, 0);
    wait(DWELL_MS - 20);
    expect(shell.state().view).toBe('desk');
    wait(40);
    expect(shell.state().view).toBe('overview');
    page.pointer(at, 'pointermove', 1, 1);
    wait(1000);
    expect(shell.state().view).toBe('overview');
  });

  it('leave a pointer alone that only comes by, and one that drags', () => {
    const at = corner({ action: 'launchpad', key: 'none' });
    page.pointer(at, 'pointermove', 0, 0);
    page.pointer(at, 'mouseout', 9, 9);
    wait(1000);
    page.pointer(at, 'pointermove', 0, 0, { buttons: 1 });
    wait(1000);
    expect(shell.state().view).toBe('desk');
  });

  it('wait for their key where they have one', () => {
    const at = corner({ action: 'notifications', key: 'super' });
    page.pointer(at, 'pointermove', 0, 0);
    wait(1000);
    expect(shell.state().bar).toBeNull();
    page.pointer(at, 'pointermove', 0, 1, { metaKey: true });
    wait(1000);
    expect(shell.state().bar).toEqual({ screen: 'one', id: 'clock' });
  });
});

describe('programs that open with the desktop', () => {
  it('are started beside those of last time, each once, and only where they are there', () => {
    vi.useFakeTimers();
    const system = createMockSystem({
      content: () => null,
      startMs: 0,
      store: createMemoryStore(),
    });
    const shell = new DesktopShell(system.ports, [FRAME], {
      desk: { ...DESK, login: ['notes', 'not-a-program', 'notes'] },
    });
    const stop = shell.start();
    vi.advanceTimersByTime(5);
    expect(system.ports.apps.state().running).toContain('notes');
    expect(shell.state().starting).not.toContain('not-a-program');
    stop();
    vi.useRealTimers();
  });
});

class Battery extends EventTarget {
  level = 0.42;
  charging = false;
  chargingTime = Infinity;
  dischargingTime = 5400;
  tell(change: Partial<Battery>, event: string): void {
    Object.assign(this, change);
    this.dispatchEvent(new Event(event));
  }
}

describe('the battery of the computer that a page is on', () => {
  it('is shown as it is, and follows the plug', async () => {
    const [battery, shown] = [new Battery(), createValue(NO_BATTERY)];
    const stop = followBattery(shown, { getBattery: () => Promise.resolve(battery) });
    expect(shown.state().available).toBe(false);
    await vi.waitFor(() => expect(shown.state().available).toBe(true));
    expect(shown.state()).toMatchObject({
      level: 42,
      charging: false,
      plugged: false,
      minutes: 90,
    });
    battery.tell({ charging: true, chargingTime: 1200 }, 'chargingchange');
    expect(shown.state()).toMatchObject({ charging: true, plugged: true, minutes: 20 });
    battery.tell({ charging: false, dischargingTime: Infinity }, 'chargingchange');
    expect(shown.state()).toEqual({ available: true, level: 42, charging: false, plugged: false });
    stop();
    battery.tell({ level: 0.1 }, 'levelchange');
    expect(shown.state().level).toBe(42);
  });

  it('is on the plug and does not charge when it is full', async () => {
    const [battery, shown] = [new Battery(), createValue(NO_BATTERY)];
    Object.assign(battery, {
      level: 1,
      charging: true,
      chargingTime: 0,
      dischargingTime: Infinity,
    });
    followBattery(shown, { getBattery: () => Promise.resolve(battery) });
    await vi.waitFor(() => expect(shown.state().level).toBe(100));
    expect(shown.state()).toMatchObject({ charging: false, plugged: true });
  });

  it('is not made up where the browser tells nothing', () => {
    const shown = createValue({ ...NO_BATTERY, available: true, level: 72 });
    followBattery(shown, {});
    expect(shown.state()).toEqual(NO_BATTERY);
  });
});

describe('the edge of another screen', () => {
  it('brings the dock when the pointer stays there, and not when it passes', () => {
    vi.useFakeTimers();
    const system = createMockSystem({ content: () => null, startMs: 0 });
    const shell = new DesktopShell(system.ports, [FRAME], {});
    const page = screen(
      <ShellProvider value={shell}>
        <DockCall screen="two" />
      </ShellProvider>,
    );
    const [edge] = page.all('[data-kgx-kind="dock-call"]');
    if (!edge) throw new Error('there is no edge');
    page.pointer(edge, 'pointermove', 5, 5);
    page.pointer(edge, 'mouseout', 9, 9);
    act(() => void vi.advanceTimersByTime(CALL_MS * 2));
    expect(shell.state().dockScreen).toBeNull();
    page.pointer(edge, 'pointermove', 5, 5);
    act(() => void vi.advanceTimersByTime(CALL_MS + 10));
    expect(shell.state().dockScreen).toBe('two');
    page.close();
    vi.useRealTimers();
  });
});
