/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { menuContract } from '@kgx/contracts';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { useSkin } from '../design/skin.js';
import { useHausUi } from '../primitives/context.js';
import { Box, Pressable, VectorGraphic } from '../primitives/elements.js';
import { createGlassSurfaceMaterial } from '../tokens/controls.js';

/** Same shape as a native context-menu entry, so a host's items render here unchanged. */
export interface PopupMenuItem {
  readonly id: string;
  readonly label: string;
  readonly type?: 'normal' | 'separator' | 'submenu';
  readonly enabled?: boolean;
  readonly items?: readonly PopupMenuItem[];
}

export interface PopupMenuProps {
  readonly items: readonly PopupMenuItem[];
  /** Viewport position of the menu's top-left corner. */
  readonly x: number;
  readonly y: number;
  readonly ariaLabel?: string;
  /** Marks submenu rows; a chevron by default. */
  readonly submenuIcon?: React.ReactNode;
  readonly onAction: (id: string) => void;
  readonly onClose: () => void;
}

type Level = Pick<
  PopupMenuProps,
  'items' | 'ariaLabel' | 'onAction' | 'onClose' | 'submenuIcon'
> & {
  readonly opensLeft: boolean;
  readonly onBack?: () => void;
};

const CHEVRON_RIGHT = [{ d: 'M6.5 4.5 10 8l-3.5 3.5' }] as const;
/** Room a submenu needs on the right before it opens to the left instead. */
const SUBMENU_ROOM = 420;

/**
 * Popup menu at a point, for hosts without a native context menu (DOM only). Nested submenus;
 * arrows, Home and End move, Right opens a submenu, Left returns, Escape and Tab close. Focus
 * returns to the element that had it when the menu closes.
 */
export function PopupMenu({
  items,
  x,
  y,
  ariaLabel,
  submenuIcon,
  onAction,
  onClose,
}: PopupMenuProps): React.ReactElement {
  const ctx = useHausUi();
  const skin = useSkin(menuContract.name);
  const root = React.useRef<HTMLDivElement>(null);
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const frame = requestAnimationFrame(() => setShown(true));
    return () => {
      cancelAnimationFrame(frame);
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <>
      <Box
        dataKind="popup-menu-backdrop"
        style={{ layout: { position: 'fixed', inset: insets(0), zIndex: 9998 } }}
        onPointerDown={onClose}
        onContextMenu={(event) => {
          event.preventDefault();
          onClose();
        }}
      />
      <Box
        boxRef={root}
        stopPropagation
        dataKind="popup-menu"
        style={skin.style(
          'surface',
          {
            layout: {
              position: 'fixed',
              inset: { top: px(y), left: px(x) },
              zIndex: 9999,
              minWidth: px(190),
              padding: insets(5),
            },
            material: createGlassSurfaceMaterial(ctx.theme, {
              variant: 'menu',
              rimPreset: 'none',
              reducedTransparency: ctx.viewport.reducedTransparency,
            }),
            corners: corners(12, 'superellipse', 1.4),
            border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
            shadows: [{ offsetX: 0, offsetY: 16, blurRadius: 40, color: colorToken('shadow') }],
            opacity: shown ? 1 : 0,
            transform: { scale: shown ? 1 : 0.95 },
            transitionMs: 120,
            selectNone: true,
          },
          ['overlay', 'surface'],
        )}
      >
        <MenuLevel
          items={items}
          ariaLabel={ariaLabel}
          submenuIcon={submenuIcon}
          opensLeft={x > ctx.viewport.width - SUBMENU_ROOM}
          onAction={onAction}
          onClose={onClose}
        />
      </Box>
    </>
  );
}

function menuButtons(menu: HTMLElement): HTMLButtonElement[] {
  return [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')].filter(
    (button) => button.closest('[role="menu"]') === menu,
  );
}

function MenuLevel({
  items,
  ariaLabel,
  submenuIcon,
  opensLeft,
  onAction,
  onClose,
  onBack,
}: Level): React.ReactElement {
  const ctx = useHausUi();
  const skin = useSkin(menuContract.name);
  const [openId, setOpenId] = React.useState<string>();
  const [activeId, setActiveId] = React.useState<string>();
  const menu = React.useRef<HTMLDivElement>(null);
  const onKeyDown = (event: HostKeyEvent) => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    const current = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    if (!target || !current || target.closest('[role="menu"]') !== current) return;
    const buttons = menuButtons(current);
    const focused = document.activeElement;
    const index = buttons.findIndex((button) => button === focused);
    let next: number | undefined;
    if (event.key === 'ArrowDown') next = (index + 1) % buttons.length;
    if (event.key === 'ArrowUp') next = (index - 1 + buttons.length) % buttons.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = buttons.length - 1;
    if (next !== undefined) {
      event.preventDefault();
      buttons[next]?.focus();
    }
    if (event.key === 'ArrowRight') {
      const button = buttons[index];
      if (button?.getAttribute('aria-haspopup') === 'menu') {
        event.preventDefault();
        button.click();
      }
    }
    if (event.key === 'ArrowLeft' && onBack) {
      event.preventDefault();
      event.stopPropagation();
      onBack();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    if (event.key === 'Tab') onClose();
  };
  const nested = onBack !== undefined;
  React.useEffect(() => {
    // A submenu takes focus once, when it opens; later parent renders must not move it.
    if (nested) menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [nested]);
  return (
    <Box
      role="menu"
      ariaLabel={ariaLabel}
      boxRef={menu}
      onKeyDown={onKeyDown}
      style={{ layout: { display: 'flex', direction: 'column' } }}
    >
      {items.map((item, index) => {
        if (item.type === 'separator') {
          return (
            <Box
              key={`separator-${index}`}
              role="separator"
              style={skin.style('separator', {
                layout: { height: px(1), margin: insets(4, 6) },
                material: new SolidMaterial(colorToken('separator')),
              })}
            />
          );
        }
        const submenu = item.type === 'submenu';
        const enabled = item.enabled !== false;
        const highlighted = enabled && (activeId === item.id || openId === item.id);
        return (
          <Box
            key={item.id}
            style={{ layout: { position: 'relative' } }}
            onPointerEnter={() => setOpenId(submenu && enabled ? item.id : undefined)}
          >
            <Pressable
              type="button"
              role="menuitem"
              disabled={!enabled}
              ariaHasPopup={submenu ? 'menu' : undefined}
              ariaExpanded={submenu ? openId === item.id : undefined}
              onPointerEnter={() => setActiveId(item.id)}
              onPointerLeave={() => setActiveId((id) => (id === item.id ? undefined : id))}
              onFocus={() => setActiveId(item.id)}
              onBlur={() => setActiveId((id) => (id === item.id ? undefined : id))}
              onPress={() =>
                submenu ? setOpenId(openId === item.id ? undefined : item.id) : onAction(item.id)
              }
              style={skin.with({ state: highlighted ? 'active' : 'idle' }).style('item', {
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  justifyContent: 'between',
                  gap: px(18),
                  width: pct(100),
                  padding: insets(6, 11),
                },
                material: new SolidMaterial(
                  highlighted ? colorToken('selectionHighlight') : transparentColor,
                ),
                corners: corners(8, 'superellipse', 1.4),
                border: { width: 0, style: 'none', color: transparentColor },
                typography: {
                  size: 12,
                  weight: 500,
                  align: 'left',
                  color: colorToken('textPrimary'),
                },
                opacity: enabled ? 1 : 0.38,
                cursor: 'default',
                transitionMs: 60,
              })}
            >
              {item.label}
              {submenu &&
                (submenuIcon ?? (
                  <VectorGraphic
                    viewWidth={16}
                    viewHeight={16}
                    width={13}
                    height={13}
                    stroke="currentColor"
                    strokeWidth={1.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    paths={CHEVRON_RIGHT}
                    ariaHidden
                  />
                ))}
            </Pressable>
            {submenu && openId === item.id && (
              <Box
                dataKind="popup-submenu"
                surfaceTokens={{
                  top: -5,
                  left: opensLeft ? 'auto' : 'calc(100% + 6px)',
                  right: opensLeft ? 'calc(100% + 6px)' : 'auto',
                  maxHeight: 'min(70vh, 420px)',
                  overflowY: 'auto',
                }}
                style={skin.style(
                  'surface',
                  {
                    layout: {
                      position: 'absolute',
                      zIndex: 1,
                      minWidth: px(190),
                      padding: insets(5),
                    },
                    material: createGlassSurfaceMaterial(ctx.theme, {
                      variant: 'menu',
                      rimPreset: 'none',
                      reducedTransparency: ctx.viewport.reducedTransparency,
                    }),
                    corners: corners(12, 'superellipse', 1.4),
                    border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
                    shadows: [
                      { offsetX: 0, offsetY: 16, blurRadius: 40, color: colorToken('shadow') },
                    ],
                  },
                  ['overlay', 'surface'],
                )}
              >
                <MenuLevel
                  items={item.items ?? []}
                  submenuIcon={submenuIcon}
                  opensLeft={opensLeft}
                  onAction={onAction}
                  onClose={onClose}
                  onBack={() => {
                    setOpenId(undefined);
                    menu.current
                      ?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')
                      ?.focus();
                  }}
                />
              </Box>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
