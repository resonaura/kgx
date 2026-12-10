// @vitest-environment happy-dom
/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PopupMenu, type PopupMenuItem } from '../../src/web/index.js';
import { key, mount } from './mount.js';

const ITEMS: readonly PopupMenuItem[] = [
  { id: 'open', label: 'Open' },
  { id: 'rename', label: 'Rename', enabled: false },
  { id: 'line', label: '', type: 'separator' },
  {
    id: 'move',
    label: 'Move to',
    type: 'submenu',
    items: [
      { id: 'kitchen', label: 'Kitchen' },
      { id: 'hall', label: 'Hall' },
    ],
  },
  { id: 'delete', label: 'Delete' },
];

const button = (root: ParentNode, label: string) => {
  const found = [...root.querySelectorAll('[role="menuitem"]')].find(
    (item) => item.textContent === label,
  );
  if (!found) throw new Error(`no menu item "${label}"`);
  return found;
};
const focusedLabel = () => document.activeElement?.textContent;

function open(x = 60, y = 40) {
  const onAction = vi.fn<(id: string) => void>();
  const onClose = vi.fn<() => void>();
  const view = mount(
    <PopupMenu
      items={ITEMS}
      x={x}
      y={y}
      ariaLabel="Device"
      onAction={onAction}
      onClose={onClose}
    />,
  );
  return { ...view, onAction, onClose };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('PopupMenu', () => {
  it('opens a labelled menu at the point and focuses the first enabled row', () => {
    const { container } = open();
    const surface = container.querySelector<HTMLElement>('[data-haus-kind="popup-menu"]');
    expect(surface?.style.position).toBe('fixed');
    expect(surface?.style.top).toBe('40px');
    expect(surface?.style.left).toBe('60px');
    expect(container.querySelector('[role="menu"]')?.getAttribute('aria-label')).toBe('Device');
    expect(container.querySelectorAll('[role="separator"]')).toHaveLength(1);
    expect(button(container, 'Rename').hasAttribute('disabled')).toBe(true);
    const move = button(container, 'Move to');
    expect(move.getAttribute('aria-haspopup')).toBe('menu');
    expect(move.getAttribute('aria-expanded')).toBe('false');
    expect(move.querySelector('svg')).not.toBeNull();
    expect(focusedLabel()).toBe('Open');
  });

  it('moves with arrows, Home and End, skipping disabled rows and wrapping', () => {
    const { container } = open();
    const menu = () => document.activeElement ?? container;
    key(menu(), 'ArrowDown');
    expect(focusedLabel()).toBe('Move to');
    key(menu(), 'End');
    expect(focusedLabel()).toBe('Delete');
    key(menu(), 'ArrowDown');
    expect(focusedLabel()).toBe('Open');
    key(menu(), 'ArrowUp');
    expect(focusedLabel()).toBe('Delete');
    key(menu(), 'Home');
    expect(focusedLabel()).toBe('Open');
  });

  it('opens a submenu with Right and returns to its row with Left', () => {
    const { container, onAction } = open();
    act(() => (button(container, 'Move to') as HTMLElement).focus());
    key(button(container, 'Move to'), 'ArrowRight');
    expect(button(container, 'Move to').getAttribute('aria-expanded')).toBe('true');
    expect(focusedLabel()).toBe('Kitchen');
    key(button(container, 'Kitchen'), 'ArrowDown');
    expect(focusedLabel()).toBe('Hall');
    // Hovering the parent row re-renders the parent menu; the open submenu keeps its focus.
    act(() => {
      button(container, 'Move to').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(button(container, 'Move to').getAttribute('aria-expanded')).toBe('true');
    expect(focusedLabel()).toBe('Hall');
    key(button(container, 'Hall'), 'ArrowLeft');
    expect(focusedLabel()).toBe('Move to');
    expect(container.querySelector('[data-haus-kind="popup-submenu"]')).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
  });

  it('reports the chosen id, including from a submenu', () => {
    const { container, onAction } = open();
    act(() => (button(container, 'Open') as HTMLElement).click());
    act(() => (button(container, 'Move to') as HTMLElement).click());
    act(() => (button(container, 'Kitchen') as HTMLElement).click());
    expect(onAction.mock.calls).toEqual([['open'], ['kitchen']]);
  });

  it('closes on Escape, Tab and a press outside', () => {
    const { container, onClose } = open();
    key(button(container, 'Open'), 'Escape');
    key(button(container, 'Open'), 'Tab');
    const backdrop = container.querySelector('[data-haus-kind="popup-menu-backdrop"]');
    act(() => {
      backdrop?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('gives focus back to the element that had it', () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const view = open();
    expect(document.activeElement).not.toBe(trigger);
    view.unmount();
    expect(document.activeElement).toBe(trigger);
  });

  it('opens submenus to the left near the right edge of the viewport', () => {
    const submenuOf = (x: number) => {
      const { container, unmount } = open(x);
      act(() => (button(container, 'Move to') as HTMLElement).click());
      const style = container.querySelector<HTMLElement>('[data-haus-kind="popup-submenu"]')?.style;
      const side = { left: style?.left, right: style?.right };
      unmount();
      return side;
    };
    expect(submenuOf(40)).toEqual({ left: 'calc(100% + 6px)', right: 'auto' });
    expect(submenuOf(window.innerWidth - 100)).toEqual({ left: 'auto', right: 'calc(100% + 6px)' });
  });
});
