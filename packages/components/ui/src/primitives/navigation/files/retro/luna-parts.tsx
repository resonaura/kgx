/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
  type ColorValue,
} from '@kgx/ir';
import { Box, Pressable, Stack, Text } from '../../../elements.js';
import { KgxIcon, type KgxIconProps } from '../../../icons/lucide.js';

export function TaskCard({
  title,
  headerBg,
  bodyBg,
  ink,
  children,
}: {
  readonly title: string;
  readonly headerBg: ColorValue;
  readonly bodyBg: ColorValue;
  readonly ink: ColorValue;
  readonly children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(true);
  return (
    <Stack
      gapPx={0}
      style={{
        layout: { width: pct(100), overflow: 'hidden', flexShrink: 0 },
        corners: { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0, shape: 'round' },
        border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.72) },
      }}
    >
      <Pressable
        ariaLabel={title}
        ariaExpanded={open}
        onActivate={() => setOpen(!open)}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            height: px(24),
            padding: insets(0, 8),
          },
          material: new SolidMaterial(headerBg),
          corners: corners(0),
        }}
      >
        <Text size={11} weight={700} style={{ typography: { color: ink } }}>
          {title}
        </Text>
        <KgxIcon name={open ? 'chevron-up' : 'chevron-down'} size={12} color={ink} />
      </Pressable>
      {open && (
        <Stack
          gapPx={4}
          style={{
            layout: { padding: insets(8, 10) },
            material: new SolidMaterial(bodyBg),
          }}
        >
          {children}
        </Stack>
      )}
    </Stack>
  );
}

export function TaskLink({
  icon,
  label,
  ink,
  onPress,
}: {
  readonly icon: KgxIconProps['icon'];
  readonly label: string;
  readonly ink: ColorValue;
  readonly onPress?: () => void;
}) {
  return (
    <Pressable
      ariaLabel={label}
      disabled={!onPress}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(6),
          padding: insets(1, 0),
        },
        material: new SolidMaterial(transparentColor),
        opacity: onPress ? 1 : 0.45,
      }}
    >
      <KgxIcon icon={icon} size={13} color={ink} />
      <Text size={11} style={{ typography: { color: ink } }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function XpTool({
  label,
  icon,
  onPress,
  accent,
  active,
}: {
  readonly label: string;
  readonly icon: KgxIconProps['icon'];
  readonly onPress?: () => void;
  readonly accent?: boolean;
  readonly active?: boolean;
}) {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaPressed={active}
      disabled={!onPress}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(5),
          height: px(28),
          padding: insets(0, 8),
          flexShrink: 0,
        },
        corners: corners(3),
        material: new SolidMaterial(active ? colorToken('selectionHighlight') : transparentColor),
        border: {
          width: 1,
          style: 'solid',
          color: active ? colorToken('border') : transparentColor,
        },
        opacity: onPress ? 1 : 0.45,
        states: {
          hover: {
            material: new SolidMaterial(colorToken('controlFillHover')),
            border: { width: 1, style: 'solid', color: colorToken('border') },
          },
        },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(accent ? 22 : 16),
            height: px(accent ? 22 : 16),
          },
          corners: corners(accent ? 11 : 0, 'round'),
          material: new SolidMaterial(accent ? rgba(58, 165, 48) : transparentColor),
        }}
      >
        <KgxIcon
          icon={icon}
          size={accent ? 13 : 15}
          color={accent ? rgba(255, 255, 255) : colorToken('textPrimary')}
        />
      </Box>
      <Text size={11}>{label}</Text>
    </Pressable>
  );
}
