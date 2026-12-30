/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DesktopShell } from '../../src/index.js';
import { travelOf } from '../../src/gestures/travel.js';
import { MockDesktop } from '../../src/mocks/index.js';
import { screen } from '../fixtures/screen.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const frame = { x: 0, y: 0, width: 1280, height: 800 };

function open() {
  let made: DesktopShell | null = null;
  const page = screen(
    <MockDesktop
      startMs={0}
      screens={[{ id: 'main', frame, scale: 1 }]}
      onReady={(shell) => {
        made = shell;
      }}
    />,
  );
  const shell = made as DesktopShell | null;
  if (!shell) throw new Error('the desktop is not there');
  return { page, shell };
}
const items = () => document.querySelectorAll('[data-kgx-kind="apps-item"]');
const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms));

it('draws all programs before they are asked for, and keeps them', () => {
  const { page, shell } = open();
  expect(items()).toHaveLength(0);
  wait(5000);
  const ready = [...items()];
  expect(ready.length).toBeGreaterThan(10);
  const panel = document.querySelector('[data-kgx-kind="apps"]');
  expect(panel?.hasAttribute('inert')).toBe(true);

  act(() => shell.set({ view: 'launchpad' }));
  expect(panel?.hasAttribute('inert')).toBe(false);
  wait(1000);
  act(() => shell.set({ view: 'desk' }));
  wait(1000);
  expect([...items()]).toEqual(ready);
  page.close();
});

it('is out of the way of the pointer while it is closed', () => {
  const { page, shell } = open();
  const display = (): string | undefined =>
    document.querySelector<HTMLElement>('[data-kgx-kind="apps"]')?.parentElement?.style.display;
  wait(5000);
  expect(display()).toBe('none');
  act(() => shell.set({ view: 'launchpad' }));
  expect(display()).toBe('block');
  act(() => shell.set({ view: 'desk' }));
  // It is still seen on its way out.
  expect(display()).toBe('block');
  wait(1000);
  expect(display()).toBe('none');
  page.close();
});

it('shows them at once when they are asked for earlier', () => {
  const { page, shell } = open();
  act(() => shell.set({ view: 'launchpad' }));
  expect(items().length).toBeGreaterThan(10);
  page.close();
});

it('has the classic view for those who like it', () => {
  const { page, shell } = open();
  act(() => shell.wish({ desk: { ...shell.state().wishes.desk, appsView: 'launchpad' } }));
  act(() => shell.set({ view: 'launchpad' }));
  expect(document.querySelector('[data-kgx-kind="apps"]')).toBeNull();
  expect(items()).toHaveLength(0);
  page.close();
});

it('has Files at the start of the dock, whatever else is kept there', () => {
  const { page } = open();
  const dock = [...document.querySelectorAll('[data-kgx-kind="dock-tile"]')];
  const names = dock.map((item) => item.getAttribute('data-dock-id'));
  expect(names[0]).toBe('files');
  expect(names[1]).toBe('launchpad');
  page.close();
});

it('filters programs when a category tab is activated', () => {
  const { page, shell } = open();
  act(() => shell.set({ view: 'launchpad' }));
  const allCount = items().length;
  expect(allCount).toBeGreaterThan(5);
  const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
  expect(tabs.length).toBeGreaterThan(2);
  act(() => tabs[1]!.click());
  expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');
  expect(items().length).toBeGreaterThan(0);
  expect(items().length).toBeLessThan(allCount);
  page.close();
});

it('lets nothing be pressed while the fingers still lead it', () => {
  const { page, shell } = open();
  const shield = () => document.querySelector('[data-kgx-kind="apps-shield"]');
  const travel = travelOf(shell);
  wait(5000);
  act(() => {
    travel.receive({ type: 'begin' });
    travel.receive({ type: 'pinch', scale: 0.7 });
  });
  expect(shell.state().view).toBe('launchpad');
  expect(shield()).not.toBeNull();
  act(() => {
    travel.receive({ type: 'pinch', scale: 0.5 });
    travel.receive({ type: 'end' });
  });
  wait(1500);
  expect(shell.state().view).toBe('launchpad');
  expect(shield()).toBeNull();
  page.close();
});
