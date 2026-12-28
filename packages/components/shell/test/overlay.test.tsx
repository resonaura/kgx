// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LayoutMenu,
  LevelDisplay,
  NotificationBanners,
  NotificationCenter,
  Switcher,
  switchTo,
  WindowFrame,
  type ShellNotification,
} from '../src/index.js';
import { screen, type Screen } from './fixtures/screen.js';

let shown: Screen | undefined;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  shown?.close();
  vi.useRealTimers();
});

const ITEMS = ['Mail', 'Files', 'Terminal'].map((name) => ({ id: name.toLowerCase(), name }));
const NOTE: ShellNotification = {
  id: 'n1',
  appId: 'mail',
  appName: 'Mail',
  title: 'Dinner',
  body: 'At seven?',
  actions: [{ id: 'yes', label: 'Accept' }],
};

describe('Switcher', () => {
  it('goes around with Tab and the arrows, chooses and gives up', () => {
    const log = { select: vi.fn(), commit: vi.fn(), cancel: vi.fn() };
    shown = screen(
      <Switcher
        items={ITEMS}
        selected="mail"
        width={1440}
        onSelect={log.select}
        onCommit={log.commit}
        onCancel={log.cancel}
      />,
    );
    const list = shown.named('Switch application', 'listbox');
    expect(document.activeElement).toBe(list);
    shown.key(list, 'Tab');
    shown.key(list, 'Tab', { shiftKey: true });
    expect(log.select.mock.calls).toEqual([['files'], ['terminal']]);
    shown.key(list, 'Enter');
    expect(log.commit).toHaveBeenCalledWith('mail');
    shown.key(list, 'Escape');
    expect(log.cancel).toHaveBeenCalledOnce();
    shown.click(shown.named('Files', 'option'));
    expect(log.commit).toHaveBeenCalledWith('files');
    expect(switchTo([], null, 1)).toBeNull();
    expect(switchTo(ITEMS, null, 1)).toBe('files');
  });
});

describe('notifications', () => {
  const log = () => ({
    onOpen: vi.fn(),
    onDismiss: vi.fn(),
    onAction: vi.fn(),
    onTimeout: vi.fn(),
  });

  it('go after their time, but not from under the pointer, and critical ones stay', () => {
    const on = log();
    shown = screen(
      <NotificationBanners
        notifications={[NOTE, { ...NOTE, id: 'n2', title: 'Low battery', critical: true }]}
        timeoutMs={3000}
        {...on}
      />,
    );
    const card = shown.named('Mail: Dinner', 'group');
    act(() => vi.advanceTimersByTime(2000));
    shown.enter(card);
    act(() => vi.advanceTimersByTime(9000));
    expect(on.onTimeout).not.toHaveBeenCalled();
    act(() => {
      card.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    });
    act(() => vi.advanceTimersByTime(1100));
    expect(on.onTimeout.mock.calls).toEqual([['n1']]);
    expect(shown.named('Mail: Low battery', 'alert')).toBeTruthy();
  });

  it('open, answer, and go when they are dragged aside', () => {
    const on = log();
    shown = screen(<NotificationBanners notifications={[NOTE]} {...on} />);
    shown.click(shown.named('Accept'));
    expect(on.onAction).toHaveBeenCalledWith('n1', 'yes');
    const card = shown.named('Mail: Dinner', 'group');
    const face = shown.named('Dinner. At seven?');
    shown.pointer(face, 'pointerdown', 100, 10, { button: 0, buttons: 1 });
    shown.pointer(face, 'pointermove', 240, 10, { buttons: 1 });
    shown.pointer(card, 'pointerup', 240, 10);
    shown.click(face);
    expect(on.onDismiss).toHaveBeenCalledWith('n1');
    expect(on.onOpen).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(100));
    shown.click(face);
    expect(on.onOpen).toHaveBeenCalledWith('n1');
  });

  it('are kept by program in the Notification Center', () => {
    const on = log();
    const clear = vi.fn();
    const { onTimeout: _, ...handlers } = on;
    shown = screen(
      <NotificationCenter
        notifications={[
          NOTE,
          { ...NOTE, id: 'c', appId: 'chat', appName: 'Chat' },
          { ...NOTE, id: 'n3', title: 'Lunch' },
        ]}
        onClear={clear}
        {...handlers}
      />,
    );
    const mail = shown.named('Mail', 'group');
    expect(mail.textContent).toMatch(/Dinner.*Lunch/);
    shown.click(shown.named('Clear Mail'));
    expect(clear).toHaveBeenCalledWith('mail');
    shown.render(<NotificationCenter notifications={[]} onClear={clear} {...handlers} />);
    expect(shown.root.textContent).toBe('No Notifications');
  });
});

describe('LevelDisplay', () => {
  it('says the level while it is there', () => {
    shown = screen(<LevelDisplay kind="volume" value={42.4} open />);
    expect(shown.named('Volume, 42%', 'status')).toBeTruthy();
    shown.render(<LevelDisplay kind="volume" value={42} muted open />);
    expect(shown.named('Volume, muted', 'status')).toBeTruthy();
    shown.render(<LevelDisplay kind="brightness" value={42} open={false} />);
    expect(shown.all('[role="status"]')[0]?.hasAttribute('aria-label')).toBe(false);
  });
});

const RECT = { x: 100, y: 100, width: 600, height: 400 };

describe('the frame of a window', () => {
  it('tells how it is moved by its title and resized by an edge', () => {
    const log = { drag: vi.fn(), resize: vi.fn(), focus: vi.fn(), close: vi.fn(), twice: vi.fn() };
    shown = screen(
      <WindowFrame
        title="Letter"
        rect={RECT}
        active
        onFocus={log.focus}
        onDrag={log.drag}
        onResize={log.resize}
        onTitleDoublePress={log.twice}
        onClose={log.close}
      >
        text
      </WindowFrame>,
    );
    const title = shown.all('[data-kgx-kind="window-frame"] [data-kgx-kind="row"]')[0];
    const east = shown.all('[data-edge="e"]')[0];
    if (!title || !east) throw new Error('no frame');
    // The test's host has all boxes at 0, 0, so the corner of the window is there in its points.
    shown.pointer(title, 'pointerdown', 200, 10, { button: 0, buttons: 1 });
    shown.pointer(title, 'pointermove', 201, 10, { buttons: 1 });
    expect(log.drag).not.toHaveBeenCalled();
    shown.pointer(title, 'pointermove', 240, 30, { buttons: 1, altKey: true });
    shown.pointer(title, 'pointerup', 260, 30);
    const from = { x: 300, y: 110 };
    expect(log.drag.mock.calls.map(([drag]) => drag)).toMatchObject([
      { phase: 'start', from, alt: true },
      { phase: 'move', from, to: { x: 340, y: 130 } },
      { phase: 'end', from, to: { x: 360, y: 130 }, alt: false },
    ]);
    shown.pointer(east, 'pointerdown', 700, 300, { button: 0, buttons: 1 });
    shown.pointer(east, 'pointermove', 730, 300, { buttons: 1 });
    expect(log.resize).toHaveBeenLastCalledWith(
      expect.objectContaining({ phase: 'move', edge: 'e', dx: 30, dy: 0 }),
    );
    shown.pointer(east, 'pointercancel', 730, 300);
    expect(log.resize).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'cancel' }));
    expect(log.focus).toHaveBeenCalled();

    for (let press = 0; press < 2; press += 1) {
      shown.pointer(title, 'pointerdown', 200, 10, { button: 0, buttons: 1 });
      shown.pointer(title, 'pointerup', 200, 10);
    }
    expect(log.twice).toHaveBeenCalledOnce();
    shown.click(shown.named(/close/i));
    expect(log.close).toHaveBeenCalledOnce();
  });

  it('blocks pointer and wheel hits on its own frame unless inert', () => {
    shown = screen(<WindowFrame title="Active" rect={RECT} active onFocus={vi.fn()} />);
    expect(shown.all('[data-kgx-kind="window-frame"]')[0]?.style.pointerEvents).toBe('auto');
    shown.close();
    shown = screen(
      <WindowFrame title="Hidden" rect={RECT} active={false} inert onFocus={vi.fn()} />,
    );
    expect(shown.all('[data-kgx-kind="window-frame"]')[0]?.style.pointerEvents).toBe('none');
  });

  it('has no title, edges or buttons in full screen', () => {
    shown = screen(
      <WindowFrame title="Letter" rect={RECT} active full onFocus={vi.fn()} onResize={vi.fn()} />,
    );
    expect(shown.all('[data-edge]')).toHaveLength(0);
    expect(shown.all('[data-kgx-kind="window-title"]')).toHaveLength(0);
    expect(shown.named('Letter')).toBeTruthy();
  });

  it('offers its layouts by picture, name and shortcut', () => {
    const choose = vi.fn();
    shown = screen(
      <LayoutMenu
        disabled={['split-left']}
        shortcuts={{ left: 'Ctrl Super ←' }}
        onChoose={choose}
      />,
    );
    shown.click(shown.named(/^Left$/, 'button'));
    expect(choose).toHaveBeenCalledWith('left');
    shown.click(shown.named('Left & Quarters', 'button'));
    expect(choose).toHaveBeenLastCalledWith('left-quarters');
    expect(shown.named('Split View, Left', 'button').hasAttribute('disabled')).toBe(true);
  });

  it('has its words in the language of the person', () => {
    shown = screen(<LayoutMenu localize={(name) => `ru ${name}`} onChoose={vi.fn()} />);
    expect(shown.named('ru Window Layouts', 'dialog')).toBeTruthy();
    expect(shown.named('ru Left & Quarters', 'button')).toBeTruthy();
    expect(shown.root.textContent).toContain('ru Fill & Arrange');
  });
});
