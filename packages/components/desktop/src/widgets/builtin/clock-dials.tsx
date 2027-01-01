/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { turnOf, useClock, useClockEpoch } from '@kgx/shell';
import { Box, Canvas, Text, useKgxUi, VectorGraphic } from '@kgx/ui';
import type { MoonInfo } from '../../programs/weather/astro.js';
import { MoonDisc } from '../../programs/weather/moon.js';
import { useWidgetCovered, useWindowVisible } from '../../view/occlusion.js';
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

import { useSystemTimeLocale, offsetMs } from '../../locale/system.js';
import { zoneOffset } from '../../locale/zones.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';
const DialHands = React.memo(function DialHands({
  face,
  timezone,
  time,
  spec,
  size,
  compact,
  showSeconds,
  still,
}: {
  readonly face: ClockFaceId;
  readonly timezone: string;
  readonly time: ZoneClockState;
  readonly spec: ReturnType<typeof resolveDialSpec>;
  readonly size: number;
  readonly compact: boolean;
  readonly showSeconds: boolean;
  readonly still: boolean;
}): React.ReactElement {
  const epoch = useClockEpoch(!still);
  const system = useSystemTimeLocale();
  const now = Date.now() + offsetMs(system);
  const delta = zoneOffset(now, timezone === 'local' ? system.timeZone : timezone);
  const wallMs = still
    ? (time.hour * HOUR + time.minute * MINUTE + time.second * SECOND) % (24 * HOUR)
    : (now + delta) % (24 * HOUR);
  const hourStart = turnOf(wallMs, 12 * HOUR);
  const minStart = turnOf(wallMs, HOUR);
  const secStart = turnOf(wallMs, MINUTE);
  const handKey = `${timezone}:${face}:${epoch}:${delta}:${offsetMs(system)}`;
  return (
    <>
      <SweepingVectorHand
        role="hour"
        style={spec.handStyle}
        palette={spec.hands}
        size={size}
        compact={compact}
        startAngle={hourStart}
        periodMs={12 * HOUR}
        reducedMotion
      />
      <SweepingVectorHand
        role="minute"
        style={spec.handStyle}
        palette={spec.hands}
        size={size}
        compact={compact}
        startAngle={minStart}
        periodMs={HOUR}
        reducedMotion
      />
      {showSeconds && (
        <SweepingVectorHand
          key={`s:${handKey}:${size}`}
          role="second"
          style={spec.handStyle}
          palette={spec.hands}
          size={size}
          compact={compact}
          startAngle={secStart}
          periodMs={MINUTE}
          reducedMotion={still}
        />
      )}
    </>
  );
});

const SteppedDialHands = React.memo(function SteppedDialHands(
  props: Omit<React.ComponentProps<typeof DialHands>, 'still'>,
): React.ReactElement {
  const tickedNow = useClock(true);
  const syncedTime = React.useMemo(
    () => ({ ...props.time, second: tickedNow.getSeconds() }),
    [props.time, tickedNow],
  );
  return <DialHands {...props} time={syncedTime} still />;
});

/**
 * Renders one modern squircle or circular horological clock dial with retina canvas textures,
 * optional photorealistic astronomical lunar phase complication, and GPU-sweeping vector hands.
 */
export const ClockDial = React.memo(function ClockDial({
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
  const localize = useLocalize();
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const visible = useWindowVisible();
  const covered = useWidgetCovered();
  const still = viewport.reducedMotion || !visible || covered;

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

  const isSquircle = spec.shape === 'squircle';
  const radius = isSquircle ? (compact ? Math.round(size * 0.24) : 24) : size / 2;

  // Lunar disc sizes: subtle horizon aperture at 6 o'clock (`lunar`) vs hero moon (`observatory`).
  const lunarApertureSize = Math.round(size * 0.295);
  const heroMoonSize = Math.round(size * (compact ? 0.48 : 0.5));
  const handSize = size;

  const dialShape = isSquircle ? corners(radius, 'superellipse', 1.6) : corners(radius, 'round');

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
        },
        corners: dialShape,
        ...(mono && !isSquircle
          ? { border: { width: 1, style: 'solid', color: colorToken('textPrimary', 0.16) } }
          : {}),
      }}
    >
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: insets(0),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          corners: dialShape,
          pointerEvents: 'none',
        }}
      >
        <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
          <Canvas
            width={size}
            height={size}
            onDraw={drawFace}
            aria-label={t('Clock dial: {name}', { name: localize(face) })}
          />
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
      </Box>

      {/* Razor-sharp GPU-animated vector hands */}
      {!visible ? (
        <DialHands
          face={face}
          timezone={timezone}
          time={time}
          spec={spec}
          size={handSize}
          compact={compact}
          showSeconds={showSeconds}
          still
        />
      ) : still ? (
        <SteppedDialHands
          face={face}
          timezone={timezone}
          time={time}
          spec={spec}
          size={handSize}
          compact={compact}
          showSeconds={showSeconds}
        />
      ) : (
        <DialHands
          face={face}
          timezone={timezone}
          time={time}
          spec={spec}
          size={handSize}
          compact={compact}
          showSeconds={showSeconds}
          still={false}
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
});
