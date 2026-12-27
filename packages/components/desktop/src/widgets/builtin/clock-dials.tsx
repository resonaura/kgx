/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { turnOf, useClock } from '@kgx/shell';
import { Box, Canvas, Text, useKgxUi, VectorGraphic } from '@kgx/ui';
import type { MoonInfo } from '../../programs/weather/astro.js';
import { MoonDisc } from '../../programs/weather/moon.js';
import { resolveDialSpec } from './clock-faces.js';
import { SweepingVectorHand } from './clock-hands.js';
import { drawClockDialCanvas } from './clock-textures.js';
import type { ClockFaceId, ZoneClockState } from './clock-types.js';

export { CLOCK_FACES } from './clock-types.js';
export type { ClockFaceId, ZoneClockState } from './clock-types.js';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const LUNAR_SILVER_TINT = {
  lit: [232, 238, 248] as const,
  strength: 0.14,
  rim: [244, 248, 255] as const,
  shadow: [10, 16, 32] as const,
  shadowOpacity: 0.86,
};

function liveZoneWallMs(timezone: string): number {
  const now = new Date();
  const ms = now.getMilliseconds();
  if (timezone === 'local') {
    return now.getHours() * HOUR + now.getMinutes() * MINUTE + now.getSeconds() * SECOND + ms;
  }
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: timezone,
    }).formatToParts(now);
    const read = (type: string): number =>
      Number.parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10) || 0;
    return (read('hour') % 24) * HOUR + read('minute') * MINUTE + read('second') * SECOND + ms;
  } catch {
    return now.getHours() * HOUR + now.getMinutes() * MINUTE + now.getSeconds() * SECOND + ms;
  }
}

/**
 * Renders one modern squircle or circular horological clock dial with retina canvas textures,
 * optional photorealistic astronomical lunar phase complication, and GPU-sweeping vector hands.
 */
export function ClockDial({
  face,
  timezone,
  time,
  moon,
  size,
  showSeconds,
  compact,
  code,
  digital,
  dark,
  mono,
}: {
  readonly face: ClockFaceId;
  readonly timezone: string;
  readonly time: ZoneClockState;
  readonly moon: MoonInfo;
  readonly size: number;
  readonly showSeconds: boolean;
  readonly compact: boolean;
  readonly code?: string;
  readonly digital?: string;
  readonly dark: boolean;
  readonly mono: boolean;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const still = viewport.reducedMotion;
  const tickedNow = useClock(still);

  const spec = React.useMemo(
    () =>
      resolveDialSpec(face, {
        isDay: time.isDay,
        hour: time.hour,
        dark,
        mono,
        compact,
      }),
    [face, time.isDay, time.hour, dark, mono, compact],
  );

  const drawFace = React.useCallback(
    (ctx: CanvasRenderingContext2D, dim: { readonly width: number; readonly height: number }) => {
      const s = Math.min(dim.width, dim.height) || size;
      drawClockDialCanvas(ctx, s, {
        face,
        spec,
        dayOfMonth: time.dayOfMonth,
        ...(code ? { code } : {}),
        ...(digital ? { digital } : {}),
        compact,
        mono,
      });
    },
    [face, spec, time.dayOfMonth, code, digital, compact, mono, size],
  );

  const [epoch, setEpoch] = React.useState(0);
  React.useEffect(() => {
    if (still) return undefined;
    let baseline = Date.now() - performance.now();
    const timer = setInterval(() => {
      const drift = Math.abs(Date.now() - performance.now() - baseline);
      if (drift > 350) {
        baseline = Date.now() - performance.now();
        setEpoch((n) => n + 1);
      }
    }, 2_000);
    return () => clearInterval(timer);
  }, [still]);

  const effectiveWallMs = still
    ? (time.hour * HOUR + time.minute * MINUTE + tickedNow.getSeconds() * SECOND) % (24 * HOUR)
    : liveZoneWallMs(timezone);

  const hourStart = turnOf(effectiveWallMs, 12 * HOUR);
  const minStart = turnOf(effectiveWallMs, HOUR);
  const secStart = turnOf(effectiveWallMs, MINUTE);
  const handKey = `${timezone}:${face}:${epoch}`;

  const isSquircle = spec.shape === 'squircle';
  const radius = isSquircle ? (compact ? Math.round(size * 0.24) : 24) : size / 2;

  // Lunar disc sizes: subtle horizon aperture at 6 o'clock (`lunar`) vs hero moon (`observatory`).
  const lunarApertureSize = Math.round(size * 0.295);
  const heroMoonSize = Math.round(size * (compact ? 0.48 : 0.5));
  const handSize = size;

  return (
    <Box
      dataKind="clock-dial"
      dataAttrs={{
        'data-clock-face': face,
        'data-clock-shape': spec.shape,
      }}
      style={{
        layout: {
          position: 'relative',
          width: px(size),
          height: px(size),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          overflow: 'hidden',
        },
        corners: isSquircle ? corners(radius, 'superellipse', 1.6) : corners(radius, 'round'),
        ...(mono && !isSquircle
          ? { border: { width: 1, style: 'solid', color: colorToken('textPrimary', 0.16) } }
          : {}),
      }}
    >
      <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
        <Canvas width={size} height={size} onDraw={drawFace} aria-label={`${face} clock dial`} />
      </Box>

      {/* Hero photorealistic 3D Moon centered in Observatory Moon */}
      {spec.complication === 'observatory-moon' && (
        <Box
          dataKind="clock-observatory-moon"
          style={{
            layout: {
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            pointerEvents: 'none',
          }}
        >
          <MoonDisc
            phase={moon.phase}
            size={heroMoonSize}
            scene="clear-night"
            rotationDeg={moon.rotationDeg}
            tint={LUNAR_SILVER_TINT}
          />
        </Box>
      )}

      {/* Recessed precision lunar aperture at 6 o'clock on Lunar Horizon */}
      {spec.complication === 'lunar-aperture' && !compact && (
        <Box
          dataKind="clock-lunar-aperture"
          style={{
            layout: {
              position: 'absolute',
              inset: {
                bottom: px(Math.round(size * 0.115)),
                left: px(Math.round((size - lunarApertureSize - 4) / 2)),
              },
              width: px(lunarApertureSize + 4),
              height: px(lunarApertureSize + 4),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners((lunarApertureSize + 4) / 2, 'round'),
            border: {
              width: 1,
              style: 'solid',
              color: mono ? colorToken('textPrimary', 0.24) : rgba(206, 222, 248, 0.24),
            },
            material: new SolidMaterial(mono ? rgba(0, 0, 0, 0.16) : rgba(5, 8, 18, 0.72)),
            pointerEvents: 'none',
          }}
        >
          <MoonDisc
            phase={moon.phase}
            size={lunarApertureSize}
            scene="clear-night"
            rotationDeg={moon.rotationDeg}
            tint={LUNAR_SILVER_TINT}
          />
        </Box>
      )}

      {!compact && spec.complication === 'observatory-moon' && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { bottom: px(Math.round(size * 0.105)), left: px(0), right: px(0) },
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            pointerEvents: 'none',
          }}
        >
          <Text
            size={8.5}
            weight={600}
            style={{ typography: { color: spec.mutedInk, tabularNums: true } }}
          >
            {`${moon.illumination}% · ${Math.round(moon.ageDays)}d`}
          </Text>
        </Box>
      )}

      {/* Razor-sharp GPU-animated vector hands */}
      <SweepingVectorHand
        key={`h:${handKey}`}
        role="hour"
        style={spec.handStyle}
        palette={spec.hands}
        size={handSize}
        compact={compact}
        startAngle={hourStart}
        periodMs={12 * HOUR}
        reducedMotion={still}
      />
      <SweepingVectorHand
        key={`m:${handKey}`}
        role="minute"
        style={spec.handStyle}
        palette={spec.hands}
        size={handSize}
        compact={compact}
        startAngle={minStart}
        periodMs={HOUR}
        reducedMotion={still}
      />
      {showSeconds && (
        <SweepingVectorHand
          key={`s:${handKey}`}
          role="second"
          style={spec.handStyle}
          palette={spec.hands}
          size={handSize}
          compact={compact}
          startAngle={secStart}
          periodMs={MINUTE}
          reducedMotion={still}
        />
      )}

      {/* Vector center pinion cap locked to the exact (100, 100) hand rotation origin */}
      <Box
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
          width={handSize}
          height={handSize}
          preserveColors
          circles={[
            {
              cx: 100,
              cy: 100,
              r: compact ? 7.2 : 5.4,
              fill: showSeconds ? spec.hands.capOuter : spec.hands.light,
              stroke: 'none',
            },
            {
              cx: 100,
              cy: 100,
              r: compact ? 3.2 : 2.3,
              fill: spec.hands.capInner,
              stroke: 'none',
            },
          ]}
        />
      </Box>
    </Box>
  );
}
