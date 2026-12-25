/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostVectorCircle, HostVectorLine, HostVectorPath } from '@kgx/host';
import { pct, px } from '@kgx/ir';
import { Box, Canvas, VectorGraphic } from '@kgx/ui';
import { drawSolarArc } from './astro.js';
import type { WeatherGlyphKind } from './types.js';

export { MoonDisc } from './moon.js';

const CLOUD_MAIN =
  'M7.2 17.6h10.2a3.6 3.6 0 0 0 .55-7.16A5.2 5.2 0 0 0 7.9 8.9a3.9 3.9 0 0 0-.7 8.7Z';
const CLOUD_BACK =
  'M9.8 14.8h8.1a2.7 2.7 0 0 0 .4-5.38 3.9 3.9 0 0 0-7.5-1.15 2.9 2.9 0 0 0-1 6.53Z';
const CLOUD_SMALL =
  'M6.8 16.5h9.8a3.2 3.2 0 0 0 .45-6.36 4.7 4.7 0 0 0-9.05-1.4 3.5 3.5 0 0 0-1.2 7.76Z';

const SUN_COLOR = '#ffd147';
const SUN_GLOW = 'rgba(255, 209, 71, 0.34)';
const MOON_COLOR = '#dce9ff';
const CLOUD_WHITE = '#f3f7fc';
const CLOUD_SOFT = '#cbd8e8';
const CLOUD_DARK = '#b8c8dc';
const RAIN_CYAN = '#58c9ff';
const SNOW_ICE = '#d6f2ff';
const BOLT_GOLD = '#ffcb38';

/** Multi-color crisp weather glyph rendered over KGX `VectorGraphic` across DOM and Native. */
export function WeatherSymbol({
  kind,
  size = 24,
  label,
}: {
  readonly kind: WeatherGlyphKind;
  readonly size?: number;
  readonly label?: string;
}): React.ReactElement {
  const paths: HostVectorPath[] = [];
  const circles: HostVectorCircle[] = [];
  const lines: HostVectorLine[] = [];

  switch (kind) {
    case 'sun': {
      circles.push(
        { cx: 12, cy: 12, r: 8.6, fill: SUN_GLOW, stroke: 'none' },
        { cx: 12, cy: 12, r: 5.1, fill: SUN_COLOR, stroke: 'none' },
      );
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        lines.push({
          x1: Number((12 + Math.cos(angle) * 7.2).toFixed(2)),
          y1: Number((12 + Math.sin(angle) * 7.2).toFixed(2)),
          x2: Number((12 + Math.cos(angle) * 9.6).toFixed(2)),
          y2: Number((12 + Math.sin(angle) * 9.6).toFixed(2)),
          stroke: SUN_COLOR,
          strokeWidth: 1.7,
        });
      }
      break;
    }
    case 'moon': {
      paths.push({
        d: 'M15.4 5.2a6.9 6.9 0 1 0 3.8 12.1 5.6 5.6 0 0 1-3.8-12.1Z',
        fill: MOON_COLOR,
        stroke: 'none',
      });
      circles.push(
        { cx: 17.8, cy: 7.4, r: 0.9, fill: '#fff1b8', stroke: 'none' },
        { cx: 19.6, cy: 10.6, r: 0.65, fill: '#cfe4ff', stroke: 'none' },
      );
      break;
    }
    case 'partly-day': {
      circles.push(
        { cx: 15.8, cy: 8.2, r: 5.2, fill: SUN_GLOW, stroke: 'none' },
        { cx: 15.8, cy: 8.2, r: 3.6, fill: SUN_COLOR, stroke: 'none' },
      );
      paths.push({ d: CLOUD_SMALL, fill: CLOUD_WHITE, stroke: 'none' });
      break;
    }
    case 'partly-night': {
      paths.push(
        {
          d: 'M16.5 4.3a4.3 4.3 0 1 0 2.7 7.6 3.5 3.5 0 0 1-2.7-7.6Z',
          fill: MOON_COLOR,
          stroke: 'none',
        },
        { d: CLOUD_SMALL, fill: CLOUD_SOFT, stroke: 'none' },
      );
      break;
    }
    case 'cloud': {
      paths.push(
        { d: CLOUD_BACK, fill: CLOUD_DARK, stroke: 'none' },
        { d: CLOUD_MAIN, fill: CLOUD_WHITE, stroke: 'none' },
      );
      break;
    }
    case 'fog': {
      paths.push({ d: CLOUD_SMALL, fill: CLOUD_SOFT, stroke: 'none' });
      lines.push(
        { x1: 4.5, y1: 18.8, x2: 19.5, y2: 18.8, stroke: '#c7d9ec', strokeWidth: 1.7 },
        { x1: 6.5, y1: 21.4, x2: 17.5, y2: 21.4, stroke: '#9db4cc', strokeWidth: 1.5 },
      );
      break;
    }
    case 'drizzle': {
      paths.push({ d: CLOUD_SMALL, fill: CLOUD_WHITE, stroke: 'none' });
      lines.push(
        { x1: 8.8, y1: 18.3, x2: 8.1, y2: 20.5, stroke: RAIN_CYAN, strokeWidth: 1.6 },
        { x1: 13.4, y1: 18.3, x2: 12.7, y2: 20.5, stroke: RAIN_CYAN, strokeWidth: 1.6 },
      );
      break;
    }
    case 'rain': {
      paths.push({ d: CLOUD_SMALL, fill: CLOUD_WHITE, stroke: 'none' });
      lines.push(
        { x1: 7.8, y1: 18.2, x2: 6.8, y2: 21.3, stroke: RAIN_CYAN, strokeWidth: 1.65 },
        { x1: 11.8, y1: 18.2, x2: 10.8, y2: 21.3, stroke: RAIN_CYAN, strokeWidth: 1.65 },
        { x1: 15.8, y1: 18.2, x2: 14.8, y2: 21.3, stroke: RAIN_CYAN, strokeWidth: 1.65 },
      );
      break;
    }
    case 'heavy-rain': {
      paths.push(
        { d: CLOUD_BACK, fill: '#9db1c9', stroke: 'none' },
        { d: CLOUD_SMALL, fill: CLOUD_SOFT, stroke: 'none' },
      );
      lines.push(
        { x1: 6.8, y1: 18, x2: 5.4, y2: 21.8, stroke: RAIN_CYAN, strokeWidth: 1.8 },
        { x1: 10.4, y1: 18, x2: 9, y2: 21.8, stroke: '#35b4ff', strokeWidth: 1.8 },
        { x1: 14, y1: 18, x2: 12.6, y2: 21.8, stroke: RAIN_CYAN, strokeWidth: 1.8 },
        { x1: 17.4, y1: 18, x2: 16, y2: 21.8, stroke: '#35b4ff', strokeWidth: 1.8 },
      );
      break;
    }
    case 'storm': {
      paths.push(
        { d: CLOUD_SMALL, fill: CLOUD_SOFT, stroke: 'none' },
        {
          d: 'M13.2 15.4 9.7 19.8h2.5l-1 3.3 4.3-4.9h-2.5l1-2.8Z',
          fill: BOLT_GOLD,
          stroke: 'none',
        },
      );
      lines.push({ x1: 7.4, y1: 18.4, x2: 6.5, y2: 21.1, stroke: RAIN_CYAN, strokeWidth: 1.5 });
      break;
    }
    case 'snow': {
      paths.push({ d: CLOUD_SMALL, fill: CLOUD_WHITE, stroke: 'none' });
      circles.push(
        { cx: 8, cy: 19.2, r: 1.15, fill: SNOW_ICE, stroke: 'none' },
        { cx: 12, cy: 20.6, r: 1.25, fill: '#ffffff', stroke: 'none' },
        { cx: 16, cy: 19.1, r: 1.15, fill: SNOW_ICE, stroke: 'none' },
      );
      break;
    }
    case 'sleet': {
      paths.push({ d: CLOUD_SMALL, fill: CLOUD_SOFT, stroke: 'none' });
      lines.push(
        { x1: 8.2, y1: 18.2, x2: 7.3, y2: 21.2, stroke: RAIN_CYAN, strokeWidth: 1.6 },
        { x1: 15.2, y1: 18.2, x2: 14.3, y2: 21.2, stroke: RAIN_CYAN, strokeWidth: 1.6 },
      );
      circles.push({ cx: 11.7, cy: 19.9, r: 1.25, fill: '#ffffff', stroke: 'none' });
      break;
    }
  }

  return (
    <VectorGraphic
      viewWidth={24}
      viewHeight={24}
      width={size}
      height={size}
      preserveColors
      strokeLinecap="round"
      strokeLinejoin="round"
      paths={paths.length > 0 ? paths : undefined}
      circles={circles.length > 0 ? circles : undefined}
      lines={lines.length > 0 ? lines : undefined}
      ariaHidden={!label}
      ariaLabel={label}
    />
  );
}

/** Tiny crisp monochrome icon glyphs for section headers & mode switches (droplet, wind, sun, gauge). */
export function MetricGlyph({
  kind,
  size = 13,
  color = 'rgba(255, 255, 255, 0.72)',
}: {
  readonly kind:
    | 'droplet'
    | 'wind'
    | 'sunrise'
    | 'uv'
    | 'thermometer'
    | 'eye'
    | 'humidity'
    | 'pressure'
    | 'aqi'
    | 'moon'
    | 'chart'
    | 'map'
    | 'alert'
    | 'calendar'
    | 'conditions';
  readonly size?: number;
  readonly color?: string;
}): React.ReactElement {
  const paths: HostVectorPath[] = [];
  const circles: HostVectorCircle[] = [];
  const lines: HostVectorLine[] = [];

  switch (kind) {
    case 'droplet':
      paths.push({
        d: 'M12 3.2C8.4 8 6 11.2 6 14.3a6 6 0 0 0 12 0c0-3.1-2.4-6.3-6-11.1Z',
        fill: color,
        stroke: 'none',
      });
      break;
    case 'wind':
      paths.push(
        { d: 'M3 9h10.5a2.3 2.3 0 1 0-2.1-3.2', stroke: color, fill: 'none', strokeWidth: 1.8 },
        { d: 'M3 13h14.5a2.4 2.4 0 1 1-2.2 3.4', stroke: color, fill: 'none', strokeWidth: 1.8 },
        { d: 'M3 17h7.5', stroke: color, fill: 'none', strokeWidth: 1.8 },
      );
      break;
    case 'sunrise':
      paths.push(
        {
          d: 'M12 4v3.5M6.2 14a5.8 5.8 0 0 1 11.6 0',
          stroke: color,
          fill: 'none',
          strokeWidth: 1.7,
        },
        { d: 'M9.8 6.4 12 4.2l2.2 2.2', stroke: color, fill: 'none', strokeWidth: 1.7 },
      );
      lines.push({ x1: 3, y1: 17.5, x2: 21, y2: 17.5, stroke: color, strokeWidth: 1.7 });
      break;
    case 'uv':
      circles.push({ cx: 12, cy: 12, r: 4.2, stroke: color, fill: 'none', strokeWidth: 1.8 });
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        lines.push({
          x1: Number((12 + Math.cos(a) * 6.8).toFixed(2)),
          y1: Number((12 + Math.sin(a) * 6.8).toFixed(2)),
          x2: Number((12 + Math.cos(a) * 9.3).toFixed(2)),
          y2: Number((12 + Math.sin(a) * 9.3).toFixed(2)),
          stroke: color,
          strokeWidth: 1.7,
        });
      }
      break;
    case 'thermometer':
      paths.push({
        d: 'M14 14.5V5.8a2 2 0 1 0-4 0v8.7a3.6 3.6 0 1 0 4 0Z',
        stroke: color,
        fill: 'none',
        strokeWidth: 1.8,
      });
      circles.push({ cx: 12, cy: 17.4, r: 1.6, fill: color, stroke: 'none' });
      break;
    case 'eye':
      paths.push({
        d: 'M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6Z',
        stroke: color,
        fill: 'none',
        strokeWidth: 1.8,
      });
      circles.push({ cx: 12, cy: 12, r: 2.6, fill: color, stroke: 'none' });
      break;
    case 'humidity':
      paths.push(
        {
          d: 'M4 8.5c2-1.6 4-1.6 6 0s4 1.6 6 0 3.2-1.2 4-.4',
          stroke: color,
          fill: 'none',
          strokeWidth: 1.7,
        },
        {
          d: 'M4 13.5c2-1.6 4-1.6 6 0s4 1.6 6 0 3.2-1.2 4-.4',
          stroke: color,
          fill: 'none',
          strokeWidth: 1.7,
        },
        { d: 'M4 18.5c2-1.6 4-1.6 6 0s4 1.6 6 0', stroke: color, fill: 'none', strokeWidth: 1.7 },
      );
      break;
    case 'pressure':
      circles.push({ cx: 12, cy: 12, r: 8.5, stroke: color, fill: 'none', strokeWidth: 1.7 });
      lines.push({ x1: 12, y1: 12, x2: 15.8, y2: 8.4, stroke: color, strokeWidth: 1.9 });
      circles.push({ cx: 12, cy: 12, r: 1.5, fill: color, stroke: 'none' });
      break;
    case 'aqi':
      circles.push(
        { cx: 7.5, cy: 9.5, r: 1.6, fill: color, stroke: 'none' },
        { cx: 13.5, cy: 7.2, r: 1.9, fill: color, stroke: 'none' },
        { cx: 17.2, cy: 12.6, r: 1.4, fill: color, stroke: 'none' },
        { cx: 10.6, cy: 15.6, r: 2.1, fill: color, stroke: 'none' },
        { cx: 16.2, cy: 17.6, r: 1.3, fill: color, stroke: 'none' },
      );
      break;
    case 'moon':
      paths.push({
        d: 'M15 4.6a7.4 7.4 0 1 0 4.2 13 6 6 0 0 1-4.2-13Z',
        fill: color,
        stroke: 'none',
      });
      break;
    case 'chart':
      paths.push({
        d: 'M4 18V6M4 18h16M7.5 14.5l3.5-4 3 2.5 4.5-5.5',
        stroke: color,
        fill: 'none',
        strokeWidth: 1.8,
      });
      break;
    case 'map':
      paths.push({
        d: 'M3.5 6.5 9 4.5l6 2 5.5-2v13L15 19.5l-6-2-5.5 2v-13Z',
        stroke: color,
        fill: 'none',
        strokeWidth: 1.7,
      });
      lines.push(
        { x1: 9, y1: 4.5, x2: 9, y2: 17.5, stroke: color, strokeWidth: 1.4 },
        { x1: 15, y1: 6.5, x2: 15, y2: 19.5, stroke: color, strokeWidth: 1.4 },
      );
      break;
    case 'alert':
      paths.push({
        d: 'M12 3.8 20.4 19a1 1 0 0 1-.88 1.5H4.48A1 1 0 0 1 3.6 19L12 3.8Z',
        stroke: color,
        fill: 'none',
        strokeWidth: 1.8,
      });
      lines.push({ x1: 12, y1: 9.4, x2: 12, y2: 14.2, stroke: color, strokeWidth: 1.8 });
      circles.push({ cx: 12, cy: 17.2, r: 1, fill: color, stroke: 'none' });
      break;
    case 'calendar':
      paths.push({
        d: 'M5 6.5h14a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 19 20.5H5A1.5 1.5 0 0 1 3.5 19V8A1.5 1.5 0 0 1 5 6.5Z',
        stroke: color,
        fill: 'none',
        strokeWidth: 1.7,
      });
      lines.push(
        { x1: 3.5, y1: 10.5, x2: 20.5, y2: 10.5, stroke: color, strokeWidth: 1.5 },
        { x1: 8, y1: 4, x2: 8, y2: 7.2, stroke: color, strokeWidth: 1.7 },
        { x1: 16, y1: 4, x2: 16, y2: 7.2, stroke: color, strokeWidth: 1.7 },
      );
      break;
    case 'conditions':
      circles.push({ cx: 15.6, cy: 8.6, r: 3.2, fill: color, stroke: 'none' });
      paths.push({ d: CLOUD_SMALL, fill: color, stroke: 'none' });
      break;
  }

  return (
    <VectorGraphic
      viewWidth={24}
      viewHeight={24}
      width={size}
      height={size}
      preserveColors
      strokeLinecap="round"
      strokeLinejoin="round"
      paths={paths.length > 0 ? paths : undefined}
      circles={circles.length > 0 ? circles : undefined}
      lines={lines.length > 0 ? lines : undefined}
      ariaHidden
    />
  );
}

/** Responsive full-width solar horizon arc canvas for the Sunrise / Sunset card. */
export function SolarArcCanvas({
  sunriseHour,
  sunsetHour,
  currentHour,
  isDaylight,
  height = 64,
}: {
  readonly sunriseHour: number;
  readonly sunsetHour: number;
  readonly currentHour: number;
  readonly isDaylight: boolean;
  readonly height?: number;
}): React.ReactElement {
  const [width, setWidth] = React.useState(210);
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D, dim: { readonly width: number; readonly height: number }) => {
      drawSolarArc(ctx, dim.width, dim.height, sunriseHour, sunsetHour, currentHour, isDaylight);
    },
    [currentHour, isDaylight, sunriseHour, sunsetHour],
  );
  return (
    <Box
      ariaHidden
      onLayout={(m) => {
        const w = Math.max(80, Math.round(m.width));
        setWidth((prev) => (Math.abs(prev - w) < 2 ? prev : w));
      }}
      style={{ layout: { width: pct(100), height: px(height), overflow: 'hidden' } }}
    >
      <Canvas width={width} height={height} onDraw={draw} />
    </Box>
  );
}
