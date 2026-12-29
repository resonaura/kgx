/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Glass, Text, useKgxUi, useSay } from '@kgx/ui';
import { useDockGlass } from '../glass.js';
import { AppIcon, focusNode, type ShellIcon } from '../parts.js';
import { switcherSizes } from './sizes.js';

export interface SwitcherItem {
  readonly id: string;
  readonly name: string;
  readonly icon?: ShellIcon;
  readonly badge?: string | number;
}

export interface SwitcherProps {
  /** Latest first. */
  readonly items: readonly SwitcherItem[];
  readonly selected: string | null;
  /** The width of the screen, which the icons share. */
  readonly width: number;
  /** How frosted the glass is, from 0 to 1. */
  readonly strength?: number;
  readonly onSelect: (id: string) => void;
  /** The person let go of the key, pressed Enter or an icon. */
  readonly onCommit: (id: string) => void;
  readonly onCancel: () => void;
  readonly 'aria-label'?: string;
}

/** The item `by` steps away, around the end. The first step from nothing is to the one before. */
export function switchTo(
  items: readonly { readonly id: string }[],
  selected: string | null,
  by: 1 | -1,
): string | null {
  if (items.length === 0) return null;
  const at =
    selected === null
      ? 0
      : Math.max(
          0,
          items.findIndex(({ id }) => id === selected),
        );
  return items[(at + by + items.length) % items.length]?.id ?? null;
}

/** The programs that run, latest first, while the person holds the key. */
export function Switcher({
  items,
  selected,
  width,
  strength,
  onSelect,
  onCommit,
  onCancel,
  'aria-label': ownAriaLabel,
}: SwitcherProps): React.ReactElement | null {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Switch application');
  const still = useKgxUi().viewport.reducedMotion;
  const glass = useDockGlass(strength);
  const baseId = React.useId();
  const root = React.useRef<unknown>(null);
  React.useEffect(() => focusNode(root.current), []);
  if (items.length === 0) return null;
  const size = switcherSizes(items.length, width);

  const keys = (event: HostKeyEvent): void => {
    const back = event.key === 'ArrowLeft' || (event.key === 'Tab' && event.shiftKey === true);
    if (back || event.key === 'ArrowRight' || event.key === 'Tab') {
      const next = switchTo(items, selected, back ? -1 : 1);
      if (next !== null) onSelect(next);
    } else if (event.key === 'Enter' || event.key === ' ') {
      if (selected !== null) onCommit(selected);
    } else if (event.key === 'Escape') onCancel();
    else return;
    event.preventDefault();
  };

  return (
    <Box
      boxRef={root}
      role="listbox"
      ariaLabel={ariaLabel}
      tabIndex={0}
      onKeyDown={keys}
      motion={{
        initial: { opacity: 0, ...(still ? {} : { scale: 0.97 }) },
        animate: { opacity: 1, scale: 1 },
        durationMs: 110,
      }}
      style={{ layout: { width: px(size.width), flexShrink: 0 } }}
    >
      <Glass
        paddingPx={0}
        radiusPx={size.radius}
        style={{
          layout: {
            height: px(size.height),
            direction: 'row',
            gap: px(size.gap),
            padding: insets(size.padding),
          },
          ...(glass ? { material: glass } : {}),
          shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 30, color: rgba(0, 0, 0, 0.18) }],
        }}
      >
        {items.map((item) => {
          const on = item.id === selected;
          return (
            <Box
              key={item.id}
              id={`${baseId}-${item.id}`}
              role="option"
              ariaLabel={item.badge === undefined ? t(item.name) : `${t(item.name)}, ${item.badge}`}
              ariaSelected={on}
              onPointerEnter={() => onSelect(item.id)}
              onPress={() => onCommit(item.id)}
              style={{
                layout: {
                  position: 'relative',
                  width: px(size.tile),
                  height: px(size.tile),
                  padding: insets(size.selection.inset),
                  flexShrink: 0,
                },
                cursor: 'default',
              }}
            >
              <Box
                style={{
                  layout: {
                    width: px(size.selection.size),
                    height: px(size.selection.size),
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                  corners: corners(size.selection.radius, 'superellipse', 1.4),
                  ...(on ? { material: new SolidMaterial(colorToken('textPrimary', 0.16)) } : {}),
                }}
              >
                <AppIcon icon={item.icon} name={item.name} size={size.selection.size * 0.94} />
              </Box>
              {item.badge !== undefined && (
                <Box
                  ariaHidden
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { top: px(size.tile * 0.06), right: px(size.tile * 0.06) },
                      minWidth: px(size.tile * 0.22),
                      height: px(size.tile * 0.22),
                      padding: insets(0, size.tile * 0.05),
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    corners: corners(999, 'round'),
                    material: new SolidMaterial(rgba(255, 59, 48)),
                  }}
                >
                  <Text
                    style={{
                      typography: {
                        size: size.tile * 0.13,
                        weight: 500,
                        lineHeight: 1,
                        color: rgba(255, 255, 255),
                      },
                    }}
                  >
                    {item.badge}
                  </Text>
                </Box>
              )}
              {on && (
                <Box
                  ariaHidden
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { bottom: px(-20), left: px(size.tile / 2 - 120) },
                      width: px(240),
                      display: 'flex',
                      direction: 'row',
                      justifyContent: 'center',
                    },
                    pointerEvents: 'none',
                  }}
                >
                  <Text
                    tone="primary"
                    size={13}
                    weight={600}
                    style={{ typography: { whiteSpace: 'nowrap' } }}
                  >
                    {t(item.name)}
                  </Text>
                </Box>
              )}
            </Box>
          );
        })}
      </Glass>
    </Box>
  );
}
