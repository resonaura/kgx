/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostVectorCircle, HostVectorPath } from '@kgx/host';
import { corners, insets, parseColorInput, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, VectorGraphic } from '@kgx/ui';
import type { DialHandPalette, DialHandStyle } from './clock-types.js';

interface VectorHandGeometry {
  readonly paths: readonly HostVectorPath[];
  readonly circles: readonly HostVectorCircle[];
}

function buildHourMinutePaths(
  style: DialHandStyle,
  role: 'hour' | 'minute',
  palette: DialHandPalette,
  compact: boolean,
): VectorHandGeometry {
  const s = compact ? 1.28 : 1;
  const tipY = role === 'hour' ? 48 : 24;
  const tailY = role === 'hour' ? 111 : 114;

  switch (style) {
    case 'dauphine': {
      // Iconic dual-facet triangular needle: bright left half + shaded right half meeting at spine.
      const halfBase = (role === 'hour' ? 4.6 : 3.5) * s;
      const dTailY = role === 'hour' ? 109 : 112;
      return {
        paths: [
          {
            d: `M 100 ${tipY} L ${100 - halfBase} 100 L 100 ${dTailY} Z`,
            fill: palette.light,
            stroke: 'none',
          },
          {
            d: `M 100 ${tipY} L ${100 + halfBase} 100 L 100 ${dTailY} Z`,
            fill: palette.shade,
            stroke: 'none',
          },
        ],
        circles: [],
      };
    }

    case 'sword': {
      // Graceful modern sword/gladius silhouette tapering from pivot to a sharp point.
      const wMid = (role === 'hour' ? 4.2 : 3.2) * s;
      const wNeck = (role === 'hour' ? 2 : 1.5) * s;
      const midY = role === 'hour' ? 68 : 48;
      return {
        paths: [
          {
            d: `M 100 ${tipY} L ${100 - wMid} ${midY} L ${100 - wNeck} 103 L 100 ${tailY} Z`,
            fill: palette.light,
            stroke: 'none',
          },
          {
            d: `M 100 ${tipY} L ${100 + wMid} ${midY} L ${100 + wNeck} 103 L 100 ${tailY} Z`,
            fill: palette.shade,
            stroke: 'none',
          },
        ],
        circles: [],
      };
    }

    case 'syringe': {
      // Heritage cushion/field syringe hand: solid body transitioning cleanly into a needle point.
      const w = (role === 'hour' ? 4.2 : 3.1) * s;
      const shoulderY = role === 'hour' ? 58 : 34;
      const lumeW = w * 0.45;
      return {
        paths: [
          {
            d: `M 100 ${tipY} L ${100 + 1.1 * s} ${shoulderY} L ${100 + w} ${shoulderY + 5} L ${100 + w * 0.72} 100 L ${100 + 1.8 * s} ${tailY} L ${100 - 1.8 * s} ${tailY} L ${100 - w * 0.72} 100 L ${100 - w} ${shoulderY + 5} L ${100 - 1.1 * s} ${shoulderY} Z`,
            fill: palette.light,
            stroke: 'none',
          },
          ...(palette.lume && !compact
            ? [
                {
                  d: `M ${100 - lumeW} ${shoulderY + 7} L ${100 + lumeW} ${shoulderY + 7} L ${100 + lumeW * 0.85} 92 L ${100 - lumeW * 0.85} 92 Z`,
                  fill: palette.lume,
                  stroke: 'none',
                },
              ]
            : []),
        ],
        circles: [],
      };
    }

    case 'baton': {
      // Architectural cockpit/observatory baton: slim dark/metal neck opening to a crisp luminous blade.
      const w = (role === 'hour' ? 3.8 : 2.8) * s;
      const neckW = 1.4 * s;
      const neckEndY = 84;
      return {
        paths: [
          {
            d: `M ${100 - neckW} ${tailY - 4} L ${100 + neckW} ${tailY - 4} L ${100 + neckW} ${neckEndY} L ${100 - neckW} ${neckEndY} Z`,
            fill: palette.shade,
            stroke: 'none',
          },
          {
            d: `M 100 ${tipY} L ${100 + w} ${tipY + 4} L ${100 + w} ${neckEndY} L ${100 - w} ${neckEndY} L ${100 - w} ${tipY + 4} Z`,
            fill: palette.light,
            stroke: 'none',
          },
          ...(palette.lume && !compact
            ? [
                {
                  d: `M ${100 - w * 0.45} ${tipY + 7} L ${100 + w * 0.45} ${tipY + 7} L ${100 + w * 0.45} ${neckEndY - 3} L ${100 - w * 0.45} ${neckEndY - 3} Z`,
                  fill: palette.lume,
                  stroke: 'none',
                },
              ]
            : []),
        ],
        circles: [],
      };
    }

    case 'railway': {
      // Authentic architectural station bar hand: crisp slightly tapered flat rectangle.
      const baseW = (role === 'hour' ? 4.8 : 3.7) * s;
      const tipW = (role === 'hour' ? 3.5 : 2.6) * s;
      const railTailY = role === 'hour' ? 120 : 122;
      return {
        paths: [
          {
            d: `M ${100 - tipW} ${tipY + 2} L ${100 + tipW} ${tipY + 2} L ${100 + baseW} ${railTailY} L ${100 - baseW} ${railTailY} Z`,
            fill: palette.light,
            stroke: 'none',
          },
        ],
        circles: [],
      };
    }

    case 'classic':
    default: {
      // Refined contemporary classic hand: slender stem opening smoothly into a crisp capsule blade.
      const stemW = 1.6 * s;
      const bladeW = (role === 'hour' ? 3.7 : 2.75) * s;
      const stemTopY = 82;
      const bladeBotY = 86;
      return {
        paths: [
          {
            d: `M ${100 - stemW} 102 L ${100 + stemW} 102 L ${100 + stemW} ${stemTopY} L ${100 - stemW} ${stemTopY} Z`,
            fill: palette.light,
            stroke: 'none',
          },
          {
            d: `M ${100 - bladeW} ${tipY + bladeW} A ${bladeW} ${bladeW} 0 0 1 ${100 + bladeW} ${tipY + bladeW} L ${100 + bladeW} ${bladeBotY - bladeW} A ${bladeW} ${bladeW} 0 0 1 ${100 - bladeW} ${bladeBotY - bladeW} Z`,
            fill: palette.light,
            stroke: 'none',
          },
        ],
        circles: [],
      };
    }
  }
}

function buildSecondPaths(palette: DialHandPalette, compact: boolean): VectorHandGeometry {
  const s = compact ? 1.3 : 1;
  const tipY = tipOf(palette.tailStyle);
  const tailY = 123;
  const wTip = 0.75 * s;
  const wBase = 1.45 * s;

  const paths: HostVectorPath[] = [
    {
      d: `M ${100 - wTip} ${tipY} L ${100 + wTip} ${tipY} L ${100 + wBase} ${tailY} L ${100 - wBase} ${tailY} Z`,
      fill: palette.second,
      stroke: 'none',
    },
  ];
  const circles: HostVectorCircle[] = [];

  if (palette.tailStyle === 'lollipop') {
    circles.push({ cx: 100, cy: 36, r: 7.4 * s, fill: palette.second, stroke: 'none' });
  } else if (palette.tailStyle === 'counterweight' && !compact) {
    paths.push({
      d: `M ${100 - 2.3} 116 L ${100 + 2.3} 116 L ${100 + 1.6} 125 L ${100 - 1.6} 125 Z`,
      fill: palette.second,
      stroke: 'none',
    });
  } else if (palette.tailStyle === 'ring' && !compact) {
    circles.push({
      cx: 100,
      cy: 117,
      r: 3.4,
      fill: 'none',
      stroke: palette.second,
      strokeWidth: 1.4,
    });
  }

  return { paths, circles };
}

function rotatePoint(x: number, y: number, cos: number, sin: number): [number, number] {
  const dx = x - 100;
  const dy = y - 100;
  return [100 + dx * cos - dy * sin, 100 + dx * sin + dy * cos];
}

function rotatePathData(d: string, cos: number, sin: number): string {
  const tokens = d.match(/[MLAZ]|-?\d*\.?\d+/g);
  if (!tokens) return d;
  const out: string[] = [];
  let i = 0;
  let cmd = '';
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (token === 'M' || token === 'L' || token === 'A' || token === 'Z') {
      cmd = token;
      out.push(token);
      i += 1;
      continue;
    }
    if (cmd === 'M' || cmd === 'L') {
      const [rx, ry] = rotatePoint(Number(token), Number(tokens[i + 1]), cos, sin);
      out.push(rx.toFixed(2), ry.toFixed(2));
      i += 2;
    } else if (cmd === 'A') {
      // Circular arc (rx === ry, xRot === 0): preserve radii/flags and rotate endpoint only.
      const [rx, ry] = rotatePoint(Number(tokens[i + 5]), Number(tokens[i + 6]), cos, sin);
      out.push(
        token,
        tokens[i + 1]!,
        tokens[i + 2]!,
        tokens[i + 3]!,
        tokens[i + 4]!,
        rx.toFixed(2),
        ry.toFixed(2),
      );
      i += 7;
    } else {
      out.push(token);
      i += 1;
    }
  }
  return out.join(' ');
}

function rotateGeometry(geom: VectorHandGeometry, angleDeg: number): VectorHandGeometry {
  if (Math.abs(angleDeg % 360) < 0.01) return geom;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    paths: geom.paths.map((p) => ({ ...p, d: rotatePathData(p.d, cos, sin) })),
    circles: geom.circles.map((c) => {
      const [cx, cy] = rotatePoint(c.cx, c.cy, cos, sin);
      return { ...c, cx, cy };
    }),
  };
}

const tipOf = (tail: DialHandPalette['tailStyle']) => (tail === 'lollipop' ? 36 : 16);

/** Only pace frames requested by the hand itself. Its continuous angle is sampled at
 * full speed whenever other animations redraw the scene. Allow half a point of tip
 * travel between requests and keep at least 16 samples per second on small dials. */
export function sweepStepMs(size: number, periodMs: number, tail: DialHandPalette['tailStyle']) {
  const radius = (Math.max(1, size) * (100 - tipOf(tail))) / 200;
  return Math.min(1000 / 16, (periodMs * 0.5) / (2 * Math.PI * radius));
}

/**
 * GPU/compositor-driven continuous sweeping vector hand.
 * Renders crisp horological silhouettes inside a single rotating motion container when sweeping,
 * and pre-rotates vector coordinates directly when static to avoid offscreen transform layers.
 */
export const SweepingVectorHand = React.memo(function SweepingVectorHand({
  role,
  style,
  palette,
  size,
  compact,
  startAngle,
  periodMs,
  reducedMotion,
}: {
  readonly role: 'hour' | 'minute' | 'second';
  readonly style: DialHandStyle;
  readonly palette: DialHandPalette;
  readonly size: number;
  readonly compact: boolean;
  readonly startAngle: number;
  readonly periodMs: number;
  readonly reducedMotion: boolean;
}): React.ReactElement {
  const [motion] = React.useState(() => ({
    animate: { rotate: [startAngle, startAngle + 360] },
    durationMs: periodMs,
    ease: 'linear' as const,
    repeat: 'Infinity' as const,
    stepMs: sweepStepMs(size, periodMs, palette.tailStyle),
  }));

  const useQuadSecond = role === 'second' && !reducedMotion;

  const baseGeom = React.useMemo(
    () =>
      useQuadSecond
        ? null
        : role === 'second'
          ? buildSecondPaths(palette, compact)
          : buildHourMinutePaths(style, role, palette, compact),
    [useQuadSecond, role, style, palette, compact],
  );
  const geom = React.useMemo(
    () =>
      baseGeom === null ? null : reducedMotion ? rotateGeometry(baseGeom, startAngle) : baseGeom,
    [baseGeom, reducedMotion, startAngle],
  );

  if (useQuadSecond) {
    const s = compact ? 1.3 : 1;
    const k = size / 200;
    const color = parseColorInput(palette.second, rgba(255, 149, 0, 1));
    const fill = new SolidMaterial(color);
    const tipY = tipOf(palette.tailStyle);
    const tailY = 123;
    const needleW = 2.1 * s * k;
    const half = size / 2;
    const lolliR = 7.4 * s * k;
    const ringOuter = 4.1 * k;

    return (
      <Box
        dataKind="clock-widget-hand"
        motion={motion}
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          pointerEvents: 'none',
        }}
      >
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(half - needleW / 2), top: px(tipY * k) },
              width: px(needleW),
              height: px((tailY - tipY) * k),
            },
            corners: corners(needleW / 2, 'round'),
            material: fill,
          }}
        />
        {palette.tailStyle === 'lollipop' && (
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(half - lolliR), top: px(36 * k - lolliR) },
                width: px(lolliR * 2),
                height: px(lolliR * 2),
              },
              corners: corners(lolliR, 'round'),
              material: fill,
            }}
          />
        )}
        {palette.tailStyle === 'counterweight' && !compact && (
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(half - 2.3 * k), top: px(116 * k) },
                width: px(4.6 * k),
                height: px(9 * k),
              },
              corners: corners(1.2 * k, 'round'),
              material: fill,
            }}
          />
        )}
        {palette.tailStyle === 'ring' && !compact && (
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(half - ringOuter), top: px(117 * k - ringOuter) },
                width: px(ringOuter * 2),
                height: px(ringOuter * 2),
              },
              corners: corners(ringOuter, 'round'),
              border: { width: 1.4 * k, style: 'solid', color },
            }}
          />
        )}
      </Box>
    );
  }

  const activeGeom = geom ?? { paths: [], circles: [] };

  return (
    <Box
      dataKind="clock-widget-hand"
      {...(reducedMotion ? {} : { motion })}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        pointerEvents: 'none',
      }}
    >
      <VectorGraphic
        viewWidth={200}
        viewHeight={200}
        width={size}
        height={size}
        preserveColors
        paths={activeGeom.paths}
        circles={activeGeom.circles}
      />
    </Box>
  );
});
