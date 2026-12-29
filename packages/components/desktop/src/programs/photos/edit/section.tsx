/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Slider, Stack, Text, type KgxIconProps } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { PhotoDesk } from '../desk.js';
import { DEFAULT_ADJUSTMENTS } from '../../viewer/presets.js';
import type { ColorAdjustments, PhotoEditState } from '../../viewer/types.js';

/** A small button in the title of a part. */
function TitleButton({
  label,
  text,
  icon,
  onPress,
}: {
  readonly label: string;
  readonly text?: string;
  readonly icon?: KgxIconProps['name'];
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: px(20),
          minWidth: px(20),
          padding: insets(0, text ? 8 : 0),
          flexShrink: 0,
        },
        corners: corners(10, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.1)),
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.18)) } },
      }}
    >
      {icon && <KgxIcon name={icon} size={12} strokeWidth={2} />}
      {text && (
        <Text size={10} weight={700}>
          {text}
        </Text>
      )}
    </Pressable>
  );
}

/** A part of the panel that folds, with a way back when something was changed in it. */
export function Section({
  title,
  icon,
  open: first = false,
  changed,
  onAuto,
  onReset,
  children,
}: {
  readonly title: string;
  readonly icon: NonNullable<KgxIconProps['icon']>;
  readonly open?: boolean;
  readonly changed: boolean;
  readonly onAuto?: () => void;
  readonly onReset: () => void;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const t = useTranslation();
  const [open, setOpen] = React.useState(first);
  return (
    <Box
      style={{
        layout: { width: pct(100), flexShrink: 0 },
        border: {
          width: 0,
          style: 'solid',
          color: transparentColor,
          sides: { bottom: { width: 0.5, color: colorToken('separator') } },
        },
      }}
    >
      <Row align="center" gapPx={6} style={{ layout: { height: px(38), width: pct(100) } }}>
        <Pressable
          ariaLabel={title}
          ariaExpanded={open}
          onActivate={() => setOpen(!open)}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(8),
              flexGrow: 1,
              minWidth: px(0),
              height: pct(100),
            },
            material: new SolidMaterial(transparentColor),
          }}
        >
          <KgxIcon
            name={open ? 'chevron-down' : 'chevron-right'}
            size={11}
            strokeWidth={2.4}
            color={colorToken('textSecondary')}
          />
          <KgxIcon icon={icon} size={16} color={colorToken(changed ? 'accent' : 'textSecondary')} />
          <Text size={13} weight={600}>
            {title}
          </Text>
        </Pressable>
        {changed && (
          <TitleButton label={t('Reset “{name}”', { name: title })} icon="undo" onPress={onReset} />
        )}
        {onAuto && (
          <TitleButton
            label={t('Adjust “{name}” by Itself', { name: title })}
            text={t('Auto')}
            onPress={onAuto}
          />
        )}
      </Row>
      {open && (
        <Stack gapPx={10} style={{ layout: { padding: insets(2, 0, 14, 0) } }}>
          {children}
        </Stack>
      )}
    </Box>
  );
}

/** One number of the edit. A second press on its value takes it back. */
export function Knob({
  desk,
  edit,
  name,
  label,
  min = -100,
}: {
  readonly desk: PhotoDesk;
  readonly edit: PhotoEditState;
  readonly name: keyof ColorAdjustments;
  readonly label: string;
  readonly min?: -100 | 0;
}): React.ReactElement {
  const value = edit.adjustments[name];
  return (
    <Slider
      label={label}
      valueLabel={(value / 100).toFixed(2)}
      min={min}
      max={100}
      step={1}
      neutralValue={min < 0 ? 0 : undefined}
      value={value}
      onChange={(next) => desk.setAdjustment(name, next)}
      onChangeEnd={(next) => desk.setAdjustment(name, next, true)}
    />
  );
}

export const isTouched = (
  { adjustments }: PhotoEditState,
  keys: readonly (keyof ColorAdjustments)[],
): boolean => keys.some((key) => adjustments[key] !== DEFAULT_ADJUSTMENTS[key]);

export const resetKeys = (desk: PhotoDesk, keys: readonly (keyof ColorAdjustments)[]): void =>
  desk.adjust(Object.fromEntries(keys.map((key) => [key, DEFAULT_ADJUSTMENTS[key]])));
