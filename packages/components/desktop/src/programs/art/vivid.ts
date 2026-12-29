/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { IconColors, IconPaint, LayeredIcon } from '@kgx/icons';

/** So much further from gray our icons are than the palette, which is also for quiet places. */
const VIVID = 1.24;

/** The same colour further away from the gray that is as bright. Gray stays as it is. */
export function vividHex(color: string): string {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) =>
    Number.parseInt(color.slice(at, at + 2), 16),
  );
  const gray = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return `#${[red, green, blue]
    .map((part) => Math.round(Math.min(255, Math.max(0, gray + (part - gray) * VIVID))))
    .map((part) => part.toString(16).padStart(2, '0'))
    .join('')}`;
}

const paint = (one: IconPaint): IconPaint =>
  typeof one === 'string' ? vividHex(one) : [vividHex(one[0]), vividHex(one[1])];
const colors = <Colors extends Pick<IconColors, 'light' | 'dark'>>(of: Colors): Colors => ({
  ...of,
  light: paint(of.light),
  ...(of.dark === undefined ? {} : { dark: paint(of.dark) }),
});

/** An icon with fuller colours. Clear and tinted icons have none, and stay the same. */
export const vivid = (icon: LayeredIcon): LayeredIcon => ({
  ...icon,
  ground: colors(icon.ground),
  groups: icon.groups.map((group) => ({ ...group, layers: group.layers.map(colors) })),
});
