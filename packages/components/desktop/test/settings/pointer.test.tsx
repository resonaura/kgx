/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS, type SettingsChange } from '../../src/core/settings.js';
import { MOUSE, TRACKPAD } from '../../src/system/pointer.js';
import { MousePage, TrackpadPage } from '../../src/settings/pointer.js';
import { screen, type Screen } from '../fixtures/screen.js';

let page: Screen | undefined;
afterEach(() => {
  page?.close();
  page = undefined;
});
const open = (node: React.ReactElement): Screen => (page = screen(node));

function findSwitch(label: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('[role="switch"]')].find(
    (el) => el.getAttribute('aria-label') === label || el.textContent?.includes(label),
  );
  if (!found) {
    // Also support input[type=checkbox] toggles associated with a label in the same row.
    const row = [...document.querySelectorAll<HTMLElement>('*')].find(
      (el) => el.textContent?.trim() === label,
    );
    const toggle = row?.parentElement?.parentElement?.querySelector<HTMLElement>(
      '[role="switch"], input[type="checkbox"], button',
    );
    if (toggle) return toggle;
    throw new Error(`No switch found for "${label}"`);
  }
  return found;
}

describe('Mouse and Trackpad settings pages', () => {
  it('renders Mouse settings with natural scrolling off by default and updates wishes on toggle', () => {
    const changes: SettingsChange[] = [];
    const change = vi.fn((next: SettingsChange) => void changes.push(next));
    const { root, click } = open(<MousePage state={SETTINGS} change={change} />);

    expect(root.textContent).toContain('Point & Click');
    expect(root.textContent).toContain('Scrolling');
    expect(root.textContent).toContain('Natural scrolling');
    expect(root.textContent).toContain('500 ms');
    expect(root.textContent).toContain('100%');
    expect(root.textContent).not.toContain('Restore Defaults');

    const natural = findSwitch('Natural scrolling');
    expect(natural.getAttribute('aria-checked')).toBe('false');
    click(natural);

    expect(changes).toEqual([
      {
        wishes: {
          mouse: { ...MOUSE, naturalScroll: true },
        },
      },
    ]);
  });

  it('renders Trackpad settings with natural scrolling on by default and supports restoring defaults', () => {
    const changes: SettingsChange[] = [];
    const change = vi.fn((next: SettingsChange) => void changes.push(next));
    const { root, click } = open(
      <TrackpadPage
        state={{
          ...SETTINGS,
          wishes: {
            ...SETTINGS.wishes,
            trackpad: { ...TRACKPAD, tapToClick: false },
          },
        }}
        change={change}
      />,
    );

    expect(root.textContent).toContain('Point & Click');
    expect(root.textContent).toContain('Scroll & Zoom');
    expect(root.textContent).toContain('Disable while typing');
    expect(root.textContent).toContain('Restore Defaults');

    const natural = findSwitch('Natural scrolling');
    expect(natural.getAttribute('aria-checked')).toBe('true');
    click(natural);
    expect(changes[0]).toEqual({
      wishes: {
        trackpad: { ...TRACKPAD, tapToClick: false, naturalScroll: false },
      },
    });

    const resetBtn = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Restore Defaults'),
    );
    expect(resetBtn).toBeTruthy();
    click(resetBtn!);
    expect(changes[1]).toEqual({
      wishes: { trackpad: TRACKPAD },
    });
  });
});
