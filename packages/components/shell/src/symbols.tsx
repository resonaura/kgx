/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { insets, px, type ColorValue } from '@kgx/ir';
import { Box, useKgxUi, VectorGraphic } from '@kgx/ui';

/** What a wave or a bar shows while it is not reached: seen, but not counted. */
export const RESTING = 0.26;

const n = (value: number): string => String(Number(value.toFixed(3)));

/** The point of a circle that lies `angle` degrees from straight up, to the right. */
function around(cx: number, cy: number, radius: number, angle: number): string {
  const turn = (angle * Math.PI) / 180;
  return `${n(cx + radius * Math.sin(turn))} ${n(cy - radius * Math.cos(turn))}`;
}
/** A part of a circle, clockwise from one angle to another. */
const arc = (cx: number, cy: number, radius: number, from: number, to: number): string =>
  `M${around(cx, cy, radius, from)}A${n(radius)} ${n(radius)} 0 0 1 ${around(cx, cy, radius, to)}`;

interface Layer {
  readonly id: string;
  readonly body: string;
  readonly opacity: number;
  /** How far it stands aside, in units of the drawing. */
  readonly x?: number;
}

/** Layers of one drawing, each of which comes, goes and moves by itself. */
export function Layers({
  kind,
  width,
  height,
  size,
  color,
  layers,
}: {
  readonly kind: string;
  readonly width: number;
  readonly height: number;
  readonly size: number;
  readonly color?: ColorValue;
  readonly layers: readonly Layer[];
}): React.ReactElement {
  const { theme, viewport } = useKgxUi();
  const still = viewport.reducedMotion;
  const ink = color === undefined ? 'currentColor' : resolveColorToCss(color, theme, false);
  const unit = size / height;
  const wide = Number((width * unit).toFixed(2));
  return (
    <Box
      ariaHidden
      dataKind={kind}
      style={{
        layout: { position: 'relative', width: px(wide), height: px(size), flexShrink: 0 },
        ...(color ? { typography: { color } } : {}),
        pointerEvents: 'none',
      }}
    >
      {layers.map(({ id, body, opacity, x = 0 }) => (
        <Box
          key={id}
          dataKind={`${kind}-${id}`}
          motion={{
            initial: false,
            animate: { opacity, x: x * unit },
            durationMs: still ? 0 : 160,
          }}
          style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}
        >
          <VectorGraphic
            viewWidth={width}
            viewHeight={height}
            width={wide}
            height={size}
            stroke={ink}
            rawSvgMarkup={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${wide}" height="${size}">${body}</svg>`}
            ariaHidden
          />
        </Box>
      ))}
    </Box>
  );
}

/** Filled, with its corners rounded by a thin outline of the same colour. */
const solid = (path: string, soft: number): string =>
  `<path d="${path}" fill="currentColor" stroke="currentColor" stroke-width="${soft}" stroke-linejoin="round"/>`;
/** The drawing with a gap along the slash, so that the slash stands apart from it. */
const parted = (id: string, body: string, slash: string, width: number, height: number): string =>
  `<defs><mask id="${id}" x="0" y="0" width="${width}" height="${height}" maskUnits="userSpaceOnUse"><rect width="${width}" height="${height}" fill="#fff"/><path d="${slash}" fill="none" stroke="#000" stroke-width="3.7" stroke-linecap="round"/></mask></defs><g mask="url(#${id})">${body}</g>`;
const line = (path: string, weight: number): string =>
  `<path d="${path}" fill="none" stroke="currentColor" stroke-width="${weight}" stroke-linecap="round"/>`;

const FAN = { width: 24, height: 18, x: 12, y: 17 };
/** A drop at the middle, and two thin arcs with round ends above it. */
const FAN_BARS = [
  solid(`${arc(FAN.x, FAN.y - 0.7, 3.1, -41, 41)}L${FAN.x} ${n(FAN.y - 0.7)}Z`, 2.1),
  line(arc(FAN.x, FAN.y, 8.8, -39.5, 39.5), 3),
  line(arc(FAN.x, FAN.y, 14.5, -42.5, 42.5), 3),
];
const FAN_SLASH = 'M4.6 1.6 19.4 16.4';

/** How many of the three bars a signal of 0 to 100 fills. */
export const signalBars = (strength: number): 0 | 1 | 2 | 3 =>
  strength <= 0 ? 0 : strength < 35 ? 1 : strength < 65 ? 2 : 3;

/** The signal of a network: the bars it does not reach stay as shadows of themselves. */
export function WifiIcon({
  strength = 100,
  off = false,
  size = 16,
  color,
}: {
  readonly strength?: number;
  readonly off?: boolean;
  readonly size?: number;
  /** Without one, the colour of the text around it. */
  readonly color?: ColorValue;
}): React.ReactElement {
  const id = React.useId().replaceAll(':', '');
  const bars = signalBars(strength);
  return (
    <Layers
      kind="wifi"
      width={FAN.width}
      height={FAN.height}
      size={Number((size * 0.82).toFixed(2))}
      color={color}
      layers={[
        ...FAN_BARS.map((body, index) => ({
          id: `bar-${index + 1}`,
          body,
          opacity: off ? 0 : index < bars ? 1 : RESTING,
        })),
        {
          id: 'off',
          body:
            parted(`${id}-wifi`, FAN_BARS.join(''), FAN_SLASH, FAN.width, FAN.height) +
            line(FAN_SLASH, 1.4),
          opacity: off ? 1 : 0,
        },
      ]}
    />
  );
}

const SPEAKER = { width: 25, height: 18 };
const SPEAKER_BODY = solid('M2.4 6.5H5.3L9.3 2.8V15.2L5.3 11.5H2.4Z', 2.2);
/** Waves around the mouth of the speaker, each a little further and longer than the one before. */
const WAVES = [
  [4, 50],
  [7.9, 45],
  [11.9, 41],
].map(([radius = 0, half = 0]) => line(arc(10.9, 9, radius, 90 - half, 90 + half), 1.45));
const SPEAKER_SLASH = 'M4.9 1.3 20.3 16.7';
/** From its place beside the waves to the middle, when there are none. */
const ASIDE = 6.8;

/** How full each of the three waves is: they fill one after another as the volume grows. */
export const waveLevels = (level: number): readonly [number, number, number] => {
  const at = (index: number): number => {
    const part = Math.max(0, Math.min(1, (level / 100) * 3 - index));
    return Number((RESTING + (1 - RESTING) * part).toFixed(4));
  };
  return [at(0), at(1), at(2)];
};

/** The volume: the waves fill as it grows, and without sound the speaker is struck out. */
export function VolumeIcon({
  level,
  plain = false,
  size = 16,
  color,
}: {
  /** 0 to 100; 0 is silence. */
  readonly level: number;
  /** The speaker alone, as at the quiet end of a slider. */
  readonly plain?: boolean;
  readonly size?: number;
  readonly color?: ColorValue;
}): React.ReactElement {
  const id = React.useId().replaceAll(':', '');
  const silent = !plain && !(level > 0);
  const waves = waveLevels(level);
  return (
    <Layers
      kind="volume"
      width={SPEAKER.width}
      height={SPEAKER.height}
      size={Number((size * 0.88).toFixed(2))}
      color={color}
      layers={[
        { id: 'body', body: SPEAKER_BODY, opacity: silent ? 0 : 1, x: silent || plain ? ASIDE : 0 },
        ...WAVES.map((body, index) => ({
          id: `wave-${index + 1}`,
          body,
          opacity: silent || plain ? 0 : (waves[index] ?? RESTING),
          x: silent ? ASIDE / 2 : 0,
        })),
        {
          id: 'off',
          body:
            parted(
              `${id}-volume`,
              `<g transform="translate(${ASIDE} 0)">${SPEAKER_BODY}</g>`,
              SPEAKER_SLASH,
              SPEAKER.width,
              SPEAKER.height,
            ) + line(SPEAKER_SLASH, 1.45),
          opacity: silent ? 1 : 0,
          x: silent ? 0 : -ASIDE,
        },
      ]}
    />
  );
}

const LOCK =
  solid(
    'M3 9.4A1.4 1.4 0 0 1 4.4 8H11.6A1.4 1.4 0 0 1 13 9.4V15.1A1.4 1.4 0 0 1 11.6 16.5H4.4A1.4 1.4 0 0 1 3 15.1Z',
    1,
  ) + line('M4.9 8.2V5.1A3.1 3.1 0 0 1 11.1 5.1V8.2', 1.6);

/** A closed lock: the network asks for a password. */
export function LockIcon({
  size = 13,
  color,
}: {
  readonly size?: number;
  readonly color?: ColorValue;
}): React.ReactElement {
  return (
    <Layers
      kind="lock"
      width={16}
      height={18}
      size={size}
      color={color}
      layers={[{ id: 'body', body: LOCK, opacity: 1 }]}
    />
  );
}

const CHEVRON = 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="miter"';
const CABLE = [
  `<path d="M6.9 1.2 1.6 6.5 6.9 11.8" ${CHEVRON}/>`,
  `<path d="M17.1 1.2 22.4 6.5 17.1 11.8" ${CHEVRON}/>`,
  ...[7.6, 12, 16.4].map((x) => `<circle cx="${x}" cy="6.5" r="1.55" fill="currentColor"/>`),
].join('');

const CONTROL_CENTER = [
  '<rect x="1.925" y="2.425" width="14.15" height="4.85" rx="2.425" fill="none" stroke="currentColor" stroke-width="1.35"/>',
  '<circle cx="4.35" cy="4.85" r="2.0" fill="currentColor"/>',
  '<path fill="currentColor" fill-rule="evenodd" d="M4.35 10.05H13.65A3.1 3.1 0 0 1 13.65 16.25H4.35A3.1 3.1 0 0 1 4.35 10.05ZM13.65 11.15A2.0 2.0 0 1 0 13.65 15.15A2.0 2.0 0 1 0 13.65 11.15Z"/>',
].join('');

/** macOS-style two-pill Control Center toggle switch glyph. */
export function ControlCenterIcon({
  size = 16,
  color,
}: {
  readonly size?: number;
  readonly color?: ColorValue;
}): React.ReactElement {
  return (
    <Layers
      kind="control-center"
      width={18}
      height={18}
      size={size}
      color={color}
      layers={[{ id: 'switches', body: CONTROL_CENTER, opacity: 1 }]}
    />
  );
}

/** A network by cable: a line of three dots between two arrows. */
export function EthernetIcon({
  size = 12,
  color,
}: {
  readonly size?: number;
  readonly color?: ColorValue;
}): React.ReactElement {
  return (
    <Layers
      kind="ethernet"
      width={24}
      height={13}
      size={size}
      color={color}
      layers={[{ id: 'line', body: CABLE, opacity: 1 }]}
    />
  );
}
