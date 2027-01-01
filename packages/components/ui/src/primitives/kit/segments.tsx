/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { segmentedContract, tabsContract } from '@kgx/contracts';
import { SkinRim, useSkin } from '../../design/skin.js';
import { colorToken, corners, insets, mixColor, pct, px, rgba, transparentColor } from '@kgx/ir';
import { type PersistentBarGlassConfig } from '@kgx/ir';
import { GradientMaterial, SolidMaterial } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import { readScrollLeft, SCROLL_SHADOW_PRESETS } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import {
  CONTROL_SIZES,
  createLensMaterial,
  createPersistentBarBackdropMaterial,
  type ControlSize,
} from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, KgxLink, Pressable, ScrollView } from '../elements.js';
import { useControlSize, useControllable } from './controllable.js';
import { LensOverlay } from './lens-overlay.js';
import { useSlidingLensRail, type LensRailSlot } from './lens-rail.js';
import { DeletePlace } from './rail/delete.js';
import { SegmentFace } from './rail/face.js';
import { sharedPlaceWidth, useRailScroll } from './rail/scroll.js';
import { SegmentsTrack } from './rail/track.js';
import { useSay } from '../provider/language.js';

export interface SegmentChoiceItem<T extends string = string> {
  readonly value: T;
  readonly label: React.ReactNode;
  readonly icon?: React.ReactNode;
  readonly href?: string;
  readonly testId?: string;
  readonly disabled?: boolean;
  readonly deleteDisabled?: boolean;
}

export interface SegmentsEngineProps<T extends string = string> {
  readonly id?: string;
  readonly kind: 'segmented' | 'tab-bar';
  readonly items: readonly SegmentChoiceItem<T>[];
  readonly value?: T | null;
  readonly defaultValue?: T | null;
  readonly size?: ControlSize;
  /** Enables a theme- and blur-aware frosted glass backdrop beneath segmented controls. */
  readonly backdropBlur?: boolean;
  /** Optional Liquid Glass / blur settings override (defaults to `KgxUiProvider.liquidGlass`). */
  readonly liquidGlass?: PersistentBarGlassConfig;
  readonly 'aria-label'?: string;
  /** `floating` is a bar over a page: denser glass, a dock rim, and places of equal width. */
  readonly variant?: 'inline' | 'floating';
  readonly even?: boolean;
  readonly purpose?: 'choice' | 'tabs';
  readonly onDelete?: (value: T) => void;
  readonly deleteLabel?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onValueChange?: (value: T) => void;
}

/**
 * Choices that fill a bar share its width anew with each choice. What is left out here adds up over
 * all of them, and choices that fit exactly would look too wide.
 */
const SAME_WIDTH_PX = 0.05;

export function SegmentsEngine<T extends string = string>({
  id,
  kind,
  items,
  value: valueProp,
  defaultValue = null,
  size: explicitSize,
  backdropBlur = false,
  liquidGlass,
  'aria-label': ariaLabel,
  variant = 'inline',
  even: evenPlaces = false,
  purpose = 'choice',
  onDelete,
  deleteLabel: ownDeleteLabel,
  className,
  style,
  onValueChange,
}: SegmentsEngineProps<T>): React.ReactElement {
  const t = useSay();
  const deleteLabel = ownDeleteLabel ?? t('Delete');
  const ctx = useKgxUi();
  const segmented = kind === 'segmented';
  const floating = !segmented && variant === 'floating';
  const even = floating || evenPlaces;
  const choice = segmented && purpose === 'choice';
  const skin = useSkin(segmented ? segmentedContract.name : tabsContract.name);
  const size = useControlSize(explicitSize, 'md');
  const controlDim = CONTROL_SIZES[size];
  const hasIcons = !segmented && items.some((item) => item.icon !== undefined);
  const isNavigation =
    !segmented && items.length > 0 && items.every((item) => item.href !== undefined);

  const tabInset = segmented ? 0 : 4;
  const thumbInset = segmented ? 2 : 0;
  const itemHeight = segmented ? controlDim.height : hasIcons ? 52 : 32;
  const barHeight = itemHeight + tabInset * 2;
  const pillHeight = itemHeight - thumbInset * 2;
  const defaultSlotWidth = segmented ? 84 : hasIcons ? 72 : 84;

  const [selectedValue, setSelectedValue] = useControllable<T | null, T>(
    valueProp,
    defaultValue,
    onValueChange,
  );
  const selectedIndex = items.findIndex((item) => item.value === selectedValue);

  const [hovered, setHovered] = React.useState<T | null>(null);
  const [barWidth, setBarWidth] = React.useState(0);
  const [itemWidths, setItemWidths] = React.useState<Readonly<Record<number, number>>>({});
  const allMeasured = items.length > 0 && items.every((_, idx) => (itemWidths[idx] ?? 0) > 0);

  const slots = React.useMemo<readonly LensRailSlot[]>(() => {
    const count = Math.max(1, items.length);
    if (allMeasured) {
      let cursor = 0;
      return items.map((_, idx) => {
        const w = itemWidths[idx] ?? defaultSlotWidth;
        const slot = { left: cursor, width: w };
        cursor += w;
        return slot;
      });
    }
    const innerWidth = barWidth > tabInset * 2 ? barWidth - tabInset * 2 : count * defaultSlotWidth;
    const uniform = innerWidth / count;
    return items.map((_, idx) => ({ left: idx * uniform, width: uniform }));
  }, [allMeasured, barWidth, defaultSlotWidth, itemWidths, items, tabInset]);

  const placeWidth =
    even && barWidth > 0 ? sharedPlaceWidth(barWidth - tabInset * 2, items.length) : undefined;
  const naturalWidth = slots.reduce((sum, slot) => sum + slot.width, tabInset * 2);
  const scroll = useRailScroll({
    needed: allMeasured ? naturalWidth : 0,
    available: barWidth,
    selectedIndex,
    reducedMotion: ctx.viewport.reducedMotion,
  });

  const commitIndex = React.useCallback(
    (index: number): number | false => {
      const target = items[index];
      if (!target || target.disabled) return false;
      setSelectedValue(target.value);
      return index;
    },
    [items, setSelectedValue],
  );

  // With a rail the choices scroll inside the bar, and the lens stays outside to grow past its edge.
  const railed = even || scroll.active;
  const baseOffset = tabInset + thumbInset;
  const rail = useSlidingLensRail({
    slots,
    measured: barWidth > 0 || allMeasured,
    selectedIndex,
    pillHeight,
    thumbInset,
    padLeft: railed ? 0 : tabInset,
    baseLeft: railed ? thumbInset : baseOffset,
    baseTop: railed ? thumbInset : baseOffset,
    lensOffsetLeft: () => baseOffset - (railed ? readScrollLeft(scroll.railRef.current) : 0),
    lensOffsetTop: baseOffset,
    growX: segmented ? 24 : hasIcons ? 24 : 27,
    growY: segmented ? 16 : hasIcons ? 16 : 20,
    reducedMotion: ctx.viewport.reducedMotion,
    isDisabledAt: (idx) => Boolean(items[idx]?.disabled),
    onCommit: commitIndex,
  });

  const lensMaterial = React.useMemo(
    () =>
      createLensMaterial(ctx.theme, {
        refractionStrength: segmented ? 22 : 24,
        chromaticDispersion: segmented ? 0.75 : 1.1,
        magnification: segmented ? 1.06 : 1.07,
        blurRadius: 0,
      }),
    [ctx.theme, segmented],
  );
  const lensShadows = React.useMemo(
    () => [{ offsetX: 0, offsetY: 6, blurRadius: 12, color: colorToken('glassLensDrop', 0.8) }],
    [],
  );
  const resolvedLiquidGlass = liquidGlass ?? ctx.liquidGlass;
  const hasCustomMaterial = style?.material !== undefined;
  const backdropGlassMaterial = React.useMemo(
    () =>
      segmented && backdropBlur && !hasCustomMaterial
        ? createPersistentBarBackdropMaterial(ctx.theme, resolvedLiquidGlass)
        : undefined,
    [backdropBlur, ctx.theme, hasCustomMaterial, resolvedLiquidGlass, segmented],
  );

  const gestures = {
    stopPropagation: true,
    onPointerDownEvent: rail.onPointerDownEvent,
    onPointerMoveEvent: rail.onPointerMoveEvent,
    onPointerUpEvent: rail.onPointerUpEvent,
    onPointerCancel: rail.onPointerCancel,
  };

  const trackCorners = skin.style('track', {}).corners ?? corners(999, 'round');
  const choices = (
    <>
      {rail.shown && (
        <Box
          ariaHidden
          motionLayer={rail.initialPillLayer}
          motionLayerRef={rail.pillLayerRef}
          style={skin.style('indicator', {
            layout: {
              position: 'absolute',
              inset: { top: px(0), left: px(0) },
            },
            material: segmented
              ? new SolidMaterial(colorToken('segmentThumb'))
              : new GradientMaterial(
                  [
                    {
                      offset: 0,
                      color: mixColor(
                        transparentColor,
                        colorToken('ink'),
                        ctx.theme.mode === 'dark' ? 0.11 : 0.12,
                      ),
                    },
                    {
                      offset: 1,
                      color: mixColor(
                        transparentColor,
                        colorToken('ink'),
                        ctx.theme.mode === 'dark' ? 0.055 : 0.06,
                      ),
                    },
                  ],
                  155,
                  'linear',
                ),
            ...(ctx.viewport.reducedTransparency
              ? { border: { width: 1, style: 'solid', color: colorToken('materialEdge') } }
              : {}),
            corners: corners(999, 'round'),
            shadows: [{ offsetX: 0, offsetY: 1, blurRadius: 4, color: rgba(0, 0, 0, 0.12) }],
            pointerEvents: 'none',
          })}
        >
          {!segmented && (
            <SkinRim skin={skin} preset="pill" radiusPx={999} continuous={false} opacity={0.68} />
          )}
        </Box>
      )}

      {items.map((item, index) => {
        const selected = index === selectedIndex;
        const deletable = onDelete !== undefined && items.length > 1 && !item.deleteDisabled;
        const itemId = item.testId ?? (id ? `${id}-${item.value}` : undefined);
        const textColor = segmented
          ? colorToken('segmentLabel')
          : hasIcons
            ? selected
              ? colorToken('controlAccent')
              : colorToken('textPrimary')
            : selected
              ? colorToken('textPrimary')
              : colorToken('textMuted');

        const faceContent = (
          <SegmentFace
            icon={item.icon}
            label={item.label}
            color={textColor}
            size={segmented ? controlDim.fontSize : 14}
            selected={selected}
          />
        );

        const itemStyle: UiStyleSpec = skin.style('segment', {
          layout: {
            position: 'relative',
            zIndex: 1,
            display: 'inline-flex',
            direction: hasIcons ? 'column' : 'row',
            alignItems: 'center',
            justifyContent: 'center',
            // It fills its place by growing. A share of a place that is as wide as its words would be
            // a share of the whole bar on a phone, and every choice would push out the next.
            minWidth: px(even ? 0 : segmented ? 64 : hasIcons ? 72 : 76),
            height: px(itemHeight),
            padding: insets(0, segmented ? controlDim.padX : floating ? 3 : 16),
            flexGrow: 1,
          },
          material: new SolidMaterial(rgba(0, 0, 0, 0)),
          corners: corners(999, 'round'),
          border: { width: 0, style: 'none', color: rgba(0, 0, 0, 0) },
          typography: { color: textColor },
          opacity: item.disabled ? 0.38 : 1,
          cursor: item.disabled ? 'default' : 'pointer',
          selectNone: true,
        });

        return (
          <Box
            key={item.value}
            boxRef={selected ? scroll.selectedRef : undefined}
            {...(!deletable
              ? {}
              : {
                  onPointerEnter: () => setHovered(item.value),
                  onPointerLeave: () => setHovered((now) => (now === item.value ? null : now)),
                })}
            style={{
              layout: {
                display: 'inline-flex',
                flexGrow: 1,
                flexShrink: 0,
                position: 'relative',
                zIndex: 1,
                ...(placeWidth === undefined ? {} : { width: px(placeWidth) }),
              },
            }}
            onLayout={(sz) => {
              if (sz.width > 0 && Math.abs((itemWidths[index] ?? 0) - sz.width) > SAME_WIDTH_PX) {
                setItemWidths((prev) => ({ ...prev, [index]: sz.width }));
              }
            }}
          >
            {item.href !== undefined ? (
              <KgxLink
                id={itemId}
                href={item.href}
                style={itemStyle}
                onPress={() => {
                  rail.activateSlot(index);
                }}
              >
                {faceContent}
              </KgxLink>
            ) : (
              <Pressable
                id={itemId}
                role={choice ? 'radio' : 'tab'}
                ariaChecked={choice ? selected : undefined}
                ariaSelected={choice ? undefined : selected}
                ariaPressed={choice ? selected : undefined}
                selected={selected}
                disabled={item.disabled}
                tabIndex={selected || (selectedIndex < 0 && index === 0) ? 0 : -1}
                dataKind={segmented ? 'segmented-option' : 'tab'}
                style={itemStyle}
                onKeyDown={(ev) => {
                  if (deletable && (ev.key === 'Delete' || ev.key === 'Backspace')) {
                    ev.preventDefault();
                    onDelete?.(item.value);
                  } else rail.handleKeyDown(index, ev);
                }}
                onActivate={() => {
                  if (!item.disabled) rail.activateSlot(index);
                }}
              >
                {faceContent}
              </Pressable>
            )}
            {deletable && (
              <DeletePlace
                shown={hovered === item.value && !rail.dragging}
                label={deleteLabel}
                height={itemHeight}
                onDelete={() => onDelete?.(item.value)}
              />
            )}
          </Box>
        );
      })}
    </>
  );

  return (
    <Box
      id={id}
      semantic={isNavigation ? 'nav' : 'box'}
      role={choice ? 'radiogroup' : isNavigation ? undefined : 'tablist'}
      ariaLabel={ariaLabel}
      className={className}
      dataKind={segmented ? 'segmented' : 'tab-bar'}
      dataAttrs={hasCustomMaterial ? { 'data-kgx-segment-backdrop': 'glass' } : undefined}
      style={composeStyles(
        {
          layout: {
            position: 'relative',
            display: 'inline-flex',
            direction: 'row',
            alignItems: 'center',
            height: px(barHeight),
            padding: insets(tabInset),
            maxWidth: pct(100),
            contain: 'layout style',
            ...(railed ? { width: pct(100) } : {}),
          },
          corners: trackCorners,
          selectNone: true,
        },
        style,
      )}
      onLayout={(next) => {
        if (next.width > 0 && Math.abs(next.width - barWidth) > SAME_WIDTH_PX)
          setBarWidth(next.width);
      }}
      {...(railed ? {} : gestures)}
    >
      <SegmentsTrack
        surface={segmented ? 'segmented' : floating ? 'floating' : 'field'}
        skin={skin}
        backdrop={backdropGlassMaterial}
        bare={hasCustomMaterial}
        liquidGlass={resolvedLiquidGlass}
      />

      {railed ? (
        <ScrollView
          orientation="horizontal"
          shadowSizePx={SCROLL_SHADOW_PRESETS.rail}
          hideScrollBar
          scrollRef={scroll.railRef}
          onScroll={rail.syncLensPosition}
          style={{
            layout: {
              position: 'relative',
              zIndex: 1,
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              width: pct(100),
              minWidth: px(0),
            },
            corners: corners(999, 'round'),
          }}
        >
          <Box
            style={{
              layout: {
                position: 'relative',
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                flexShrink: 0,
                contain: 'layout style',
              },
            }}
            {...gestures}
          >
            {choices}
          </Box>
        </ScrollView>
      ) : (
        choices
      )}

      <LensOverlay
        controller={rail.lensController}
        enabled={rail.shown && !ctx.viewport.reducedTransparency && skin.enabled('decoration')}
        material={lensMaterial}
        corners={corners(999, 'round')}
        shadows={lensShadows}
        rimRadiusPx={Math.round((pillHeight + (segmented ? 16 : hasIcons ? 16 : 20)) / 2)}
        rimOpacity={0.92}
      />
    </Box>
  );
}

export {
  SegmentedControl,
  type SegmentedControlItem,
  type SegmentedControlProps,
} from './segmented.js';
