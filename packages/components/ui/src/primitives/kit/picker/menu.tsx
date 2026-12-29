/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { popoverContract } from '@kgx/contracts';
import { SkinRim, useSkin } from '../../../design/skin.js';
import { colorToken, corners, insets, pct, px, rgba, transparentColor } from '@kgx/ir';
import { SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import type { UiStyleSpec } from '@kgx/ir';
import { resolvePersistentBarGlass, type PersistentBarGlassConfig } from '@kgx/ir';
import { DEFAULT_SCROLL_SHADOW_SIZE_PX, DEFAULT_SCROLL_SHADOW_TRANSITION_MS } from '@kgx/host';
import { createControlGlassMaterial } from '../../../tokens/controls.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, ScrollView, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { KgxPopover } from '../../feedback.js';
import { OptionIcon, type PickerIcon } from './appearance.js';
import { createSpring } from '../spring.js';

const PICKER_RADIUS_PX = 20;
const PICKER_MIN_BLUR_PX = 12;
const DEFAULT_MENU_MAX_HEIGHT_PX = 280;

/**
 * Drives symmetric enter and exit spring presence for floating picker menus so closing
 * animates smoothly back toward the anchor before unmounting.
 */
export function usePopoverSpringPresence(
  open: boolean,
  reducedMotion: boolean,
): { readonly shown: boolean; readonly progress: number } {
  const [present, setPresent] = React.useState(open);
  const shown = open || present;
  const [progress, setProgress] = React.useState(open ? 1 : 0);
  const progressRef = React.useRef(progress);
  const reducedRef = React.useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  React.useEffect(() => {
    if (open) setPresent(true);
    if (!open && progressRef.current === 0) {
      setPresent(false);
      return;
    }
    const leaving = !open;
    const spring = createSpring(
      progressRef.current,
      leaving ? 900 : 1080,
      leaving ? 60 : 66,
      (value) => {
        const clamped = Math.max(0, Math.min(1, value));
        progressRef.current = clamped;
        setProgress(Number(clamped.toFixed(3)));
        if (leaving && clamped <= 0.02) {
          progressRef.current = 0;
          setProgress(0);
          setPresent(false);
        }
      },
      () => reducedRef.current,
    );
    spring.set(leaving ? 0 : 1, false, !leaving && progressRef.current === 0 ? 6 : undefined);
    return () => spring.stop();
  }, [open, reducedMotion]);

  return { shown, progress };
}

export interface PickerPopoverProps {
  readonly multiple?: boolean;
  readonly align?: 'start' | 'center' | 'end';
  readonly role?: 'listbox' | 'dialog';
  readonly paddingPx?: number;
  readonly baseId: string;
  readonly open: boolean;
  readonly shown: boolean;
  readonly progress: number;
  readonly minWidth: number;
  readonly maxHeight?: number;
  readonly ariaLabel?: string;
  readonly anchorStyle?: UiStyleSpec;
  readonly trigger: React.ReactNode;
  /** Stays above what scrolls, such as the field that filters it. */
  readonly header?: React.ReactNode;
  readonly scrollRef?: React.Ref<unknown>;
  readonly onOpenChange: (open: boolean) => void;
  readonly children: React.ReactNode;
}

/**
 * Shared floating picker surface with adaptive top/bottom placement, `<Button variant="glass">`
 * Liquid Glass optics, smooth enter/exit spring motion, and gradient-masked `ScrollView`.
 */
export function PickerPopover({
  baseId,
  multiple,
  align = 'start',
  role = 'listbox',
  paddingPx = 6,
  open,
  shown,
  progress,
  minWidth,
  maxHeight = DEFAULT_MENU_MAX_HEIGHT_PX,
  ariaLabel,
  anchorStyle,
  trigger,
  header,
  scrollRef,
  onOpenChange,
  children,
}: PickerPopoverProps): React.ReactElement {
  const ctx = useKgxUi();
  const skin = useSkin(popoverContract.name);
  const [resolvedPlacement, setResolvedPlacement] = React.useState<
    'top' | 'bottom' | 'left' | 'right'
  >('bottom');
  const isAbove = resolvedPlacement === 'top';

  React.useEffect(() => {
    if (!shown) setResolvedPlacement('bottom');
  }, [shown]);

  const isDark = ctx.theme.mode === 'dark';
  const glassMaterial = React.useMemo(() => {
    const resolvedGlass = resolvePersistentBarGlass(ctx.liquidGlass, isDark);
    const popoverSettings: PersistentBarGlassConfig | undefined =
      resolvedGlass.blurRadius < PICKER_MIN_BLUR_PX
        ? { ...(ctx.liquidGlass ?? { enabled: true }), blurPx: PICKER_MIN_BLUR_PX }
        : ctx.liquidGlass;
    return createControlGlassMaterial(
      ctx.theme,
      popoverSettings,
      ctx.viewport.reducedTransparency,
      0.84,
      isDark ? rgba(26, 26, 26, 1) : rgba(255, 255, 255, 1),
    );
  }, [ctx.liquidGlass, ctx.theme, ctx.viewport.reducedTransparency, isDark]);

  return (
    <KgxPopover
      // The glass of a dialog would hold a list that is placed by the viewport.
      viewportLayer
      id={`${baseId}-popover`}
      open={shown}
      closing={!open && shown}
      placement="bottom"
      placementStrategy="more-space"
      align={align}
      onResolvedPlacementChange={setResolvedPlacement}
      onOpenChange={onOpenChange}
      anchorStyle={anchorStyle}
      trigger={trigger}
      style={skin.style(
        'surface',
        {
          layout: {
            width:
              role === 'dialog'
                ? px(Math.max(0, Math.min(minWidth, ctx.viewport.width - 24)))
                : undefined,
            minWidth: px(Math.max(0, Math.min(minWidth, ctx.viewport.width - 24))),
            maxWidth: px(Math.max(0, ctx.viewport.width - 24)),
            padding: insets(0),
            overflow: 'hidden',
          },
          material: glassMaterial,
          corners: corners(PICKER_RADIUS_PX, 'superellipse', 1.4),
          border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
          // Explicitly clear `popoverStyles.surface.shadows` so neither DOM nor KGX paints a
          // drop-shadow quad behind the glass surface, matching `<Button variant="glass">`.
          shadows: [],
          opacity: progress,
          transform: {
            scale: Number((0.9 + 0.1 * progress).toFixed(3)),
            translateY: Number(((1 - progress) * (isAbove ? 6 : -6)).toFixed(2)),
            originX: 0.5,
            originY: isAbove ? 1 : 0,
          },
          pointerEvents: !open ? 'none' : undefined,
        },
        ['overlay', 'surface'],
      )}
    >
      <Box
        style={{
          layout: { position: 'relative', width: pct(100), overflow: 'hidden' },
          corners: corners(PICKER_RADIUS_PX, 'superellipse', 1.4),
        }}
      >
        {header && (
          <Box
            style={{
              layout: { width: pct(100), padding: insets(paddingPx, paddingPx, 0, paddingPx) },
            }}
          >
            {header}
          </Box>
        )}
        <ScrollView
          orientation="vertical"
          shadowSizePx={DEFAULT_SCROLL_SHADOW_SIZE_PX}
          transitionMs={DEFAULT_SCROLL_SHADOW_TRANSITION_MS}
          hideScrollBar
          scrollRef={scrollRef}
          style={{
            layout: {
              width: pct(100),
              maxHeight: px(Math.min(maxHeight, ctx.viewport.height - 100)),
            },
          }}
        >
          <Box
            id={`${baseId}-listbox`}
            role={role}
            ariaLabel={ariaLabel}
            ariaMultiSelectable={role === 'listbox' && multiple ? true : undefined}
            style={{ layout: { padding: insets(paddingPx) } }}
          >
            {children}
          </Box>
        </ScrollView>
      </Box>
      {!ctx.viewport.reducedTransparency && (
        <SkinRim skin={skin} preset="control" radiusPx={PICKER_RADIUS_PX} opacity={0.14} />
      )}
    </KgxPopover>
  );
}

export interface PickerOptionRowProps {
  readonly id: string;
  readonly label: string;
  readonly icon?: PickerIcon;
  readonly compact?: boolean;
  readonly selected: boolean;
  readonly highlighted: boolean;
  readonly disabled?: boolean;
  readonly tabIndex?: number;
  readonly pressableRef?: React.Ref<unknown>;
  readonly onPointerEnter: () => void;
  readonly onActivate: () => void;
  readonly onKeyDown?: (event: HostKeyEvent) => void;
}

/** Shared option row rendered inside `Combobox` and `Select` picker menus. */
export function PickerOptionRow({
  id,
  label,
  icon,
  compact,
  selected,
  highlighted,
  disabled,
  tabIndex,
  pressableRef,
  onPointerEnter,
  onActivate,
  onKeyDown,
}: PickerOptionRowProps): React.ReactElement {
  const skin = useSkin(popoverContract.name, {
    state: selected ? 'selected' : highlighted ? 'active' : 'idle',
  });
  return (
    <Pressable
      id={id}
      role="option"
      tabIndex={tabIndex}
      ariaSelected={selected}
      disabled={disabled}
      pressableRef={pressableRef}
      onPointerEnter={onPointerEnter}
      onActivate={onActivate}
      onKeyDown={onKeyDown}
      style={skin.style('option', {
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'between',
          gap: px(10),
          width: pct(100),
          minHeight: px(compact ? 24 : 32),
          padding: insets(compact ? 3 : 6, 12),
        },
        material: new SolidMaterial(
          highlighted ? colorToken('selectionHighlight') : transparentColor,
        ),
        corners: corners(compact ? 7 : 14, 'superellipse', 1.4),
        border: { width: 0, style: 'none', color: transparentColor },
        opacity: disabled ? 0.38 : 1,
        cursor: disabled ? 'default' : 'pointer',
      })}
    >
      <OptionIcon icon={icon} />
      <Text
        size={compact ? 13 : 13.5}
        weight={selected ? 600 : 500}
        tone="primary"
        style={{
          layout: { flexGrow: 1, flexShrink: 1, minWidth: px(0) },
          typography: { align: 'left' },
          pointerEvents: 'none',
        }}
      >
        {label}
      </Text>
      {selected && (
        <Box ariaHidden style={{ layout: { flexShrink: 0 }, pointerEvents: 'none' }}>
          <KgxIcon name="check" size={15} strokeWidth={1.85} />
        </Box>
      )}
    </Pressable>
  );
}

/** Kit popup with the same optics, presence and masked scrolling as Select. */
export function Popover(props: Omit<PickerPopoverProps, 'shown' | 'progress' | 'role'>) {
  const { viewport } = useKgxUi();
  const presence = usePopoverSpringPresence(props.open, viewport.reducedMotion);
  return <PickerPopover {...props} {...presence} role="dialog" />;
}
