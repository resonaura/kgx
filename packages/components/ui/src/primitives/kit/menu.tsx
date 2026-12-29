/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { readingKey, useRtl } from '../../adaptive/direction.js';
import { useMenuMetrics } from './picker/metrics.js';
import * as React from 'react';
import { menuContract } from '@kgx/contracts';
import { SkinRim, useSkin } from '../../design/skin.js';
import { autoLength, colorToken, corners, insets, px, transparentColor } from '@kgx/ir';
import { SolidMaterial } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import type { HostKeyEvent, HostMotionLayerHandle } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Shortcut } from '../display/shortcut.js';
import { Box, Divider, Pressable, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { KgxPopover } from '../feedback.js';
import { Button } from './button.js';
import { nowMs, useControllable } from './controllable.js';
import { menuPullHandlers, menuRowBase } from './popup/menu.js';
import { SubmenuPopover, useMenuSurfaceStyle } from './popup/submenu.js';
import { useSay } from '../provider/language.js';

export interface MenuActionItem {
  readonly type?: 'item';
  readonly label: React.ReactNode;
  readonly icon?: React.ReactNode;
  readonly checked?: boolean;
  /** As `⇧⌘N`. It is written the way of the keyboard at hand, see `Shortcut`. */
  readonly shortcut?: string;
  readonly submenu?: readonly MenuEntry[];
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly onSelect?: () => void;
}

export interface MenuSeparatorItem {
  readonly type: 'separator';
}

export interface MenuLabelItem {
  readonly type: 'label';
  readonly label: React.ReactNode;
}

export interface MenuCustomItem {
  readonly type: 'custom';
  readonly render: (dismiss: () => void) => React.ReactNode;
}

export type MenuEntry =
  MenuCustomItem | MenuActionItem | MenuSeparatorItem | MenuLabelItem | 'separator';

const isActionEntry = (entry: MenuEntry | undefined): entry is MenuActionItem =>
  entry !== undefined &&
  entry !== 'separator' &&
  entry.type !== 'separator' &&
  entry.type !== 'custom' &&
  entry.type !== 'label';

export function MenuCardRows({
  items,
  ariaLabel,
  onChoose,
  onClose,
  onCloseSubmenu,
}: {
  readonly items: readonly MenuEntry[];
  readonly ariaLabel: string;
  readonly onChoose: (item: MenuActionItem) => void;
  readonly onClose: () => void;
  readonly onCloseSubmenu?: () => void;
}): React.ReactElement {
  const { compact, width, row } = useMenuMetrics();
  const [openSubmenuIdx, setOpenSubmenuIdx] = React.useState<number | null>(null);
  const closeTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelCloseTimer = React.useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);
  const scheduleCloseSubmenu = React.useCallback(() => {
    cancelCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      setOpenSubmenuIdx(null);
    }, 140);
  }, [cancelCloseTimer]);
  React.useEffect(() => cancelCloseTimer, [cancelCloseTimer]);

  const checkColumn = items.some((it) => isActionEntry(it) && it.checked !== undefined);
  const hasIcons =
    checkColumn || (!compact && items.some((it) => isActionEntry(it) && it.icon != null));
  const focusMenu = React.useCallback((node: unknown) => {
    if (node && typeof node === 'object' && 'focus' in node && typeof node.focus === 'function')
      node.focus({ preventScroll: true });
  }, []);
  const skin = useSkin(menuContract.name);
  const retro = useRetroLook();
  const [activeIndex, setActiveIndex] = React.useState<number>(-1);
  const rtl = useRtl();
  const pullLayerRef = React.useRef<HostMotionLayerHandle | null>(null);
  const dragRef = React.useRef<{ id: number; x: number; y: number } | null>(null);
  const typedRef = React.useRef({ buf: '', at: -Infinity });
  const enabledIndices = React.useMemo(
    () => items.flatMap((it, i) => (isActionEntry(it) && !it.disabled ? [i] : [])),
    [items],
  );
  const choose = (item: MenuActionItem, idx: number) => {
    if (item.disabled) return;
    if (!item.submenu?.length) return onChoose(item);
    cancelCloseTimer();
    setOpenSubmenuIdx(idx);
  };
  const handleKeyDown = (event: HostKeyEvent) => {
    const key = readingKey(event.key, rtl);
    if (key === 'ArrowLeft' && onCloseSubmenu) {
      event.preventDefault();
      onCloseSubmenu();
      return;
    }
    if (key === 'ArrowRight') {
      const item = items[activeIndex];
      if (isActionEntry(item) && item.submenu?.length) {
        event.preventDefault();
        choose(item, activeIndex);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (onCloseSubmenu) onCloseSubmenu();
      else onClose();
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (enabledIndices.length === 0) return;
      if (event.key === 'Home') setActiveIndex(enabledIndices[0]!);
      else if (event.key === 'End') setActiveIndex(enabledIndices[enabledIndices.length - 1]!);
      else {
        const pos = enabledIndices.indexOf(activeIndex);
        const dir = event.key === 'ArrowDown' ? 1 : -1;
        const nextPos =
          pos < 0
            ? dir > 0
              ? 0
              : enabledIndices.length - 1
            : (pos + dir + enabledIndices.length) % enabledIndices.length;
        setActiveIndex(enabledIndices[nextPos]!);
      }
      return;
    }
    if (event.key === 'Enter' && activeIndex >= 0) {
      const target = items[activeIndex];
      if (isActionEntry(target) && !target.disabled) {
        event.preventDefault();
        choose(target, activeIndex);
      }
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = nowMs();
      if (now - typedRef.current.at > 1000) typedRef.current.buf = '';
      if (event.key === ' ' && !typedRef.current.buf) return;
      typedRef.current.buf += event.key.toLowerCase();
      typedRef.current.at = now;
      const sought = typedRef.current.buf;
      const match = enabledIndices.find((idx) => {
        const entry = items[idx];
        return (
          isActionEntry(entry) &&
          typeof entry.label === 'string' &&
          entry.label.toLowerCase().startsWith(sought)
        );
      });
      if (match !== undefined) setActiveIndex(match);
    }
  };

  return (
    <Box
      boxRef={focusMenu}
      role="menu"
      ariaLabel={ariaLabel}
      tabIndex={0}
      motionLayer={{ x: 0, y: 0, scale: 1 }}
      motionLayerRef={pullLayerRef}
      onKeyDown={handleKeyDown}
      {...menuPullHandlers(Boolean(retro), pullLayerRef, dragRef)}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          minWidth: px(width),
          padding: insets(retro ? 2 : 6),
        },
        selectNone: true,
      }}
    >
      {items.map((item, idx) => {
        if (item !== 'separator' && item.type === 'custom')
          return <React.Fragment key={idx}>{item.render(onClose)}</React.Fragment>;
        if (item === 'separator' || item.type === 'separator') {
          return (
            <Divider
              key={`sep-${idx}`}
              style={
                retro
                  ? composeStyles(
                      { layout: { width: autoLength, margin: insets(3, 2) } },
                      retro.menuSeparator,
                    )
                  : skin.style('separator', {
                      layout: { width: autoLength, margin: insets(6, 10) },
                      material: new SolidMaterial(colorToken('separator')),
                    })
              }
            />
          );
        }
        if (item.type === 'label') {
          return (
            <Box key={`lbl-${idx}`} style={{ layout: { padding: insets(6, 12, 4, 12) } }}>
              <Text size={11} weight={600} tone="muted">
                {item.label}
              </Text>
            </Box>
          );
        }
        const highlighted = activeIndex === idx || openSubmenuIdx === idx;
        const hasSubmenu = Boolean(item.submenu?.length);
        const accentBg = item.destructive ? colorToken('critical') : colorToken('accent');
        const accentInk = item.destructive
          ? colorToken('criticalForeground')
          : colorToken('accentForeground');
        const retroInk = retro
          ? ((highlighted ? retro.menuItemActive.typography?.color : undefined) ??
            retro.menuItem.typography?.color ??
            colorToken('textPrimary'))
          : undefined;
        const rowInk =
          retroInk ??
          (highlighted
            ? accentInk
            : item.destructive
              ? colorToken('critical')
              : colorToken('textPrimary'));
        const retroSize = retro?.menuItem.typography?.size ?? (compact ? 13.5 : 14);
        const rowNode = (
          <Pressable
            key={`item-${idx}`}
            role={item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
            ariaChecked={item.checked}
            ariaHasPopup={hasSubmenu ? 'menu' : undefined}
            ariaExpanded={hasSubmenu ? openSubmenuIdx === idx : undefined}
            disabled={item.disabled}
            onPointerEnter={() => {
              if (item.disabled) return;
              cancelCloseTimer();
              setActiveIndex(idx);
              if (hasSubmenu) setOpenSubmenuIdx(idx);
              else if (openSubmenuIdx !== null) scheduleCloseSubmenu();
            }}
            onPointerLeave={() => {
              if (activeIndex === idx) setActiveIndex(-1);
              if (hasSubmenu && openSubmenuIdx === idx) scheduleCloseSubmenu();
            }}
            onActivate={() => {
              choose(item, idx);
            }}
            style={
              retro
                ? composeStyles(
                    {
                      ...menuRowBase(true, row, checkColumn, item.disabled),
                      material: new SolidMaterial(transparentColor),
                    },
                    composeStyles(retro.menuItem, highlighted ? retro.menuItemActive : undefined),
                  )
                : skin
                    .with({
                      tone: item.destructive ? 'critical' : 'neutral',
                      state: highlighted ? 'active' : 'idle',
                    })
                    .style('item', {
                      ...menuRowBase(compact, row, checkColumn, item.disabled),
                      material: new SolidMaterial(highlighted ? accentBg : transparentColor),
                      corners: corners(compact ? 7 : 10, 'superellipse', 1.4),
                      border: { width: 0, style: 'none', color: transparentColor },
                      typography: {
                        size: compact ? 13.5 : 14,
                        weight: 500,
                        color: rowInk,
                      },
                      opacity: item.disabled ? 0.38 : 1,
                      transitionMs: 90,
                    })
            }
          >
            {(hasIcons || item.icon != null) && (
              <Box
                ariaHidden
                style={{
                  layout: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: px(compact ? 14 : 20),
                    height: px(20),
                    flexShrink: 0,
                  },
                }}
              >
                {item.checked ? (
                  <KgxIcon
                    name="check"
                    size={13}
                    strokeWidth={3}
                    color={retroInk ?? (highlighted ? accentInk : undefined)}
                  />
                ) : (
                  item.icon
                )}
              </Box>
            )}
            {typeof item.label === 'string' || typeof item.label === 'number' ? (
              <Text
                size={retro ? retroSize : compact ? 13.5 : 14}
                weight={retro ? (retro.menuItem.typography?.weight ?? 400) : 500}
                tone={item.destructive ? 'critical' : 'primary'}
                style={{
                  pointerEvents: 'none',
                  layout: { flexShrink: 0 },
                  typography: {
                    whiteSpace: 'nowrap',
                    color:
                      item.destructive && highlighted && retro?.kind === 'classic'
                        ? colorToken('accentForeground')
                        : rowInk,
                  },
                }}
              >
                {item.label}
              </Text>
            ) : (
              item.label
            )}
            {(item.submenu || item.shortcut) && (
              <>
                <Box style={{ layout: { flexGrow: 1 } }} />
                {item.submenu ? (
                  <KgxIcon
                    name="chevron-right"
                    size={13}
                    color={retroInk ?? (highlighted ? accentInk : undefined)}
                  />
                ) : (
                  item.shortcut !== undefined && (
                    <Shortcut
                      keys={item.shortcut}
                      size={retro ? Math.max(11, retroSize - 1) : 13}
                      color={highlighted ? (retroInk ?? accentInk) : undefined}
                    />
                  )
                )}
              </>
            )}
          </Pressable>
        );
        if (!hasSubmenu || !item.submenu) return rowNode;
        return (
          <SubmenuPopover
            key={`sub-${idx}`}
            open={openSubmenuIdx === idx}
            trigger={rowNode}
            onKeepOpen={cancelCloseTimer}
            onScheduleClose={scheduleCloseSubmenu}
            onCloseSubmenu={() => setOpenSubmenuIdx((curr) => (curr === idx ? null : curr))}
          >
            <MenuCardRows
              items={item.submenu}
              ariaLabel={typeof item.label === 'string' ? item.label : ariaLabel}
              onChoose={onChoose}
              onClose={onClose}
              onCloseSubmenu={() => setOpenSubmenuIdx((curr) => (curr === idx ? null : curr))}
            />
          </SubmenuPopover>
        );
      })}
    </Box>
  );
}

export interface ActionMenuProps {
  readonly id?: string;
  readonly items: readonly MenuEntry[];
  readonly 'aria-label'?: string;
  readonly icon?: React.ReactNode;
  readonly trigger?: React.ReactNode;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly align?: 'start' | 'end';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onOpenChange?: (open: boolean) => void;
}

export function ActionMenu({
  id,
  items,
  'aria-label': ownAriaLabel,
  icon,
  trigger,
  open: controlled,
  defaultOpen = false,
  placement = 'bottom',
  align = 'end',
  className,
  style,
  onOpenChange,
}: ActionMenuProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Actions');
  const ctx = useKgxUi();
  const [open, setOpen] = useControllable(controlled, defaultOpen, onOpenChange);
  const { shown, surfaceStyle, skin, retro, radius } = useMenuSurfaceStyle(open, 0.78);

  const defaultIcon = <KgxIcon name="more-horizontal" size={16} strokeWidth={1.8} />;

  return (
    <KgxPopover
      viewportLayer
      id={id}
      open={shown}
      closing={!open}
      placement={placement}
      align={align}
      onOpenChange={setOpen}
      className={className}
      trigger={
        trigger ?? (
          <Button
            icon={icon ?? defaultIcon}
            aria-label={ariaLabel}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          />
        )
      }
      style={composeStyles(surfaceStyle, style)}
    >
      <Box style={{ layout: { position: 'relative' } }}>
        <MenuCardRows
          items={items}
          ariaLabel={ariaLabel}
          onClose={() => setOpen(false)}
          onChoose={(item) => {
            setOpen(false);
            item.onSelect?.();
          }}
        />
        {!retro && !ctx.viewport.reducedTransparency && (
          <SkinRim skin={skin} preset="panel" radiusPx={radius} opacity={0.68} />
        )}
      </Box>
    </KgxPopover>
  );
}

export const KgxActionMenu = ActionMenu;
