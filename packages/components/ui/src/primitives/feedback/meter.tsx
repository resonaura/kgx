/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  pct,
  px,
  SolidMaterial,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { progressContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import type { ControlSize } from '../../tokens/controls.js';
import { Box, Stack, Text } from '../elements.js';
import { useSay } from '../provider/language.js';

export type FeedbackColor = 'default' | 'accent' | 'success' | 'warning' | 'danger';

const COLOR_TOKEN: Readonly<Record<FeedbackColor, SemanticColorToken>> = {
  default: 'controlAccent',
  accent: 'accent',
  success: 'success',
  warning: 'warning',
  danger: 'critical',
};

export interface MeterRenderProps {
  readonly percentage: number;
  readonly valueText: string;
}

interface MeterCtx extends MeterRenderProps {
  readonly size: ControlSize;
  readonly color: FeedbackColor;
}

const MeterContext = React.createContext<MeterCtx | null>(null);

export interface MeterProps {
  readonly id?: string;
  readonly value: number;
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly size?: ControlSize;
  readonly color?: FeedbackColor;
  readonly formatOptions?: Intl.NumberFormatOptions;
  readonly valueLabel?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: MeterRenderProps) => React.ReactNode);
}

function formatFeedbackValue(
  value: number,
  percentage: number,
  valueLabel?: string,
  formatOptions?: Intl.NumberFormatOptions,
): string {
  if (valueLabel !== undefined) return valueLabel;
  if (formatOptions) {
    try {
      const target = formatOptions.style === 'percent' ? percentage / 100 : value;
      return new Intl.NumberFormat(undefined, formatOptions).format(target);
    } catch {
      // fall through
    }
  }
  return `${Math.round(percentage)}%`;
}

function MeterRoot({
  id,
  value,
  minValue = 0,
  maxValue = 100,
  size = 'md',
  color = 'accent',
  formatOptions,
  valueLabel,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: MeterProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Meter');
  const span = Math.max(1e-9, maxValue - minValue);
  const clamped = Math.max(minValue, Math.min(maxValue, value));
  const percentage = ((clamped - minValue) / span) * 100;
  const valueText = formatFeedbackValue(clamped, percentage, valueLabel, formatOptions);
  const state: MeterRenderProps = { percentage, valueText };

  return (
    <MeterContext.Provider value={{ ...state, size, color }}>
      <Stack
        id={id}
        role="meter"
        ariaLabel={ariaLabel}
        ariaValueMin={minValue}
        ariaValueMax={maxValue}
        ariaValueNow={clamped}
        gapPx={6}
        className={className}
        dataKind="meter"
        style={composeStyles({ layout: { width: pct(100) } }, style)}
      >
        {typeof children === 'function'
          ? children(state)
          : (children ?? (
              <MeterTrack>
                <MeterFill />
              </MeterTrack>
            ))}
      </Stack>
    </MeterContext.Provider>
  );
}

export function MeterTrack({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(MeterContext);
  const skin = useSkin(progressContract.name);
  const h = ctx?.size === 'lg' ? 10 : ctx?.size === 'sm' ? 4 : 6;
  return (
    <Box
      className={className}
      dataKind="meter-track"
      style={composeStyles(
        skin.style(
          'track',
          {
            layout: { width: pct(100), height: px(h), overflow: 'hidden', position: 'relative' },
            material: new SolidMaterial(colorToken('controlFill')),
            corners: corners(999, 'round'),
          },
          ['trough'],
        ),
        style,
      )}
    >
      {children ?? <MeterFill />}
    </Box>
  );
}

export function MeterFill({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(MeterContext);
  const skin = useSkin(progressContract.name);
  const token = COLOR_TOKEN[ctx?.color ?? 'accent'];
  return (
    <Box
      className={className}
      dataKind="meter-fill"
      style={composeStyles(
        skin.style(
          'fill',
          {
            layout: { width: pct(ctx?.percentage ?? 0), height: pct(100) },
            material: new SolidMaterial(colorToken(token)),
            corners: corners(999, 'round'),
            transitionMs: 200,
          },
          ['fill'],
        ),
        ctx?.color && ctx.color !== 'default'
          ? { material: new SolidMaterial(colorToken(token)) }
          : undefined,
        style,
      )}
    />
  );
}

export function MeterOutput({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(MeterContext);
  return (
    <Text semantic="output" mono size={12.5} tone="secondary" className={className} style={style}>
      {children ?? ctx?.valueText}
    </Text>
  );
}

export const Meter = Object.assign(MeterRoot, {
  Track: MeterTrack,
  Fill: MeterFill,
  Output: MeterOutput,
});
