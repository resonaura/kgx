/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToSrgb } from '@kgx/host';
import { colorToken, corners, px, rgba, SolidMaterial, type ColorValue } from '@kgx/ir';
import { Box, KgxIcon, Pressable, useKgxUi, VectorGraphic } from '@kgx/ui';
import type { ControlSize } from './types.js';
import { useTranslation } from '../locale/i18n.js';

/**
 * Ensures accent glyphs rendered on bright white active circles always meet crisp WCAG contrast
 * (darkening high-luminance accents like yellow/lime into rich readable deep gold/amber).
 */
export function useContrastAccentOnWhite(): ColorValue {
  const { theme } = useKgxUi();
  return React.useMemo(() => {
    const [r, g, b] = resolveColorToSrgb(colorToken('accent'), theme);
    const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (luma <= 0.38) return colorToken('accent');
    const factor = 0.28 / Math.max(luma, 0.01);
    return rgba(
      Math.round(Math.min(255, r * factor)),
      Math.round(Math.min(255, g * factor * 0.92)),
      Math.round(Math.min(255, b * factor * 0.82)),
      1,
    );
  }, [theme]);
}

export function RemoveBadge({
  label,
  onRemove,
}: {
  readonly label: string;
  readonly onRemove: () => void;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Pressable
      ariaLabel={t('Remove {name}', { name: label })}
      onActivate={onRemove}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(-4), top: px(-4) },
          width: px(20),
          height: px(20),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 7,
        },
        corners: corners(10, 'round'),
        material: new SolidMaterial(rgba(36, 36, 40, 0.9)),
        border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.28) },
        cursor: 'pointer',
      }}
    >
      <KgxIcon name="minus" size={11} strokeWidth={2.6} color={rgba(255, 255, 255, 0.96)} />
    </Pressable>
  );
}

/**
 * Shape-conforming curved white resize handle hugging the exact corner radius `R` of every
 * circle (`R=34`), capsule pill (`R=34`), or rounded card (`R=26`). Supports both click-to-cycle
 * and interactive pointer drag to grow/shrink.
 */
export function ResizeArcHandle({
  radius,
  supportedSizes,
  currentSize,
  onResize,
}: {
  readonly radius: number;
  readonly supportedSizes: readonly ControlSize[];
  readonly currentSize: ControlSize;
  readonly onResize: (next?: ControlSize) => void;
}): React.ReactElement {
  const t = useTranslation();
  const dragRef = React.useRef<{ startX: number; startY: number; dragged: boolean } | null>(null);
  const liveRef = React.useRef({ currentSize, supportedSizes, onResize });
  liveRef.current = { currentSize, supportedSizes, onResize };
  const svgSize = radius + 6;
  const cx = 4;
  const cy = 4;
  const rArc = radius + 0.8;
  const deg = (d: number) => (d * Math.PI) / 180;
  const a1 = deg(66);
  const a2 = deg(24);
  const x1 = Number((cx + rArc * Math.cos(a1)).toFixed(2));
  const y1 = Number((cy + rArc * Math.sin(a1)).toFixed(2));
  const x2 = Number((cx + rArc * Math.cos(a2)).toFixed(2));
  const y2 = Number((cy + rArc * Math.sin(a2)).toFixed(2));

  const pickByDelta = (dx: number, dy: number): ControlSize | undefined => {
    const { supportedSizes: sizes, currentSize: cur } = liveRef.current;
    if (dx > 28 && dy > 28 && sizes.includes('2x2')) return '2x2';
    if (dx > 52 && sizes.includes('4x1')) return '4x1';
    if (dx > 22 && sizes.includes('2x1')) return '2x1';
    if (dx < -22 && sizes.includes('1x1')) return '1x1';
    if (dx < -28 && cur === '4x1' && sizes.includes('2x1')) return '2x1';
    return undefined;
  };

  return (
    <>
      {/* Visual curved white arc hugging the exact tile corner radius (never intercepts tile center) */}
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { right: px(-2), bottom: px(-2) },
            width: px(svgSize),
            height: px(svgSize),
            zIndex: 6,
          },
          pointerEvents: 'none',
        }}
      >
        <VectorGraphic
          viewWidth={svgSize}
          viewHeight={svgSize}
          width={svgSize}
          height={svgSize}
          paths={[
            {
              d: `M ${x1} ${y1} A ${rArc} ${rArc} 0 0 0 ${x2} ${y2}`,
              fill: 'none',
              stroke: '#ffffff',
              strokeWidth: 4,
              strokeLinecap: 'round',
            },
          ]}
        />
      </Box>
      {/* Tight 20x20 corner hitbox strictly over the arc so tile body/center stays 100% draggable */}
      <Box
        role="button"
        ariaLabel={t('Resize control')}
        onPointerDownEvent={(ev) => {
          if (ev.button !== 0) return;
          ev.stopPropagation?.();
          ev.setPointerCapture();
          dragRef.current = { startX: ev.clientX, startY: ev.clientY, dragged: false };
        }}
        onPointerMoveEvent={(ev) => {
          const d = dragRef.current;
          if (!d) return;
          const dx = ev.clientX - d.startX;
          const dy = ev.clientY - d.startY;
          if (Math.hypot(dx, dy) > 16) {
            d.dragged = true;
            const next = pickByDelta(dx, dy);
            if (next && next !== liveRef.current.currentSize) {
              liveRef.current.onResize(next);
              d.startX = ev.clientX;
              d.startY = ev.clientY;
            }
          }
        }}
        onPointerUpEvent={() => {
          const d = dragRef.current;
          dragRef.current = null;
          if (d && !d.dragged) liveRef.current.onResize();
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        style={{
          layout: {
            position: 'absolute',
            inset: { right: px(-4), bottom: px(-4) },
            width: px(20),
            height: px(20),
            zIndex: 7,
          },
          cursor: 'nwse-resize',
        }}
      />
    </>
  );
}
