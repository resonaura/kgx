/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import type { ModelWindow, Screen } from '@kgx/spaces';
import { Box, Glass, Text } from '@kgx/ui';
import type { CaptureRect } from './types.js';
import { useTranslation } from '../locale/i18n.js';

export type FrameHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export function applyFrameDrag(
  r: CaptureRect,
  handle: FrameHandle,
  dx: number,
  dy: number,
  maxW: number,
  maxH: number,
): CaptureRect {
  let { x, y, width, height } = r;
  if (handle === 'move') {
    x += dx;
    y += dy;
  } else {
    if (handle.includes('e')) width = Math.max(48, r.width + dx);
    if (handle.includes('s')) height = Math.max(48, r.height + dy);
    if (handle.includes('w')) {
      const clamped = Math.min(dx, r.width - 48);
      x = r.x + clamped;
      width = r.width - clamped;
    }
    if (handle.includes('n')) {
      const clamped = Math.min(dy, r.height - 48);
      y = r.y + clamped;
      height = r.height - clamped;
    }
  }
  return clampCaptureRect({ x, y, width, height }, maxW, maxH);
}

export function clampCaptureRect(rect: CaptureRect, maxW: number, maxH: number): CaptureRect {
  const width = Math.max(24, Math.min(maxW, Math.round(rect.width)));
  const height = Math.max(24, Math.min(maxH, Math.round(rect.height)));
  const x = Math.max(0, Math.min(maxW - width, Math.round(rect.x)));
  const y = Math.max(0, Math.min(maxH - height, Math.round(rect.y)));
  return { x, y, width, height };
}

export function defaultPortionRect(screen: Screen): CaptureRect {
  const w = Math.min(640, Math.round(screen.frame.width * 0.52));
  const h = Math.min(400, Math.round(screen.frame.height * 0.5));
  return {
    x: Math.round((screen.frame.width - w) / 2),
    y: Math.round((screen.frame.height - h) / 2) - 24,
    width: w,
    height: h,
  };
}

export function computeCrosshairRect(
  anchorX: number,
  anchorY: number,
  curX: number,
  curY: number,
  altCenter: boolean,
): CaptureRect {
  if (altCenter) {
    const hw = Math.abs(curX - anchorX);
    const hh = Math.abs(curY - anchorY);
    return {
      x: Math.round(anchorX - hw),
      y: Math.round(anchorY - hh),
      width: Math.round(hw * 2),
      height: Math.round(hh * 2),
    };
  }
  return {
    x: Math.round(Math.min(anchorX, curX)),
    y: Math.round(Math.min(anchorY, curY)),
    width: Math.round(Math.abs(curX - anchorX)),
    height: Math.round(Math.abs(curY - anchorY)),
  };
}

export function hitTestCaptureWindow(
  windows: readonly ModelWindow[],
  x: number,
  y: number,
): ModelWindow | undefined {
  for (let i = windows.length - 1; i >= 0; i -= 1) {
    const win = windows[i]!;
    if (win.minimized) continue;
    const { rect } = win;
    if (x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height) {
      return win;
    }
  }
  return undefined;
}

/** Everything but the chosen area gets darker. Without one yet, that is the whole screen. */
export function CaptureDimExterior({ rect }: { readonly rect: CaptureRect }): React.ReactElement {
  const mat = new SolidMaterial(rgba(0, 0, 0, 0.36));
  return (
    <>
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), top: px(0), right: px(0) },
            height: px(Math.max(0, rect.y)),
          },
          material: mat,
          pointerEvents: 'none',
        }}
      />
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), top: px(rect.y) },
            width: px(Math.max(0, rect.x)),
            height: px(rect.height),
          },
          material: mat,
          pointerEvents: 'none',
        }}
      />
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(rect.x + rect.width), top: px(rect.y), right: px(0) },
            height: px(rect.height),
          },
          material: mat,
          pointerEvents: 'none',
        }}
      />
      <Box
        ariaHidden
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), top: px(rect.y + rect.height), right: px(0), bottom: px(0) },
          },
          material: mat,
          pointerEvents: 'none',
        }}
      />
    </>
  );
}

export function CaptureClickRings({
  rings,
}: {
  readonly rings: readonly { readonly id: number; readonly x: number; readonly y: number }[];
}): React.ReactElement | null {
  if (rings.length === 0) return null;
  return (
    <Box
      ariaHidden
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 7600 },
        pointerEvents: 'none',
      }}
    >
      {rings.map((ring) => (
        <Box
          key={ring.id}
          motion={{
            initial: { scale: 0.45, opacity: 0.9 },
            animate: { scale: 1.5, opacity: 0 },
            durationMs: 460,
            ease: 'easeOut',
          }}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(ring.x - 20), top: px(ring.y - 20) },
              width: px(40),
              height: px(40),
            },
            corners: corners(20, 'round'),
            border: { width: 3, style: 'solid', color: rgba(255, 255, 255, 0.92) },
            material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
          }}
        />
      ))}
    </Box>
  );
}

export function CaptureCountdownOverlay({
  seconds,
  onCancel,
}: {
  readonly seconds: number;
  readonly onCancel: () => void;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Box
      role="status"
      ariaLive="assertive"
      ariaLabel={t('Capture starting in {seconds} s', { seconds })}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 7600,
        },
        pointerEvents: 'auto',
      }}
    >
      <Glass
        paddingPx={24}
        radiusPx={48}
        style={{
          layout: {
            width: px(96),
            height: px(96),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          corners: corners(48, 'round'),
        }}
      >
        <Text size={40} weight={700} style={{ typography: { tabularNums: true } }}>
          {String(seconds)}
        </Text>
      </Glass>
    </Box>
  );
}
