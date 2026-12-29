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
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Box, Stack, Text, VectorGraphic } from '../elements.js';
import type { FeedbackColor } from './meter.js';
import { useSay } from '../provider/language.js';

const COLOR_TOKEN: Readonly<Record<FeedbackColor, SemanticColorToken>> = {
  default: 'controlAccent',
  accent: 'accent',
  success: 'success',
  warning: 'warning',
  danger: 'critical',
};

export interface ProgressRenderProps {
  readonly percentage: number;
  readonly valueText: string;
  readonly isIndeterminate: boolean;
}

interface ProgressCtx extends ProgressRenderProps {
  readonly size: ControlSize;
  readonly color: FeedbackColor;
}

const ProgressBarContext = React.createContext<ProgressCtx | null>(null);

export interface ProgressBarProps {
  readonly id?: string;
  readonly value?: number;
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly isIndeterminate?: boolean;
  readonly size?: ControlSize;
  readonly color?: FeedbackColor;
  readonly formatOptions?: Intl.NumberFormatOptions;
  readonly valueLabel?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: ProgressRenderProps) => React.ReactNode);
}

function computeProgress(
  value: number | undefined,
  minValue: number,
  maxValue: number,
  isIndeterminate: boolean,
  valueLabel?: string,
  formatOptions?: Intl.NumberFormatOptions,
): ProgressRenderProps {
  if (isIndeterminate || value === undefined) {
    return { percentage: 0, valueText: valueLabel ?? '', isIndeterminate: true };
  }
  const span = Math.max(1e-9, maxValue - minValue);
  const clamped = Math.max(minValue, Math.min(maxValue, value));
  const percentage = ((clamped - minValue) / span) * 100;
  let valueText = valueLabel ?? `${Math.round(percentage)}%`;
  if (valueLabel === undefined && formatOptions) {
    try {
      valueText = new Intl.NumberFormat(undefined, formatOptions).format(
        formatOptions.style === 'percent' ? percentage / 100 : clamped,
      );
    } catch {
      // fallback
    }
  }
  return { percentage, valueText, isIndeterminate: false };
}

function ProgressBarRoot({
  id,
  value,
  minValue = 0,
  maxValue = 100,
  isIndeterminate = false,
  size = 'md',
  color = 'accent',
  formatOptions,
  valueLabel,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: ProgressBarProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Progress');
  const state = computeProgress(
    value,
    minValue,
    maxValue,
    isIndeterminate,
    valueLabel,
    formatOptions,
  );
  return (
    <ProgressBarContext.Provider value={{ ...state, size, color }}>
      <Stack
        id={id}
        role="progressbar"
        ariaLabel={ariaLabel}
        ariaValueMin={state.isIndeterminate ? undefined : minValue}
        ariaValueMax={state.isIndeterminate ? undefined : maxValue}
        ariaValueNow={state.isIndeterminate ? undefined : value}
        gapPx={6}
        className={className}
        dataKind="progress-bar"
        style={composeStyles({ layout: { width: pct(100) } }, style)}
      >
        {typeof children === 'function'
          ? children(state)
          : (children ?? (
              <ProgressBarTrack>
                <ProgressBarFill />
              </ProgressBarTrack>
            ))}
      </Stack>
    </ProgressBarContext.Provider>
  );
}

export function ProgressBarTrack({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(ProgressBarContext);
  const skin = useSkin(progressContract.name);
  const h = ctx?.size === 'lg' ? 10 : ctx?.size === 'sm' ? 4 : 6;
  return (
    <Box
      className={className}
      dataKind="progress-bar-track"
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
      {children ?? <ProgressBarFill />}
    </Box>
  );
}

export function ProgressBarFill({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const ctx = React.useContext(ProgressBarContext);
  const skin = useSkin(progressContract.name);
  const token = COLOR_TOKEN[ctx?.color ?? 'accent'];
  const indet = Boolean(ctx?.isIndeterminate);
  return (
    <Box
      className={className}
      dataKind="progress-bar-fill"
      motion={
        indet && !viewport.reducedMotion
          ? { animate: { x: [-80, 260] }, durationMs: 1300, repeat: 'Infinity', ease: 'easeInOut' }
          : undefined
      }
      style={composeStyles(
        skin.style(
          'fill',
          {
            layout: { width: pct(indet ? 35 : (ctx?.percentage ?? 0)), height: pct(100) },
            material: new SolidMaterial(colorToken(token)),
            corners: corners(999, 'round'),
            transitionMs: indet ? undefined : 180,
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

export function ProgressBarOutput({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(ProgressBarContext);
  return (
    <Text semantic="output" mono size={12.5} tone="secondary" className={className} style={style}>
      {children ?? ctx?.valueText}
    </Text>
  );
}

export const ProgressBar = Object.assign(ProgressBarRoot, {
  Track: ProgressBarTrack,
  Fill: ProgressBarFill,
  Output: ProgressBarOutput,
});

const ProgressCircleContext = React.createContext<ProgressCtx | null>(null);

export interface ProgressCircleProps extends ProgressBarProps {
  readonly strokeWidth?: number;
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, sweepDeg: number): string {
  const clamped = Math.max(0.5, Math.min(359.9, sweepDeg));
  const rad1 = ((startDeg - 90) * Math.PI) / 180;
  const rad2 = ((startDeg + clamped - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad1);
  const y1 = cy + r * Math.sin(rad1);
  const x2 = cx + r * Math.cos(rad2);
  const y2 = cy + r * Math.sin(rad2);
  const large = clamped > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function ProgressCircleRoot({
  id,
  value,
  minValue = 0,
  maxValue = 100,
  isIndeterminate = false,
  size = 'md',
  color = 'accent',
  formatOptions,
  valueLabel,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: ProgressCircleProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Progress');
  const state = computeProgress(
    value,
    minValue,
    maxValue,
    isIndeterminate,
    valueLabel,
    formatOptions,
  );
  return (
    <ProgressCircleContext.Provider value={{ ...state, size, color }}>
      <Stack
        id={id}
        role="progressbar"
        ariaLabel={ariaLabel}
        ariaValueMin={state.isIndeterminate ? undefined : minValue}
        ariaValueMax={state.isIndeterminate ? undefined : maxValue}
        ariaValueNow={state.isIndeterminate ? undefined : value}
        align="center"
        gapPx={6}
        className={className}
        dataKind="progress-circle"
        style={style}
      >
        {typeof children === 'function' ? children(state) : (children ?? <ProgressCircleTrack />)}
      </Stack>
    </ProgressCircleContext.Provider>
  );
}

export function ProgressCircleTrack({
  strokeWidth = 3,
  className,
  style,
  children,
}: {
  readonly strokeWidth?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const retro = useRetroLook();
  const ctx = React.useContext(ProgressCircleContext);
  const dim = ctx?.size === 'lg' ? 48 : ctx?.size === 'sm' ? 24 : 36;
  const r = 14;
  const sweep = ctx?.isIndeterminate ? 100 : ((ctx?.percentage ?? 0) / 100) * 360;
  const token = COLOR_TOKEN[ctx?.color ?? 'accent'];
  const cap = retro?.kind === 'classic' || retro?.kind === 'metro' ? 'butt' : 'round';
  return (
    <Box
      className={className}
      dataKind="progress-circle-track"
      motion={
        ctx?.isIndeterminate && !viewport.reducedMotion
          ? { animate: { rotate: [0, 360] }, durationMs: 900, repeat: 'Infinity', ease: 'linear' }
          : undefined
      }
      style={composeStyles(
        {
          layout: {
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(dim),
            height: px(dim),
          },
          typography: { color: colorToken(token) },
        },
        style,
      )}
    >
      <VectorGraphic
        viewWidth={36}
        viewHeight={36}
        width={dim}
        height={dim}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap={cap}
        circles={[{ cx: 18, cy: 18, r, fill: 'none', stroke: 'currentColor', opacity: 0.2 }]}
        paths={sweep > 0 ? [{ d: arcPath(18, 18, r, 0, sweep), fill: 'none' }] : []}
        ariaHidden
      />
      {children}
    </Box>
  );
}

export function ProgressCircleIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(ProgressCircleContext);
  return (
    <Box className={className} dataKind="progress-circle-indicator" style={style}>
      {children ?? (
        <Text mono size={11} weight={600} tone="primary">
          {ctx?.valueText}
        </Text>
      )}
    </Box>
  );
}

export const ProgressCircle = Object.assign(ProgressCircleRoot, {
  Track: ProgressCircleTrack,
  Indicator: ProgressCircleIndicator,
});
