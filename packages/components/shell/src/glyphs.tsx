/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { colorToken, insets, px } from '@kgx/ir';
import { Box, KgxIcon, useKgxUi, VectorGraphic, type SemanticIconName } from '@kgx/ui';

/** How strong a signal of 0 to 100 is, in the steps that icon packs draw. */
export const signalIcon = (strength: number): SemanticIconName =>
  strength < 35 ? 'wifi-low' : strength < 65 ? 'wifi-medium' : 'wifi';

export const volumeIcon = (level: number): SemanticIconName =>
  level <= 0 ? 'volume-x' : level < 50 ? 'volume-1' : 'volume-2';

/** The signal of a network, drawn by the icon pack that the person chose. */
export function WifiIcon({
  strength = 100,
  off = false,
  size = 16,
}: {
  readonly strength?: number;
  readonly off?: boolean;
  readonly size?: number;
}): React.ReactElement {
  return <KgxIcon name={off ? 'wifi-off' : signalIcon(strength)} size={size} />;
}

export function VolumeIcon({
  level,
  size = 16,
}: {
  readonly level: number;
  readonly size?: number;
}): React.ReactElement {
  return <KgxIcon name={volumeIcon(level)} size={size} />;
}

// The battery of Haus, by the same author: its shapes, colours and proportions.
const BATTERY_BODY_PATH =
  'M17.865 0c1.1017 0 1.6525 0 2.1071.1091a3.95 3.95 0 0 1 2.9188 2.9188C23 3.4825 23 4.0333 23 5.135v1.73c0 1.1017 0 1.6525-.1091 2.1071a3.95 3.95 0 0 1-2.9188 2.9188C19.5175 12 18.9667 12 17.865 12H5.135c-1.1017 0-1.6525 0-2.1071-.1091A3.95 3.95 0 0 1 .1091 8.9721C0 8.5175 0 7.9667 0 6.865v-1.73c0-1.1017 0-1.6525.1091-2.1071A3.95 3.95 0 0 1 3.0279.1091C3.4825 0 4.0333 0 5.135 0Z';
const BATTERY_TERMINAL_PATH = 'M24 5.5a2 2 0 0 1 0 4Z';
const BATTERY_BOLT_PATH =
  'M13.23.87c.35-.43.99-.16.81.36l-1.65 4.72h3.45c.46 0 .67.53.37.88l-6.13 7.29c-.36.43-.99.16-.81-.36l1.66-4.71H7.47c-.47 0-.67-.53-.37-.88Z';

export interface BatteryIconProps {
  /** 0 to 100. */
  readonly level: number;
  /** Shows the bolt: the battery charges, or the computer is on the mains. */
  readonly charging?: boolean;
  /** Turns the charge fill yellow while Low Power mode is enabled. */
  readonly lowPower?: boolean;
  readonly size?: number;
}

/** A battery full to its level: yellow in Low Power mode, red when low. */
export function BatteryIcon({
  level,
  charging = false,
  lowPower = false,
  size = 15,
}: BatteryIconProps): React.ReactElement {
  const { theme } = useKgxUi();
  const id = React.useId().replaceAll(':', '');
  const part = Math.max(0, Math.min(100, level)) / 100;
  const base = resolveColorToCss(colorToken('textPrimary'), theme, false);
  const fill = lowPower
    ? resolveColorToCss(colorToken('hueYellow'), theme, false)
    : level <= 20
      ? resolveColorToCss(colorToken('critical'), theme, false)
      : base;
  const width = Number(((size * 26) / 15).toFixed(2));
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 15" width="${width}" height="${size}">`;
  const mask = charging
    ? `<mask id="${id}-charge" x="0" y="0" width="26" height="15" maskUnits="userSpaceOnUse"><rect width="26" height="15" fill="#fff"/><path d="${BATTERY_BOLT_PATH}" fill="#000" stroke="#000" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/></mask>`
    : '';
  const group = charging ? `<g mask="url(#${id}-charge)">` : '<g>';
  const bolt = charging ? `<path d="${BATTERY_BOLT_PATH}" fill="currentColor"/>` : '';
  const shell = `${open}${mask}${group}<g transform="translate(0 1.5)"><path d="${BATTERY_BODY_PATH}" fill="currentColor" fill-opacity="0.48"/></g><path d="${BATTERY_TERMINAL_PATH}" fill="currentColor" fill-opacity="0.48"/></g>${bolt}</svg>`;
  const full = `${open}<defs><clipPath id="${id}-level"><path d="${BATTERY_BODY_PATH}"/></clipPath>${mask}</defs>${group}<g transform="translate(0 1.5)"><rect x="0" y="0" width="${Number((23 * part).toFixed(2))}" height="12" fill="currentColor" clip-path="url(#${id}-level)"/></g></g></svg>`;
  const layer = (markup: string, color: string): React.ReactElement => (
    <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
      <VectorGraphic
        viewWidth={26}
        viewHeight={15}
        width={width}
        height={size}
        stroke={color}
        rawSvgMarkup={markup}
        ariaHidden
      />
    </Box>
  );
  return (
    <Box
      ariaHidden
      dataKind="battery"
      style={{
        layout: { position: 'relative', width: px(width), height: px(size), flexShrink: 0 },
        pointerEvents: 'none',
      }}
    >
      {layer(shell, base)}
      {part > 0 && layer(full, fill)}
    </Box>
  );
}

/** The owner's logo, in the colour of the text around it. */
export function YuzuLogo({
  size = 16,
  color = 'currentColor',
}: {
  readonly size?: number;
  /** A CSS color. Without one the logo has the color of the text around it. */
  readonly color?: string;
}) {
  return (
    <VectorGraphic
      viewWidth={1024}
      viewHeight={1024}
      width={size}
      height={size}
      fill={color}
      circles={[{ cx: 512.0, cy: 631.06, r: 392.95, fill: color }]}
      paths={[
        {
          d: 'M512.00 180.74C526.63 122.84 569.00 67.35 631.86 32.65C694.72 -2.04 764.27 -8.32 821.05 10.17C806.43 68.06 764.05 123.56 701.19 158.26C638.33 192.95 568.79 199.22 512.00 180.74Z',
          fill: color,
        },
      ]}
    />
  );
}
