// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dock, type DockItem } from '../src/index.js';
import { screen, type Screen } from './fixtures/screen.js';

const ITEMS: readonly DockItem[] = [
  { id: 'files', label: 'Files', running: true },
  { id: 'mail', label: 'Mail', badge: 120, movable: true },
  { id: 'music', label: 'Music', movable: true, bouncing: true },
  { id: 'maps', label: 'Maps', movable: true },
  { id: 'line', kind: 'separator', label: '' },
  { id: 'window', kind: 'window', label: 'Letter' },
];

let shown: Screen | undefined;
afterEach(() => shown?.close());

const names = () => shown?.all('[data-dock-id]').map((el) => el.getAttribute('data-dock-id'));
/** The middle of a tile: 10 of padding, tiles of 48 and gaps of 4. */
const middle = (index: number) => 10 + index * 52 + 24;

describe('Dock', () => {
  it('names its tiles with what a person sees on them', () => {
    shown = screen(<Dock items={ITEMS} onActivate={vi.fn()} />);
    expect(shown.named('Dock', 'toolbar')).toBeTruthy();
    expect(shown.all('[data-dock-id]').map((el) => el.getAttribute('aria-label'))).toEqual([
      'Files, running',
      'Mail, 120',
      'Music',
      'Maps',
      'Letter, minimised window',
    ]);
    expect(shown.named('Mail, 120').textContent).toContain('99+');
    expect(shown.named('Music').getAttribute('aria-busy')).toBe('true');
    expect(shown.all('[role="separator"]')).toHaveLength(1);
  });

  it('paints the lenses below the artwork and reuses the caption across tiles', () => {
    const live = vi.fn(() => <span>live</span>);
    const icon = { src: 'clock.png', glass: true, live };
    const items = ITEMS.map((item) => ({ ...item, icon }));
    shown = screen(<Dock items={items} onActivate={vi.fn()} />);
    const lens = '[data-kgx-kind="icon-glass"]';
    const caption = '[data-kgx-kind="dock-label"]';
    const row = shown.named('Dock', 'toolbar');
    const first = shown.named('Files, running');
    const mail = shown.named('Mail, 120');
    expect(shown.all(lens)).toHaveLength(5);
    expect(shown.all('[data-kgx-kind="icon-rim"]')).toHaveLength(5);
    expect(
      shown
        .all(lens + ', [data-dock-id]')
        .slice(0, 3)
        .every((el) => el.matches(lens)),
    ).toBe(true);
    expect(first.querySelector(lens)).toBeNull();
    expect(shown.named('Music').querySelector(lens)).toBeTruthy();
    expect(shown.named('Letter, minimised window').querySelector(lens)).toBeTruthy();
    shown.pointer(row, 'pointermove', middle(0), 40);
    const label = shown.all(caption)[0];
    expect(label?.textContent).toBe('Files');
    live.mockClear();
    shown.pointer(row, 'pointermove', middle(1), 40);
    expect(shown.all(caption)[0]).toBe(label);
    expect(label?.textContent).toBe('Mail');
    expect(live).not.toHaveBeenCalled();
    shown.pointer(mail, 'pointerdown', middle(1), 40);
    expect(mail.querySelector(lens)).toBeTruthy();
    shown.pointer(mail, 'pointercancel', middle(1), 40);
    expect(mail.querySelector(lens)).toBeNull();
    expect(shown.all(lens)).toHaveLength(5);
  });

  it('says how far a program is', () => {
    const items = [{ id: 'a', label: 'Files', progress: 0.42, running: true }];
    shown = screen(<Dock items={items} onActivate={vi.fn()} />);
    expect(shown.named('Files, 42 %, running')).toBeTruthy();
  });

  it('is one stop of the Tab key and walks with the arrows', () => {
    const activate = vi.fn();
    shown = screen(<Dock items={ITEMS} onActivate={activate} />);
    const stops = () =>
      shown?.all('[data-dock-id][tabindex="0"]').map((el) => el.getAttribute('aria-label'));
    expect(stops()).toEqual(['Files, running']);
    const first = shown.named('Files, running');
    first.focus();
    shown.key(first, 'ArrowLeft');
    expect(document.activeElement?.getAttribute('data-dock-id')).toBe('window');
    shown.key(shown.named('Letter, minimised window'), 'Home');
    shown.key(first, 'ArrowRight');
    expect(document.activeElement?.getAttribute('data-dock-id')).toBe('mail');
    expect(shown.all('[data-dock-id][tabindex="0"]')).toHaveLength(1);
    shown.click(shown.named('Mail, 120'));
    expect(activate).toHaveBeenCalledWith('mail');
  });

  it('puts a tile elsewhere with Alt and an arrow, but not past a fixed one', () => {
    const reorder = vi.fn();
    shown = screen(<Dock items={ITEMS} onActivate={vi.fn()} onReorder={reorder} />);
    shown.key(shown.named('Mail, 120'), 'ArrowLeft', { altKey: true });
    expect(reorder).not.toHaveBeenCalled();
    shown.key(shown.named('Mail, 120'), 'ArrowRight', { altKey: true });
    expect(reorder).toHaveBeenCalledWith(['files', 'music', 'mail', 'maps', 'line', 'window']);
  });

  it('carries a tile along with the pointer and does not press it at the end', () => {
    const reorder = vi.fn();
    const activate = vi.fn();
    shown = screen(<Dock items={ITEMS} onActivate={activate} onReorder={reorder} />);
    const mail = shown.named('Mail, 120');
    shown.pointer(mail, 'pointerdown', middle(1), 40, { button: 0 });
    shown.pointer(mail, 'pointermove', middle(1) + 3, 40);
    expect(names()).toEqual(['files', 'mail', 'music', 'maps', 'window']);
    shown.pointer(mail, 'pointermove', middle(3), 40);
    expect(names()).toEqual(['files', 'music', 'maps', 'mail', 'window']);
    shown.pointer(mail, 'pointerup', middle(3), 40);
    shown.click(mail);
    expect(reorder).toHaveBeenCalledWith(['files', 'music', 'maps', 'mail', 'line', 'window']);
    expect(activate).not.toHaveBeenCalled();
  });

  it('gives up a tile dragged out of it', () => {
    const remove = vi.fn();
    const reorder = vi.fn();
    shown = screen(
      <Dock items={ITEMS} onActivate={vi.fn()} onRemove={remove} onReorder={reorder} />,
    );
    const maps = shown.named('Maps');
    shown.pointer(maps, 'pointerdown', middle(3), 40, { button: 0 });
    shown.pointer(maps, 'pointermove', middle(3), -60);
    expect(shown.all('[data-kgx-kind="dock-label"]').map((el) => el.textContent)).toEqual([
      'Remove',
    ]);
    shown.pointer(maps, 'pointerup', middle(3), -60);
    expect(remove).toHaveBeenCalledWith('maps');
    expect(reorder).not.toHaveBeenCalled();
  });

  it('lays tiles out large only while the pointer is over it, so that none is scaled at rest', () => {
    shown = screen(<Dock items={ITEMS} magnification={1.5} onActivate={vi.fn()} />);
    const mail = shown.named('Mail, 120');
    const widths = () =>
      [mail, ...mail.querySelectorAll('*')].map((el) =>
        el instanceof HTMLElement ? el.style.width : '',
      );
    expect(widths()).toContain('48px');
    expect(widths()).not.toContain('72px');
    shown.pointer(mail, 'pointermove', middle(1), 40);
    expect(widths()).toContain('72px');
  });

  it('tells the tile under a hand with files, and marks the one that takes them', () => {
    let find: (at: { x: number; y: number } | null) => string | null = () => null;
    const away = vi.fn();
    const tileAt = (made: typeof find) => {
      find = made;
      return away;
    };
    const dock = (target: string | null) => (
      <Dock items={ITEMS} onActivate={vi.fn()} tileAt={tileAt} target={target} />
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(100, 500, 300, 72),
    );
    shown = screen(dock(null));
    // The first question makes it measure where it is.
    act(() => void find({ x: 0, y: 0 }));
    expect(find({ x: 100 + middle(1), y: 530 })).toBe('mail');
    expect(find({ x: 100 + middle(4) - 17, y: 530 })).toBeNull();
    expect(find({ x: 100 + middle(1), y: 400 })).toBeNull();
    shown.render(dock('mail'));
    expect(shown.all('[data-kgx-kind="dock-label"]').map((el) => el.textContent)).toEqual(['Mail']);
    act(() => void find(null));
    shown.close();
    shown = undefined;
    expect(away).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });

  it('names the tile under the pointer and opens its menu', () => {
    const quit = vi.fn();
    shown = screen(
      <Dock
        items={ITEMS}
        onActivate={vi.fn()}
        menu={(id) => (id === 'mail' ? [{ label: 'Quit', onSelect: quit }] : [])}
      />,
    );
    const mail = shown.named('Mail, 120');
    shown.pointer(mail, 'pointermove', middle(1), 40);
    expect(shown.all('[data-kgx-kind="dock-label"]').map((el) => el.textContent)).toEqual(['Mail']);
    shown.menu(shown.named('Maps'));
    expect(shown.all('[role="menuitem"]')).toHaveLength(0);
    shown.key(mail, 'ArrowUp');
    expect(mail.getAttribute('aria-expanded')).toBe('true');
    expect(shown.all('[data-kgx-kind="dock-label"]')).toHaveLength(0);
    shown.click(shown.named(/Quit/, 'menuitem'));
    expect(quit).toHaveBeenCalledOnce();
    expect(mail.getAttribute('aria-expanded')).toBe('false');
  });
});
