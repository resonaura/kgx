/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopShell } from '../src/index.js';
import { addSpace, focusWindow } from '@kgx/spaces';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { MockDesktop, type MockSystem } from '../src/mocks/index.js';
import { screen, type Screen } from './fixtures/screen.js';

let page: Screen;
let shell: DesktopShell;
let system: MockSystem;

const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms));
const part = (kind: string, more = ''): HTMLElement => {
  const [found] = page.all(`[data-kgx-kind="${kind}"]${more}`);
  if (!found) throw new Error(`there is no ${kind}${more}`);
  return found;
};
const tile = (id: string): HTMLElement => part('dock-tile', `[data-dock-id="${id}"]`);
const windowOf = (app: string): HTMLElement => part('desktop-window', `[data-app="${app}"]`);
const start = (app: string): void => {
  page.click(tile(app));
  wait(20);
};
/** A window of a program that leaves its title to the shell. */
const startPlain = (): number => {
  act(() => shell.open('dice'));
  page.click(page.named('Open', 'button'));
  wait(400);
  return shell.state().desktop.focused ?? 0;
};
const press = (keys: string): void => act(() => void system.compositor.press(keys));

beforeEach(() => {
  vi.useFakeTimers();
  const frame = { x: 0, y: 0, width: 1280, height: 800 };
  page = screen(
    <MockDesktop
      startMs={0}
      screens={[{ id: 'main', frame, scale: 1 }]}
      onReady={(made, mock) => {
        shell = made;
        system = mock;
      }}
    />,
  );
});
afterEach(() => {
  page.close();
  vi.useRealTimers();
});

describe('a walk through the desktop', () => {
  it('writes in the colour of its own mode on a page of the other', () => {
    const color = (): string => part('desktop').style.color;
    act(() => shell.wish({ dark: true }));
    const light = color();
    act(() => shell.wish({ dark: false }));
    expect(light).not.toBe('');
    expect(color()).not.toBe('');
    expect(color()).not.toBe(light);
  });

  it('leaves the order of windows to the engine where the page is not of the DOM alone', () => {
    start('notes');
    start('calculator');
    act(() => shell.act((desktop) => focusWindow(desktop, 1)));
    const drawn = () => page.all('[data-kgx-kind="desktop-window"]').map((el) => el.dataset.app);
    expect(drawn()).toEqual(['notes', 'calculator']);
    page.close();
    page = screen(
      <MockDesktop
        startMs={0}
        screens={[{ id: 'main', frame: { x: 0, y: 0, width: 1280, height: 800 }, scale: 1 }]}
        onReady={(made) => void (shell = made)}
      />,
      'dark',
      Object.create(DOM_HOST_ADAPTER),
    );
    start('notes');
    start('calculator');
    act(() => shell.act((desktop) => focusWindow(desktop, 1)));
    expect(drawn()).toEqual(['calculator', 'notes']);
  });

  it('moves a window by its title', () => {
    const id = startPlain();
    const before = shell.state().desktop.windows[id]?.rect;
    const title = windowOf('dice').querySelector('[data-kgx-kind="window-title"]');
    if (!title) throw new Error('the window has no title');
    page.pointer(title, 'pointerdown', 500, 150);
    page.pointer(title, 'pointermove', 560, 200, { metaKey: true });
    page.pointer(title, 'pointerup', 560, 200, { metaKey: true });
    expect(shell.state().desktop.windows[id]?.rect).toEqual({
      ...before,
      x: (before?.x ?? 0) + 60,
      y: (before?.y ?? 0) + 50,
    });
  });

  it('draws nothing but the window that moves', () => {
    const id = startPlain();
    const [title] = page.all('[data-kgx-kind="window-title"]');
    if (!title) throw new Error('no title');
    page.pointer(title, 'pointerdown', 500, 150);
    page.pointer(title, 'pointermove', 510, 250);
    page.pointer(title, 'pointermove', 512, 252);
    const icons = vi.spyOn(system.ports.apps, 'icon');
    const content = vi.spyOn(system.ports.windows, 'content');
    for (let step = 1; step <= 10; step += 1) {
      page.pointer(title, 'pointermove', 512 + step, 252 + step);
    }
    expect(icons).not.toHaveBeenCalled();
    expect(content).not.toHaveBeenCalled();
    page.pointer(title, 'pointerup', 522, 262);
    expect(icons).not.toHaveBeenCalled();
    expect(content).not.toHaveBeenCalled();
    expect(shell.calm().desktop.windows[id]?.rect).toEqual(shell.state().desktop.windows[id]?.rect);
    act(() => shell.wish({ icons: 'dark' }));
    expect(icons).toHaveBeenCalled();
  });

  it('shows where a window will go, and puts it there', () => {
    const id = startPlain();
    const title = windowOf('dice').querySelector('[data-kgx-kind="window-title"]');
    if (!title) throw new Error('the window has no title');
    // The page has no layout here: the window's corner is at 0, 0, wherever the shell put it.
    const { x = 0, y = 0 } = shell.state().desktop.windows[id]?.rect ?? {};
    page.pointer(title, 'pointerdown', 100, 10);
    page.pointer(title, 'pointermove', 1279 - x, 400 - y);
    expect(title.isConnected).toBe(true);
    part('snap-preview');
    page.pointer(title, 'pointerup', 1279 - x, 400 - y);
    expect(page.all('[data-kgx-kind="snap-preview"]')).toHaveLength(0);
    expect(shell.state().desktop.windows[id]?.zone).toBe('right');
  });

  it('minimises a window into the dock and takes it out again', () => {
    start('notes');
    press('super-m');
    wait(1000);
    expect(page.all('[data-kgx-kind="desktop-window"]')).toHaveLength(0);
    page.click(tile('window:1'));
    windowOf('notes');
    expect(shell.state().desktop.focused).toBe(1);
  });

  it('goes to another desktop, and draws nothing of the one it left', () => {
    start('notes');
    press('ctrl-up');
    page.enter(part('space-strip'));
    page.click(page.named('Add Desktop'));
    page.key(part('overview'), 'Escape');
    press('ctrl-right');
    // The spring needs frames to come to rest.
    for (let frame = 0; frame < 120; frame += 1) wait(16);
    expect(shell.state().desktop.current.main).toBe(shell.state().desktop.spaces[1]?.id);
    expect(page.all('[data-kgx-kind="desktop-window"]')).toHaveLength(0);
    expect(page.all('[data-kgx-kind="wallpaper"]')).toHaveLength(1);
  });

  it('shows the windows of every desktop small, as they are', () => {
    start('notes');
    act(() => shell.act((state) => addSpace(state, 'main')));
    press('ctrl-right');
    wait(2000);
    start('calculator');
    act(() => shell.set({ view: 'overview' }));
    expect(page.all('[data-kgx-kind="mirror"]')).toHaveLength(0);
    page.enter(part('space-strip'));
    const small = page.all('[data-kgx-kind="space-thumb"]').map((thumb) => thumb.textContent);
    expect(small[0]).toContain('All Notes');
    expect(small[1]).not.toContain('All Notes');
    expect(small[1]).toBe(windowOf('calculator').textContent);
    act(() => shell.set({ view: 'desk' }));
    expect(page.all('[data-kgx-kind="mirror"], [data-kgx-kind="backstage"]')).toHaveLength(0);
  });

  it('finds a window in the overview by typing', () => {
    start('notes');
    start('clock');
    press('ctrl-up');
    const overview = part('overview');
    expect(page.all('[data-kgx-kind="overview-window"]')).toHaveLength(2);
    for (const letter of 'not') page.key(overview, letter);
    expect(page.all('[data-kgx-kind="overview-window"]')).toHaveLength(1);
    page.key(overview, 'Enter');
    expect(shell.state()).toMatchObject({ view: 'desk', desktop: { focused: 1 } });
  });

  it('opens Launchpad, the search and the Control Center', () => {
    page.click(tile('launchpad'));
    expect(shell.state().view).toBe('launchpad');
    press('super-space');
    expect(shell.state().search).toBe(true);
    press('super-space');
    act(() => shell.set({ view: 'desk' }));
    page.click(page.named('Control Center'));
    expect(shell.state().bar?.id).toBe('control');
    page.named(/^Dark Mode/);
  });

  it('asks before a program from elsewhere starts or goes, and keeps the order without it', () => {
    act(() =>
      shell.wish({
        launchpad: [['dice', 'notes', 'counter']],
        desk: { ...shell.state().wishes.desk, appsView: 'launchpad' },
      }),
    );
    act(() => shell.open('dice'));
    expect(document.body.textContent).toContain('Open “Dice”?');
    page.click(page.named('Cancel', 'button'));
    wait(9000);
    expect(shell.state().desktop.windows).toEqual({});
    act(() => shell.open('dice'));
    page.click(page.named('Open', 'button'));
    wait(400);
    windowOf('dice');
    act(() => shell.set({ view: 'launchpad' }));
    const names = () =>
      page.all('[data-kgx-kind="launchpad-cell"]').map((el) => el.getAttribute('aria-label'));
    expect(names().slice(0, 3)).toEqual(['Dice', 'Notes', 'Row Counter']);
    act(() => system.ports.apps.remove?.('dice'));
    page.click(page.named('Remove', 'button'));
    wait(400);
    expect(names().slice(0, 2)).toEqual(['Notes', 'Row Counter']);
    expect(shell.state().desktop.windows).toEqual({});
  });

  it('gives a program without a frame the buttons of its window', async () => {
    start('files');
    // The disk of the file manager answers later.
    await act(async () => void (await vi.advanceTimersByTimeAsync(50)));
    const files = windowOf('files');
    expect(files.querySelector('[data-kgx-kind="window-title"]')).toBeNull();
    const close = files.querySelector('[aria-label="Close"]');
    if (!close) throw new Error('the program has no close button');
    page.click(close);
    expect(shell.state().desktop).toMatchObject({ windows: {}, apps: ['files'] });
  });

  it('puts the material under what a program lets through, or a colour when that is wished', () => {
    start('settings');
    const back = () => page.all('[data-kgx-kind="window-backdrop"]')[0];
    const filter = (): string => back()?.style.getPropertyValue('backdrop-filter') ?? '';
    // The sidebar, and two pixels under what lies beside it.
    expect(back()?.style.width).toBe('212px');
    expect(filter()).toContain('blur');
    act(() => shell.wish({ material: 'solid' }));
    expect(filter()).not.toContain('blur');
    // The other programs keep a ground of their own.
    startPlain();
    expect(windowOf('dice').querySelector('[data-kgx-kind="window-backdrop"]')).toBeNull();
  });

  it('gives windows a little of the colour of the wallpaper', () => {
    startPlain();
    const ground = (): string =>
      windowOf('dice').querySelector('[data-kgx-kind="window-title"] > *')?.getAttribute('style') ??
      '';
    const sea = (tintWindows: boolean): string => {
      act(() => shell.wish({ wallpaper: 'sea', tintWindows }));
      return ground();
    };
    const plain = sea(false);
    expect(sea(true)).not.toBe(plain);
  });

  it('keeps what the person wrote when the window comes and goes', () => {
    start('calculator');
    for (const key of ['7', 'Multiply', '6', 'Equals']) page.click(page.named(key));
    press('super-m');
    wait(1000);
    page.click(tile('window:1'));
    page.named('42');
  });

  it('draws the Clock app icon with hour and minute hands only', () => {
    start('clock');
    expect(tile('clock').querySelectorAll('[data-kgx-kind="clock-hand"]')).toHaveLength(2);
    const appHands = windowOf('clock').querySelectorAll('[data-kgx-kind="clock-widget-hand"]');
    expect(appHands.length).toBeGreaterThanOrEqual(3);
    expect(appHands.length % 3).toBe(0);
  });
});
