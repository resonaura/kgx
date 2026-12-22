/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box } from '../elements.js';
import { GlassRim } from '../glass-rim.js';
import { RemoteItem, useViewingUnit } from './item.js';
import { RemoteText } from './text.js';

export interface RemoteTileProps {
  readonly id?: string;
  readonly title: string;
  /** What it is doing now, in words: colour alone says nothing to many. */
  readonly detail?: string;
  /** Draws the icon at this size, in logical pixels and in this colour. */
  readonly icon?: (size: number, lit: boolean) => React.ReactNode;
  /** It is on, open or playing. */
  readonly active?: boolean;
  /** It is known to be out of date or out of reach. */
  readonly dimmed?: boolean;
  readonly disabled?: boolean;
  readonly preferred?: boolean;
  readonly width?: number;
  readonly onPress: () => void;
  readonly onHold?: () => void;
  readonly onFocus?: () => void;
}

/** A device, a scene or a room as a card to be read and pressed from a sofa. */
export function RemoteTile({
  id,
  title,
  detail,
  icon,
  active = false,
  dimmed = false,
  disabled,
  preferred,
  width = 162,
  onPress,
  onHold,
  onFocus,
}: RemoteTileProps): React.ReactElement {
  const unit = useViewingUnit();
  const ink = colorToken(active ? 'accentForeground' : 'textPrimary');
  const quiet = colorToken(active ? 'accentForeground' : 'textSecondary');
  const radius = 14;
  // What is on the card, and not the outline that says where the focus is.
  const faded = dimmed ? { opacity: 0.5 } : {};
  return (
    <RemoteItem
      id={id}
      ariaLabel={detail ? `${title}, ${detail}` : title}
      ariaPressed={active}
      disabled={disabled}
      preferred={preferred}
      radius={radius}
      onPress={onPress}
      onHold={onHold}
      onFocus={onFocus}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          justifyContent: 'between',
          alignItems: 'start',
          flexShrink: 0,
          width: px(width * unit),
          height: px(88 * unit),
          padding: insets(11 * unit, 12 * unit),
        },
        material: new SolidMaterial(colorToken(active ? 'accent' : 'card')),
      }}
    >
      {!active && <GlassRim preset="card" radiusPx={radius * unit} opacity={0.5} />}
      <Box style={faded}>{icon?.(22 * unit, active)}</Box>
      <Box style={{ ...faded, layout: { width: pct(100), minWidth: px(0) } }}>
        <RemoteText size={13} weight={600} color={ink}>
          {title}
        </RemoteText>
        {detail && (
          <RemoteText size={11} color={quiet}>
            {detail}
          </RemoteText>
        )}
      </Box>
    </RemoteItem>
  );
}

export interface RemoteButtonProps {
  readonly id?: string;
  readonly label: string;
  readonly icon?: (size: number) => React.ReactNode;
  /** Shows the icon alone. The label is still said. */
  readonly iconOnly?: boolean;
  readonly tone?: 'plain' | 'filled' | 'danger';
  readonly preferred?: boolean;
  readonly disabled?: boolean;
  readonly repeats?: boolean;
  readonly wide?: boolean;
  readonly onPress: () => void;
}

const FILLS = { plain: 'controlFill', filled: 'accent', danger: 'critical' } as const;
const INKS = {
  plain: 'textPrimary',
  filled: 'accentForeground',
  danger: 'criticalForeground',
} as const;

export function RemoteButton({
  id,
  label,
  icon,
  iconOnly = false,
  tone = 'plain',
  preferred,
  disabled,
  repeats,
  wide = false,
  onPress,
}: RemoteButtonProps): React.ReactElement {
  const unit = useViewingUnit();
  return (
    <RemoteItem
      id={id}
      ariaLabel={label}
      preferred={preferred}
      disabled={disabled}
      repeats={repeats}
      radius={17}
      onPress={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(7 * unit),
          flexShrink: 0,
          height: px(34 * unit),
          minWidth: px(34 * unit),
          padding: insets(0, (iconOnly ? 0 : 15) * unit),
          ...(wide ? { width: pct(100) } : {}),
        },
        corners: corners(17 * unit, 'round'),
        material: new SolidMaterial(colorToken(FILLS[tone])),
      }}
    >
      {icon?.(16 * unit)}
      {!iconOnly && (
        <RemoteText size={13} weight={600} color={colorToken(INKS[tone])}>
          {label}
        </RemoteText>
      )}
    </RemoteItem>
  );
}
