/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { LabeledContent, Picker, Slider, Text, Toggle } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import type { VoiceOverSettings } from '../../../voiceover/settings.js';
import type { UtilitySession } from '../session.js';

export interface PageProps {
  readonly session: UtilitySession;
  readonly settings: VoiceOverSettings;
}

type Named<T> = {
  readonly [Name in keyof VoiceOverSettings]: VoiceOverSettings[Name] extends T ? Name : never;
}[keyof VoiceOverSettings];

/** One thing that is on or off. */
export function Flag({
  session,
  settings,
  name,
  label,
  disabled,
}: PageProps & {
  readonly name: Named<boolean>;
  readonly label: Message;
  readonly disabled?: boolean;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Toggle
      label={t(label)}
      isOn={settings[name]}
      isDisabled={disabled ?? false}
      onIsOnChange={(on) => session.change({ [name]: on })}
    />
  );
}

/** One of a few words. */
export function Pick<T extends string>({
  label,
  value,
  all,
  names,
  onPick,
  disabled,
}: {
  readonly label: Message;
  readonly value: T;
  readonly all: readonly T[];
  readonly names: Readonly<Record<T, Message>>;
  readonly onPick: (value: T) => void;
  readonly disabled?: boolean;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Picker<T>
      label={t(label)}
      selection={value}
      disabled={disabled}
      options={all.map((one) => ({ value: one, label: t(names[one]) }))}
      onSelectionChange={onPick}
    />
  );
}

/** A number with a slider, and the number itself at its end. */
export function Amount({
  session,
  settings,
  name,
  label,
  min = 0,
  max = 100,
  step = 1,
  show,
  disabled,
}: PageProps & {
  readonly name: Named<number>;
  readonly label: Message;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly show: (value: number) => string;
  readonly disabled?: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const value = settings[name];
  return (
    <LabeledContent label={t(label)}>
      <Slider
        aria-label={t(label)}
        size="sm"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(next) => session.change({ [name]: Math.round(next / step) * step })}
        style={{ layout: { width: px(170) } }}
      />
      <Text
        size={12.5}
        tone="secondary"
        style={{ layout: { width: px(46), flexShrink: 0 }, typography: { align: 'right' } }}
      >
        {show(value)}
      </Text>
    </LabeledContent>
  );
}

/** A place for several lines of text. */
export const lines = (height: number): UiStyleSpec => ({
  layout: { height: px(height), padding: insets(7, 10) },
  corners: corners(8, 'superellipse', 1.4),
  material: new SolidMaterial(colorToken('glassField')),
  border: { width: 1, style: 'solid', color: colorToken('separator') },
  typography: { size: 13 },
});

export const percent = (value: number): string => `${Math.round(value)}%`;
