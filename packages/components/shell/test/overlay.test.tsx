// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LevelDisplay,
  moveFrame,
  NotificationBanners,
  NotificationCenter,
  resizeFrame,
  snapZone,
  Switcher,
  switchTo,
  unsnapFrame,
  WindowFrame,
  zoneFrame,
  type FrameRect,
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

const AREA: FrameRect = { x: 0, y: 30, width: 1200, height: 700 };
const RECT: FrameRect = { x: 100, y: 100, width: 600, height: 400 };

describe('the frame of a window', () => {
  it('keeps the opposite side when it is resized, and its smallest size', () => {
    const limits = { minWidth: 200, minHeight: 100 };
    expect(resizeFrame(RECT, 'se', 50, -20, limits)).toEqual({ ...RECT, width: 650, height: 380 });
    expect(resizeFrame(RECT, 'nw', 900, 900, limits)).toEqual({
      x: 500,
      y: 400,
      width: 200,
      height: 100,
    });
    expect(resizeFrame(RECT, 'n', 0, -500, limits, AREA)).toEqual({ ...RECT, y: 30, height: 470 });
  });

  it('cannot be lost off the screen', () => {
    expect(moveFrame(RECT, -5000, -5000, AREA)).toMatchObject({ x: 80 - 600, y: 30 });
    expect(moveFrame(RECT, 5000, 5000, AREA)).toMatchObject({ x: 1120, y: 700 });
  });

  it('snaps to halves, quarters and the whole area', () => {
    expect(snapZone(0, 400, AREA)).toBe('left');
    expect(snapZone(1199, 60, AREA)).toBe('top-right');
    expect(snapZone(600, 31, AREA)).toBe('full');
    expect(snapZone(600, 400, AREA)).toBeNull();
    expect(zoneFrame('bottom-right', AREA)).toEqual({ x: 600, y: 380, width: 600, height: 350 });
    expect(unsnapFrame(AREA, RECT, { x: 900, y: 40 })).toMatchObject({ x: 450, width: 600 });
  });

  it('moves by its title, resizes by an edge and tells the shell where it was let go', () => {
    const log = { rect: vi.fn(), snap: vi.fn(), focus: vi.fn(), close: vi.fn() };
    shown = screen(
      <WindowFrame
        title="Letter"
        rect={RECT}
        area={AREA}
        active
        onFocus={log.focus}
        onRectChange={log.rect}
        onSnap={log.snap}
        onClose={log.close}
      >
        text
      </WindowFrame>,
    );
    const title = shown.all('[data-kgx-kind="window-frame"] [data-kgx-kind="row"]')[0];
    const east = shown.all('[data-edge="e"]')[0];
    if (!title || !east) throw new Error('no frame');
    shown.pointer(title, 'pointerdown', 300, 110, { button: 0, buttons: 1 });
    shown.pointer(title, 'pointermove', 340, 130, { buttons: 1 });
    expect(log.rect).toHaveBeenLastCalledWith({ ...RECT, x: 140, y: 120 });
    shown.pointer(title, 'pointermove', 0, 400, { buttons: 1 });
    shown.pointer(title, 'pointerup', 0, 400);
    expect(log.snap.mock.calls).toEqual([
      ['left', false],
      ['left', true],
    ]);
    shown.pointer(east, 'pointerdown', 700, 300, { button: 0, buttons: 1 });
    shown.pointer(east, 'pointermove', 730, 300, { buttons: 1 });
    expect(log.rect).toHaveBeenLastCalledWith({ ...RECT, width: 630 });
    shown.pointer(east, 'pointerup', 730, 300);
    expect(log.focus).toHaveBeenCalled();
    shown.click(shown.named(/close/i));
    expect(log.close).toHaveBeenCalledOnce();
  });
});
