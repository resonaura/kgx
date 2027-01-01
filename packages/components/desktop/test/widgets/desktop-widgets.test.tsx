/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopShell } from '../../src/index.js';
import { MockDesktop, type MockParts, type MockSystem } from '../../src/mocks/index.js';
import { screen, type Screen } from '../fixtures/screen.js';

let page: Screen;
let shell: DesktopShell;
let parts: MockParts;
let system: MockSystem;

const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms));
const desktopWidgets = (): readonly HTMLElement[] => page.all('[data-kgx-kind="desktop-widget"]');

beforeEach(() => {
  vi.useFakeTimers();
  page = screen(
    <MockDesktop
      startMs={0}
      screens={[{ id: 'main', frame: { x: 0, y: 0, width: 1280, height: 800 }, scale: 1 }]}
      onReady={(made, mock, mockParts) => {
        shell = made;
        system = mock;
        parts = mockParts;
      }}
    />,
  );
  wait(20);
});

afterEach(() => {
  page.close();
  vi.useRealTimers();
});

describe('YuzuOS Desktop & Notification Center Widget System UI', () => {
  it('renders starter desktop widgets and smoothly dims to monochrome when a window focuses', () => {
    const initial = desktopWidgets();
    expect(initial.length).toBeGreaterThanOrEqual(3);
    // No app window focused -> desktop focused -> fullColor in automatic mode.
    expect(initial.every((el) => el.dataset.renderingMode === 'fullColor')).toBe(true);

    // Opening and focusing an app window transitions desktop widgets to monochrome glass.
    act(() => shell.open('calculator'));
    wait(30);
    expect(desktopWidgets().every((el) => el.dataset.renderingMode === 'monochrome')).toBe(true);

    // Clicking empty desktop brings desktop into focus -> widgets return to fullColor.
    act(() => shell.pressDesktop());
    expect(desktopWidgets().every((el) => el.dataset.renderingMode === 'fullColor')).toBe(true);

    // Settings -> Dim widgets on desktop: Always / Never & Show on Desktop toggle.
    act(() =>
      shell.wish({
        widgets: { ...shell.state().wishes.widgets, style: 'monochrome' },
      }),
    );
    expect(desktopWidgets().every((el) => el.dataset.renderingMode === 'monochrome')).toBe(true);

    act(() =>
      shell.wish({
        widgets: { ...shell.state().wishes.widgets, style: 'fullColor' },
      }),
    );
    expect(desktopWidgets().every((el) => el.dataset.renderingMode === 'fullColor')).toBe(true);

    act(() =>
      shell.wish({
        widgets: { ...shell.state().wishes.widgets, showOnDesktop: false },
      }),
    );
    expect(desktopWidgets()).toHaveLength(0);
  });

  it('opens the Edit Widgets gallery, filters, switches size pills, adds a widget, and closes', () => {
    const beforeCount = desktopWidgets().length;
    act(() => shell.set({ widgetGallery: 'desktop' }));
    const [gallery] = page.all('[data-kgx-kind="widget-gallery"]');
    expect(gallery).toBeDefined();

    // Edit-mode remove badges appear on existing desktop widgets while gallery is open.
    expect(page.all('[data-kgx-kind="widget-remove-badge"]').length).toBe(beforeCount);

    // Switch Clock preview to Medium size and click to add it to the desktop.
    const [mediumBtn] = page.all('[aria-label="Medium size for World Clock"]');
    expect(mediumBtn).toBeDefined();
    page.click(mediumBtn!);

    const [addClock] = page.all('[aria-label="Add World Clock (Medium)"]');
    expect(addClock).toBeDefined();
    page.click(addClock!);
    wait(20);

    expect(desktopWidgets().length).toBe(beforeCount + 1);

    const [badge] = page.all('[data-kgx-kind="widget-remove-badge"]');
    page.click(badge!);
    wait(220);
    expect(desktopWidgets()).toHaveLength(beforeCount);
    expect(page.all('[data-kgx-kind="widget-gallery"]')).toHaveLength(1);

    // Click Done button to dismiss the gallery.
    const doneBtn = page.all('button').find((b) => b.textContent?.trim() === 'Done');
    expect(doneBtn).toBeDefined();
    page.click(doneBtn!);
    expect(page.all('[data-kgx-kind="widget-gallery"]')).toHaveLength(0);
  });

  it('toggles a Notes checklist task directly from the widget without opening Notes', async () => {
    expect(system.compositor.state().windows.some((w) => w.appId === 'notes')).toBe(false);

    const [checkbox] = page.all('[role="checkbox"]');
    expect(checkbox).toBeDefined();
    const beforeChecked = checkbox!.getAttribute('aria-checked');

    page.click(checkbox!);
    await act(async () => {
      await Promise.resolve();
      vi.advanceTimersByTime(20);
    });

    const [checkboxAfter] = page.all('[role="checkbox"]');
    expect(checkboxAfter?.getAttribute('aria-checked')).not.toBe(beforeChecked);
    // Background intent must NOT launch or focus Notes.
    expect(system.compositor.state().windows.some((w) => w.appId === 'notes')).toBe(false);
    expect(parts.notes.store.state().notes.length).toBeGreaterThan(0);
  });

  it('isolates crashing third-party widgets with a graceful fallback without breaking the shell', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      act(() => {
        parts.widgets.register({
          manifest: {
            id: 'com.broken.crasher',
            appId: 'broken',
            appName: 'Broken',
            displayName: 'Crashing Widget',
            description: 'Always throws during render',
            supportedFamilies: ['small'],
            refreshPolicy: { intervalSeconds: 0 },
          },
          placeholder: () => ({}),
          getTimeline: ({ now }) => ({ entries: [{ date: now, data: {} }], policy: 'never' }),
          render: () => {
            throw new Error('Synthetic widget crash');
          },
        });
        parts.widgets.addWidget({
          widgetId: 'com.broken.crasher',
          family: 'small',
          surface: 'desktop',
        });
      });
      wait(20);

      // Shell stays alive, sibling widgets remain rendered, and crashing card renders fallback.
      const [fallback] = page.all('[data-kgx-kind="widget-fallback"]');
      expect(fallback).toBeDefined();
      expect(fallback!.textContent).toContain('Widget unavailable');
      expect(desktopWidgets().length).toBeGreaterThanOrEqual(4);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('renders Notification Center widget stack with Edit Widgets trigger', () => {
    act(() => shell.set({ bar: { screen: 'main', id: 'clock' } }));
    wait(20);
    const ncWidgets = page.all('[data-kgx-kind="nc-widget"]');
    expect(ncWidgets.length).toBeGreaterThanOrEqual(3);

    const editBtn = page.all('button').find((b) => b.textContent?.includes('Edit Widgets'));
    expect(editBtn).toBeDefined();
    page.click(editBtn!);
    expect(shell.state().widgetGallery).toBe('notificationCenter');
  });

  it('switches Clock dial styles per instance and renders live sweeping clock hands', () => {
    const hands = page.all('[data-kgx-kind="clock-widget-hand"]');
    expect(hands.length).toBeGreaterThanOrEqual(3); // hour, minute, sweeping second

    const clockInst = parts.widgets
      .state()
      .instances.find(
        (i) => i.widgetId === 'com.kazumigx.yuzuos.clock.world' && i.surface === 'desktop',
      );
    expect(clockInst).toBeDefined();

    // Starter Clock opens on frameless Classic round dial.
    const clockEl = page.all(`[data-instance-id="${clockInst!.instanceId}"]`)[0];
    const classicDial = clockEl?.querySelector('[data-clock-face="classic"]');
    expect(classicDial).not.toBeNull();
    expect(classicDial?.getAttribute('data-clock-shape')).toBe('circle');

    // Switch to full-squircle Lunar Horizon and verify squircle shape + recessed NASA Moon aperture.
    act(() => parts.widgets.updateConfig(clockInst!.instanceId, { face: 'lunar' }));
    wait(20);
    const lunarDial = clockEl?.querySelector('[data-clock-face="lunar"]');
    expect(lunarDial?.getAttribute('data-clock-shape')).toBe('squircle');
    expect(clockEl?.querySelector('[data-kgx-kind="clock-lunar-aperture"]')).not.toBeNull();

    // Switch to full-squircle Observatory Moon and verify hero 3D Moon + illumination telemetry.
    act(() => parts.widgets.updateConfig(clockInst!.instanceId, { face: 'observatory' }));
    wait(20);
    expect(clockEl?.querySelector('[data-kgx-kind="clock-observatory-moon"]')).not.toBeNull();
    expect(clockEl?.textContent).toMatch(/\d+%\s*·\s*\d+d/);

    // Switch to full-squircle Typograph Squircle dial.
    act(() => parts.widgets.updateConfig(clockInst!.instanceId, { face: 'typograph' }));
    wait(20);
    const typoDial = clockEl?.querySelector('[data-clock-face="typograph"]');
    expect(typoDial?.getAttribute('data-clock-shape')).toBe('squircle');
    act(() =>
      parts.widgets.updateConfig(clockInst!.instanceId, { face: 'digital', showDigital: false }),
    );
    wait(20);
    // The digits are drawn on a canvas, which says them in its name.
    expect(
      clockEl?.querySelector('[aria-label^="Digital clock"]')?.getAttribute('aria-label'),
    ).toMatch(/\d{1,2}:\d{2}/);
    expect(clockEl?.querySelector('[data-kgx-kind="clock-widget-hand"]')).toBeNull();
  });
});
it('uses glass for colour clocks and clear widgets, including gallery previews', () => {
  const clock = desktopWidgets().find((el) => el.querySelector('[data-clock-face]'));
  expect(clock).toBeDefined();
  expect(clock?.querySelector('[data-kgx-kind="glass-surface"]')).not.toBeNull();
  act(() => shell.wish({ icons: 'clear' }));
  wait(20);
  expect(desktopWidgets().every((el) => el.dataset.renderingMode === 'monochrome')).toBe(true);
  expect(desktopWidgets().every((el) => el.querySelector('[data-kgx-kind="glass-surface"]'))).toBe(
    true,
  );
  act(() => shell.set({ widgetGallery: 'desktop' }));
  wait(20);
  const [gallery] = page.all('[data-kgx-kind="widget-gallery"]');
  expect(gallery).toBeDefined();
  const cards = gallery.querySelectorAll('[data-rendering-mode]');
  expect(cards.length).toBeGreaterThan(0);
  expect(
    Array.from(cards).every((el) => el.getAttribute('data-rendering-mode') === 'monochrome'),
  ).toBe(true);
  expect(Array.from(cards).every((el) => el.querySelector('[data-kgx-kind="glass-surface"]'))).toBe(
    true,
  );
});

it('hosts widget settings above application windows and other widgets', () => {
  act(() => shell.open('calculator'));
  act(() => shell.set({ widgetGallery: 'desktop' }));
  wait(20);
  const [edit] = page.all('[data-kgx-kind="widget-edit"]');
  if (!edit) throw new Error('Expected an editable widget');
  page.click(edit);
  wait(20);
  const [panel] = page.all('[data-kgx-kind="desktop-widget-settings"]');
  expect(panel?.closest('[data-kgx-kind="system-dialog-layer"]')).toBeTruthy();
  expect(panel?.closest('[data-kgx-kind="desktop-widget"]')).toBeNull();
});
