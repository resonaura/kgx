/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { ColorValue } from '@kgx/ir';
import { KgxIcon } from '@kgx/ui';
import type { DeviceKind } from './panel/types.js';
import { Layers } from './symbols.js';

const line = (path: string): string =>
  `<path d="${path}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`;
const box = (x: number, y: number, width: number, height: number, radius: number): string =>
  line(
    `M${x + radius} ${y}h${width - 2 * radius}a${radius} ${radius} 0 0 1 ${radius} ${radius}v${height - 2 * radius}a${radius} ${radius} 0 0 1-${radius} ${radius}h-${width - 2 * radius}a${radius} ${radius} 0 0 1-${radius}-${radius}v-${height - 2 * radius}a${radius} ${radius} 0 0 1 ${radius}-${radius}Z`,
  );
const dot = (x: number, y: number, radius = 1.1): string =>
  `<circle cx="${x}" cy="${y}" r="${radius}" fill="currentColor"/>`;

const HEADPHONES =
  line('M4 15.5V12a8 8 0 0 1 16 0v3.5') +
  box(3.4, 13.4, 4, 6.8, 1.6) +
  box(16.6, 13.4, 4, 6.8, 1.6);

/** Plain drawings of what a thing is, and not of one that somebody makes. */
const DRAWINGS: Readonly<Record<Exclude<DeviceKind, 'other'>, string>> = {
  audio: HEADPHONES,
  headphones: HEADPHONES,
  earbuds: [
    line('M9.6 9.4v8.8a1.3 1.3 0 0 1-2.6 0V11a3.3 3.3 0 1 1 2.6-1.6'),
    line('M14.4 9.4v8.8a1.3 1.3 0 0 0 2.6 0V11a3.3 3.3 0 1 0-2.6-1.6'),
  ].join(''),
  speaker:
    box(6, 3, 12, 18, 3) + line('M8.8 14.5a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0') + dot(12, 7.2),
  keyboard:
    box(2.5, 6, 19, 12, 2.6) +
    [6.4, 10.1, 13.8, 17.5].map((x) => dot(x, 10, 0.95)).join('') +
    line('M8.5 14.2h7'),
  mouse: box(7, 3, 10, 18, 4.9) + line('M12 6.8v3.2'),
  trackpad: box(3, 5, 18, 14, 2.6) + line('M3.2 15h17.6'),
  gamepad: [
    line(
      'M7.5 6.8h9a5 5 0 0 1 4.8 3.7l1 4.2a2.6 2.6 0 0 1-4.4 2.4L15.6 15H8.4l-2.3 2.1a2.6 2.6 0 0 1-4.4-2.4l1-4.2a5 5 0 0 1 4.8-3.7Z',
    ),
    line('M8 9.3v3M6.5 10.8h3'),
    dot(15.2, 11.9),
    dot(17.1, 9.9),
  ].join(''),
  phone: box(7, 2.5, 10, 19, 2.6) + line('M10.7 18.6h2.6'),
  computer: box(4, 4.5, 16, 11.5, 2) + line('M2.4 19.3h19.2'),
  watch: box(6.5, 6.5, 11, 11, 3.2) + line('M9 6.4L9.6 3h4.8L15 6.4M9 17.6L9.6 21h4.8L15 17.6'),
};

export function DeviceIcon({
  kind = 'other',
  size = 16,
  color,
}: {
  readonly kind?: DeviceKind;
  readonly size?: number;
  readonly color?: ColorValue;
}): React.ReactElement {
  if (kind === 'other') return <KgxIcon name="bluetooth" size={size} color={color} />;
  return (
    <Layers
      kind="device"
      width={24}
      height={24}
      size={size}
      color={color}
      layers={[{ id: kind, body: DRAWINGS[kind], opacity: 1 }]}
    />
  );
}
