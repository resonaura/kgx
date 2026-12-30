/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  parseColorInput,
  px,
  SolidMaterial,
} from '@kgx/ir';
import { KIND_INK, type MapPlace, type PlaceKind } from '@kgx/maps';
import { Box, KgxIcon, Pressable, Row, Stack, Text, type KgxIconProps } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { KIND_LABELS } from './format.js';
import { kindSign } from './signs.js';

const inkOf = (value: string) => parseColorInput(value, colorToken('info'));

/** The round sign of a kind of place. */
export function KindBadge({
  kind,
  icon,
  size = 28,
}: {
  readonly kind: PlaceKind;
  readonly icon?: KgxIconProps['icon'];
  readonly size?: number;
}): React.ReactElement {
  const { from, to } = KIND_INK[kind];
  const material = React.useMemo(
    () =>
      new GradientMaterial(
        [
          { offset: 0, color: inkOf(from) },
          { offset: 1, color: inkOf(to) },
        ],
        180,
      ),
    [from, to],
  );
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          width: px(size),
          height: px(size),
        },
        corners: corners(size / 2, 'round'),
        material,
      }}
    >
      <KgxIcon
        icon={icon ?? kindSign(kind)}
        size={Math.round(size * 0.58)}
        color={colorToken('accentForeground')}
      />
    </Box>
  );
}

export function Heading({
  children,
  action,
}: {
  readonly children: string;
  readonly action?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row justify="between" align="center" style={{ layout: { padding: insets(12, 10, 4, 10) } }}>
      <Text size={11} weight={600} tone="secondary">
        {children}
      </Text>
      {action}
    </Row>
  );
}

/** A place in a list, with what tells it from another of the same name. */
export function PlaceRow({
  place,
  detail,
  onActivate,
}: {
  readonly place: MapPlace;
  readonly detail?: string | undefined;
  readonly onActivate: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const below = place.address || t(KIND_LABELS[place.kind]);
  return (
    <Pressable
      ariaLabel={`${place.name}, ${below}`}
      onActivate={onActivate}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(10),
          padding: insets(7, 10),
          minWidth: px(0),
        },
        corners: corners(9, 'superellipse'),
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <KindBadge kind={place.kind} />
      <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        <Text size={13} weight={500} style={{ typography: { truncate: true } }}>
          {place.name}
        </Text>
        <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
          {below}
        </Text>
      </Stack>
      {detail && (
        <Text size={11} tone="secondary" style={{ layout: { flexShrink: 0 } }}>
          {detail}
        </Text>
      )}
    </Pressable>
  );
}

/** A large button of the card of a place: a sign over a word. */
export function CardButton({
  label,
  icon,
  strong,
  action,
}: {
  readonly label: string;
  readonly icon: KgxIconProps['icon'];
  readonly strong?: boolean;
  readonly action: () => void;
}): React.ReactElement {
  const ink = strong ? colorToken('accentForeground') : colorToken('info');
  return (
    <Pressable
      ariaLabel={label}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(3),
          flexGrow: 1,
          minWidth: px(0),
          height: px(50),
          padding: insets(0, 6),
        },
        corners: corners(12, 'superellipse'),
        material: new SolidMaterial(strong ? colorToken('info') : colorToken('info', 0.14)),
        states: { hover: { opacity: 0.88 }, pressed: { opacity: 0.72 } },
      }}
    >
      <KgxIcon icon={icon} size={18} color={ink} />
      <Text size={11} weight={600} style={{ typography: { truncate: true, color: ink } }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Note({ children }: { readonly children: string }): React.ReactElement {
  return (
    <Box style={{ layout: { padding: insets(18, 20) } }}>
      <Text size={12.5} tone="secondary" style={{ typography: { align: 'center' } }}>
        {children}
      </Text>
    </Box>
  );
}
