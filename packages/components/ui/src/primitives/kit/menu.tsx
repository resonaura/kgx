/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { useMenuMetrics } from './picker/metrics.js';
import * as React from 'react';
import { menuContract } from '@kgx/contracts';
import { SkinRim, useSkin } from '../../design/skin.js';
import { colorToken, corners, insets, pct, px, transparentColor } from '@kgx/ir';
import { SolidMaterial } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import type { HostKeyEvent, HostMotionLayerHandle, HostSurfacePointerEvent } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { createGlassSurfaceMaterial } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Divider, Pressable, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { KgxPopover } from '../feedback.js';
import { Button } from './button.js';
import { nowMs, useControllable } from './controllable.js';
import { createSpring } from './spring.js';

export interface MenuActionItem {
  readonly type?: 'item';
  readonly label: React.ReactNode;
  readonly icon?: React.ReactNode;
  readonly checked?: boolean;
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

const pullResistance = (delta: number): number =>
  Math.sign(delta) * 7 * (1 - Math.exp((-Math.abs(delta) * 0.12) / 7));

export function MenuCardRows({
  items: rootItems,
  ariaLabel,
  onChoose,
  onClose,
}: {
  readonly items: readonly MenuEntry[];
  readonly ariaLabel: string;
  readonly onChoose: (item: MenuActionItem) => void;
  readonly onClose: () => void;
}): React.ReactElement {
  const { compact, width, row } = useMenuMetrics();
  const [parents, setParents] = React.useState<readonly MenuActionItem[]>([]);
  const parent = parents.at(-1);
  const items = parent?.submenu ?? rootItems;
  const checkColumn = items.some((it) => isActionEntry(it) && it.checked !== undefined);
  const hasIcons =
    checkColumn || (!compact && items.some((it) => isActionEntry(it) && it.icon != null));
  const focusMenu = React.useCallback((node: unknown) => {
    if (node && typeof node === 'object' && 'focus' in node && typeof node.focus === 'function')
      node.focus({ preventScroll: true });
  }, []);
  const skin = useSkin(menuContract.name);
  const [activeIndex, setActiveIndex] = React.useState<number>(-1);
  const pullLayerRef = React.useRef<HostMotionLayerHandle | null>(null);
  const dragRef = React.useRef<{ id: number; x: number; y: number } | null>(null);
  const typedRef = React.useRef({ buf: '', at: -Infinity });

  const enabledIndices = React.useMemo(() => {
    const out: number[] = [];
    items.forEach((it, i) => {
      if (isActionEntry(it) && !it.disabled) out.push(i);
    });
    return out;
  }, [items]);

  const choose = (item: MenuActionItem) => {
    if (item.disabled) return;
    if (!item.submenu?.length) {
      onChoose(item);
      return;
    }
    setParents([...parents, item]);
    setActiveIndex(-1);
  };
  const back = () => {
    setParents(parents.slice(0, -1));
    setActiveIndex(-1);
  };
  const handleKeyDown = (event: HostKeyEvent) => {
    if (event.key === 'ArrowLeft' && parent) {
      event.preventDefault();
      back();
      return;
    }
    if (event.key === 'ArrowRight') {
      const item = items[activeIndex];
      if (isActionEntry(item) && item.submenu) {
        event.preventDefault();
        choose(item);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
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
        choose(target);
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
      onPointerDownEvent={(ev: HostSurfacePointerEvent) => {
        if (ev.button !== 0) return;
        dragRef.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
        pullLayerRef.current?.set({ scale: 1.02 });
      }}
      onPointerMoveEvent={(ev: HostSurfacePointerEvent) => {
        const g = dragRef.current;
        if (!g || ev.pointerId !== g.id) return;
        pullLayerRef.current?.set({
          x: Number(pullResistance(ev.clientX - g.x).toFixed(2)),
          y: Number(pullResistance(ev.clientY - g.y).toFixed(2)),
          scale: 1.02,
        });
      }}
      onPointerUpEvent={() => {
        dragRef.current = null;
        pullLayerRef.current?.set({ x: 0, y: 0, scale: 1 });
        pullLayerRef.current?.settle?.();
      }}
      onPointerCancel={() => {
        dragRef.current = null;
        pullLayerRef.current?.set({ x: 0, y: 0, scale: 1 });
        pullLayerRef.current?.settle?.();
      }}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          minWidth: px(width),
          padding: insets(6),
        },
        selectNone: true,
      }}
    >
      {parent && (
        <Pressable
          ariaLabel="Back"
          onActivate={back}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              gap: px(6),
              alignItems: 'center',
              minHeight: px(row),
              padding: insets(0, 8),
            },
            material: new SolidMaterial(transparentColor),
          }}
        >
          <KgxIcon name="chevron-left" size={13} />
          <Text weight={600} size={13}>
            {parent.label}
          </Text>
        </Pressable>
      )}
      {items.map((item, idx) => {
        if (item !== 'separator' && item.type === 'custom')
          return <React.Fragment key={idx}>{item.render(onClose)}</React.Fragment>;
        if (item === 'separator' || item.type === 'separator') {
          return (
            <Divider
              key={`sep-${idx}`}
              style={skin.style('separator', {
                layout: { margin: insets(6, 10) },
                material: new SolidMaterial(colorToken('separator')),
              })}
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
        const highlighted = activeIndex === idx;
        return (
          <Pressable
            key={`item-${idx}`}
            role={item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
            ariaChecked={item.checked}
            ariaHasPopup={item.submenu ? 'menu' : undefined}
            disabled={item.disabled}
            onPointerEnter={() => {
              if (!item.disabled) setActiveIndex(idx);
            }}
            onPointerLeave={() => {
              if (activeIndex === idx) setActiveIndex(-1);
            }}
            onActivate={() => {
              choose(item);
            }}
            style={skin
              .with({
                tone: item.destructive ? 'critical' : 'neutral',
                state: highlighted ? 'active' : 'idle',
              })
              .style('item', {
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(compact ? 6 : 10),
                  width: pct(100),
                  minHeight: px(row),
                  padding: compact ? insets(2, 10, 2, checkColumn ? 4 : 10) : insets(6, 12),
                },
                material: new SolidMaterial(
                  highlighted
                    ? colorToken(compact ? 'accent' : 'selectionHighlight')
                    : transparentColor,
                ),
                corners: corners(compact ? 7 : 14, 'superellipse', 1.4),
                border: { width: 0, style: 'none', color: transparentColor },
                typography: {
                  size: 14,
                  weight: 500,
                  color: item.destructive ? colorToken('critical') : colorToken('textPrimary'),
                },
                opacity: item.disabled ? 0.38 : 1,
                cursor: item.disabled ? 'default' : 'pointer',
                transitionMs: 90,
              })}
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
                    color={highlighted && compact ? colorToken('accentForeground') : undefined}
                  />
                ) : (
                  item.icon
                )}
              </Box>
            )}
            {typeof item.label === 'string' || typeof item.label === 'number' ? (
              <Text
                size={compact ? 13.5 : 14}
                weight={500}
                tone={item.destructive ? 'critical' : 'primary'}
                style={{
                  pointerEvents: 'none',
                  typography: {
                    color:
                      highlighted && compact
                        ? colorToken('accentForeground')
                        : colorToken(item.destructive ? 'critical' : 'textPrimary'),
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
                    color={highlighted && compact ? colorToken('accentForeground') : undefined}
                  />
                ) : (
                  <Text size={13} tone="secondary">
                    {item.shortcut}
                  </Text>
                )}
              </>
            )}
          </Pressable>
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
  readonly align?: 'start' | 'end';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onOpenChange?: (open: boolean) => void;
}

export function ActionMenu({
  id,
  items,
  'aria-label': ariaLabel = 'Actions',
  icon,
  trigger,
  open: controlled,
  defaultOpen = false,
  align = 'end',
  className,
  style,
  onOpenChange,
}: ActionMenuProps): React.ReactElement {
  const ctx = useKgxUi();
  const skin = useSkin(menuContract.name);
  const [open, setOpen] = useControllable(controlled, defaultOpen, onOpenChange);
  const [morph, setMorph] = React.useState(0);
  const { radius } = useMenuMetrics();
  const reducedRef = React.useRef(ctx.viewport.reducedMotion);
  reducedRef.current = ctx.viewport.reducedMotion;

  React.useEffect(() => {
    if (!open) {
      setMorph(0);
      return undefined;
    }
    const spring = createSpring(
      0,
      600,
      46,
      (v) => setMorph(Number(Math.max(0, Math.min(1, v)).toFixed(3))),
      () => reducedRef.current,
    );
    spring.set(1);
    return () => spring.stop();
  }, [open]);

  const defaultIcon = <KgxIcon name="more-horizontal" size={16} strokeWidth={1.8} />;

  return (
    <KgxPopover
      viewportLayer
      id={id}
      open={open}
      placement="bottom"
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
      style={composeStyles(
        skin.style(
          'surface',
          {
            layout: { padding: insets(0), overflow: 'hidden' },
            material: createGlassSurfaceMaterial(ctx.theme, {
              variant: 'menu',
              rimPreset: 'none',
              reducedTransparency: ctx.viewport.reducedTransparency,
            }),
            corners: corners(radius, 'superellipse', 1.4),
            border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
            shadows: [{ offsetX: 0, offsetY: 12, blurRadius: 40, color: colorToken('shadow') }],
            opacity: morph,
            transform: { scale: Number((0.78 + 0.22 * morph).toFixed(3)) },
          },
          ['overlay', 'surface'],
        ),
        style,
      )}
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
        {!ctx.viewport.reducedTransparency && (
          <SkinRim skin={skin} preset="panel" radiusPx={radius} opacity={0.68} />
        )}
      </Box>
    </KgxPopover>
  );
}

export const KgxActionMenu = ActionMenu;
