/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ICON_APPEARANCES, renderLayeredIcon } from '@kgx/icons';
import { addSpace, frontApp, rowOf } from '@kgx/spaces';
import {
  DesktopShell,
  iconLook,
  mergeWishesConfig,
  MOUSE,
  pointerInputConfig,
  readSettings,
  readWishes,
  SETTINGS,
  settingsOf,
  splitWishesConfig,
  TRACKPAD,
  WISHES,
} from '../src/index.js';
import { matches } from '../src/settings/navigation.js';
import { createMockSystem, type MockSystem } from '../src/mocks/index.js';
import { APP_ART, LayeredIcons, PROGRAMS } from '../src/programs/index.js';
import { LIVE } from '../src/programs/live.js';

let system: MockSystem;
let shell: DesktopShell;
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  system = createMockSystem({ content: () => null, startMs: 0 });
  shell = new DesktopShell(
    system.ports,
    [
      {
        id: 'main',
        frame: { x: 0, y: 0, width: 1280, height: 800 },
        insets: { top: 30, bottom: 90, left: 0, right: 0 },
        scale: 1,
      },
    ],
    {},
  );
  stop = shell.start();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe('the settings of a shell for another process', () => {
  it('tells and changes them', () => {
    const settings = settingsOf(shell);
    const before = settings.state();
    expect(settings.state()).toBe(before);
    settings.change({
      wishes: { dark: true },
      spaces: { gap: 12, separate: !before.spaces.separate },
      desktop: { name: 'Work', tiled: true },
    });
    const after = settings.state();
    expect(after.wishes).toEqual({ ...before.wishes, dark: true });
    expect(after.spaces).toEqual({ ...before.spaces, gap: 12, separate: !before.spaces.separate });
    expect(after.desktop).toEqual({ name: 'Work', tiled: true, full: false });
  });

  it('takes nothing that makes no sense', () => {
    const settings = settingsOf(shell);
    const before = settings.state();
    const bad: unknown = JSON.parse(
      '{"wishes":{"icons":"gold","dark":1},"spaces":{"gap":-4,"edges":"no"},"desktop":{"tiled":7}}',
    );
    settings.change(bad as Parameters<typeof settings.change>[0]);
    expect(settings.state()).toEqual(before);
    expect(readSettings(bad, SETTINGS)).toEqual(SETTINGS);
    expect(readSettings('text', SETTINGS)).toEqual(SETTINGS);
  });
});

describe('the strength of the glass', () => {
  it('is kept from none to full and nothing past that is taken', () => {
    for (const strength of [0, 0.4, 1]) expect(readWishes({ strength }).strength).toBe(strength);
    for (const strength of [-0.1, 1.1, '1', null]) {
      expect(readWishes({ strength }).strength).toBe(WISHES.strength);
    }
  });
});

describe('the keys of a saved shell', () => {
  it('leaves Ctrl-Alt and the arrows to the layouts of windows', () => {
    const { keys } = readWishes({ keys: { 'space-left': ['ctrl-left', 'ctrl-alt-left'] } });
    expect(keys).toEqual({ 'space-left': ['ctrl-left'] });
  });
});

describe('the program of the desktop', () => {
  it('always runs and nothing quits it', () => {
    expect(shell.state().desktop.apps).toEqual(['files']);
    shell.command('quit');
    system.ports.apps.quit('files');
    expect(system.ports.apps.state().running).toEqual(['files']);
  });

  it('opens a window when it is asked for, and lives on without one', () => {
    const windows = () => Object.values(shell.state().desktop.windows).map(({ app }) => app);
    shell.open('files');
    vi.advanceTimersByTime(50);
    expect(windows()).toEqual(['files']);
    shell.command('close');
    vi.advanceTimersByTime(50);
    expect(windows()).toEqual([]);
    shell.open('files');
    vi.advanceTimersByTime(50);
    expect(windows()).toEqual(['files']);
  });

  it('comes to the front with a press on the desktop', () => {
    shell.open('notes');
    vi.advanceTimersByTime(50);
    expect(frontApp(shell.state().desktop)).toBe('notes');
    shell.pressDesktop();
    expect(frontApp(shell.state().desktop)).toBe('files');
    expect(shell.state().desktop.bare).toBe(true);
    shell.pressDesktop();
    expect(shell.state().desktop.bare).toBe(false);
  });

  it('is in front on a desktop without windows, and gives way on the way back', () => {
    shell.open('notes');
    vi.advanceTimersByTime(50);
    shell.act((state) => addSpace(state, rowOf(state, state.screen)));
    expect(frontApp(shell.state().desktop)).toBe('notes');
    shell.command('space-right');
    expect(frontApp(shell.state().desktop)).toBe('files');
    expect(shell.state().desktop.focused).toBeNull();
    shell.command('space-left');
    expect(frontApp(shell.state().desktop)).toBe('notes');
  });
});

describe('the icons of the programs', () => {
  it('lie on glass when they are clear or tinted, each on its own', () => {
    const icons = new LayeredIcons();
    const glass = ICON_APPEARANCES.map(({ value }) => [
      value,
      icons.get('notes', iconLook({ ...WISHES, icons: value }))?.glass,
    ]);
    expect(glass).toEqual([
      ['default', false],
      ['dark', false],
      ['clear', true],
      ['tinted', true],
    ]);
  });

  it('are light or dark by their own setting only where a look has both', () => {
    const dark = (icons: 'default' | 'clear', shade: 'auto' | 'light' | 'dark') =>
      iconLook({ ...WISHES, dark: true, icons, shade }).dark;
    expect(dark('clear', 'auto')).toBe(true);
    expect(dark('clear', 'light')).toBe(false);
    expect(dark('default', 'light')).toBe(true);
  });

  it('are there for each program in every theme', () => {
    for (const { id } of [...PROGRAMS, { id: 'launchpad' }]) {
      const icon = APP_ART[id];
      if (!icon) throw new Error(`${id} has no icon`);
      const looks = ICON_APPEARANCES.map(({ value: appearance }) =>
        renderLayeredIcon(icon, { appearance, dark: false }),
      );
      expect(new Set(looks).size).toBe(looks.length);
      // What the calendar shows is only the day, and that is live.
      expect(icon.groups.length > 0 || LIVE[id] !== undefined).toBe(true);
    }
  });
});

describe('accent, caret and tint', () => {
  it('takes what a saved text says well, and its own choice for the rest', () => {
    const caret = { variant: 'plain', animation: 'nonsense', width: 40, color: 'text' };
    expect(readWishes({ accent: 'Green', onAccent: 'black', caret })).toMatchObject({
      accent: 'Green',
      onAccent: 'black',
      caret: { ...WISHES.caret, color: 'text' },
    });
    expect(readWishes({ tintColors: false }).tintColors).toBe(false);
    expect(WISHES.contrast).toBe(0.5);
    expect(readWishes({ contrast: 0.75 }).contrast).toBe(0.75);
    expect(readWishes({ contrast: 1 }).contrast).toBe(1);
    expect(readWishes({ contrast: -0.5 }).contrast).toBe(WISHES.contrast);
    expect(readWishes({ contrast: 2 }).contrast).toBe(WISHES.contrast);
    expect(readWishes({ accent: 'toString', onAccent: 'red', caret: 1 })).toEqual(WISHES);
  });

  it('gives icons a little of the wallpaper in the dark theme alone', () => {
    const look = (change: object) => iconLook({ ...WISHES, ...change });
    expect(look({ dark: false })).not.toHaveProperty('wash');
    expect(look({ dark: true, tintWindows: false })).not.toHaveProperty('wash');
    const { wash } = look({ dark: true, wallpaper: 'dawn' });
    expect(wash).toMatch(/^#[0-9a-f]{6}$/);
    expect(look({ dark: true, wallpaper: 'sea' }).wash).not.toBe(wash);
  });
});

describe('mouse and trackpad wishes', () => {
  it('defaults mice to standard scrolling and trackpads to natural scrolling', () => {
    expect(WISHES.mouse).toEqual(MOUSE);
    expect(WISHES.trackpad).toEqual(TRACKPAD);
    expect(WISHES.mouse.naturalScroll).toBe(false);
    expect(WISHES.trackpad.naturalScroll).toBe(true);

    const cmd = pointerInputConfig(WISHES.mouse, WISHES.trackpad);
    expect(cmd.mouseNaturalScroll).toBe(false);
    expect(cmd.naturalScroll).toBe(true);
    expect(cmd.clickfinger).toBe(true);
    expect(cmd.edgeScroll).toBe(false);
    expect(cmd.mouseAccelFlat).toBe(false);
    expect(cmd.doubleClickMs).toBe(500);
  });

  it('validates bounds, persists through split config, and matches EN/RU search', () => {
    const valid = readWishes({
      mouse: {
        naturalScroll: true,
        trackingSpeed: 0.4,
        scrollingSpeed: 1.75,
        acceleration: 'flat',
        primaryButton: 'right',
        middleClickEmulation: true,
        doubleClickMs: 350,
      },
      trackpad: {
        naturalScroll: false,
        trackingSpeed: -0.2,
        scrollingSpeed: 1.2,
        acceleration: 'flat',
        tapToClick: false,
        tapAndDrag: false,
        tapDragLock: true,
        secondaryClick: 'bottom-right',
        scrollMethod: 'edge',
        disableWhileTyping: false,
        swapPrimaryButton: true,
      },
    });
    expect(valid.mouse.naturalScroll).toBe(true);
    expect(valid.mouse.acceleration).toBe('flat');
    expect(valid.mouse.primaryButton).toBe('right');
    expect(valid.trackpad.naturalScroll).toBe(false);
    expect(valid.trackpad.secondaryClick).toBe('bottom-right');
    expect(valid.trackpad.scrollMethod).toBe('edge');

    const roundTrip = mergeWishesConfig(splitWishesConfig(valid), WISHES);
    expect(roundTrip.mouse).toEqual(valid.mouse);
    expect(roundTrip.trackpad).toEqual(valid.trackpad);

    const cmd = pointerInputConfig(valid.mouse, valid.trackpad);
    expect(cmd).toMatchObject({
      naturalScroll: false,
      clickfinger: false,
      edgeScroll: true,
      accelFlat: true,
      leftHanded: true,
      mouseNaturalScroll: true,
      mouseScrollFactor: 1.75,
      mouseAccelSpeed: 0.4,
      mouseAccelFlat: true,
      mouseLeftHanded: true,
      mouseMiddleEmulation: true,
      doubleClickMs: 350,
    });

    const bad = readWishes({
      mouse: { trackingSpeed: 9, scrollingSpeed: 0, acceleration: 'warp', doubleClickMs: 10 },
      trackpad: { secondaryClick: 'three', scrollMethod: 'wheel', naturalScroll: 'yes' },
    });
    expect(bad.mouse).toEqual(MOUSE);
    expect(bad.trackpad).toEqual(TRACKPAD);

    expect(matches('Mouse', 'инверсия прокрутка', ['ru'])).toBe(true);
    expect(matches('Mouse', 'wheel speed', ['en-US'])).toBe(true);
    expect(matches('Trackpad', 'тачпад касание', ['ru'])).toBe(true);
    expect(matches('Trackpad', 'palm rejection', ['en-US'])).toBe(true);
  });
});
