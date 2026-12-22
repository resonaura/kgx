/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import type { ControlSize } from '../../tokens/controls.js';
import type { ColorValue } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Row, Text } from '../elements.js';

export interface SliderRenderState {
  readonly values: readonly number[];
  readonly getThumbValueLabel: (index: number) => string;
  readonly isDisabled: boolean;
}

export interface SliderCompoundCtx {
  readonly values: readonly number[];
  readonly minValue: number;
  readonly maxValue: number;
  readonly step: number;
  readonly orientation: 'horizontal' | 'vertical';
  readonly isDisabled: boolean;
  readonly ratios: readonly number[];
  readonly formatValue: (val: number) => string;
  readonly updateAt: (index: number, next: number, commit: boolean) => void;
  readonly size: ControlSize;
  readonly accentColor?: ColorValue;
  readonly onEditingChanged?: (editing: boolean) => void;
}

export const SliderCompoundContext = React.createContext<SliderCompoundCtx | null>(null);

export function SliderOutput({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(SliderCompoundContext);
  const text = ctx ? ctx.values.map(ctx.formatValue).join(' – ') : '';
  return (
    <Text semantic="output" mono size={12.5} tone="secondary" className={className} style={style}>
      {children ?? text}
    </Text>
  );
}

export function SliderSteps({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement | null {
  const ctx = React.useContext(SliderCompoundContext);
  if (!ctx || ctx.step <= 0) return null;
  const count = Math.min(25, Math.floor((ctx.maxValue - ctx.minValue) / ctx.step) + 1);
  return (
    <Row
      justify="between"
      className={className}
      dataKind="slider-steps"
      style={composeStyles(
        { layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' },
        style,
      )}
    >
      {Array.from({ length: count }, (_, i) => (
        <Box
          key={i}
          style={{
            layout: { width: px(3), height: px(3) },
            material: new SolidMaterial(colorToken('border')),
            corners: corners(999, 'round'),
          }}
        />
      ))}
    </Row>
  );
}

export function SliderMarks({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      justify="between"
      align="center"
      className={className}
      dataKind="slider-marks"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {children}
    </Row>
  );
}

export function SliderMark({
  value,
  className,
  style,
  children,
}: {
  readonly value: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(SliderCompoundContext);
  const isFilled = ctx ? value <= (ctx.values[ctx.values.length - 1] ?? 0) : false;
  return (
    <Text
      size={11.5}
      tone={isFilled ? 'primary' : 'muted'}
      className={className}
      dataAttrs={{ value: String(value) }}
      style={style}
    >
      {children ?? ctx?.formatValue(value)}
    </Text>
  );
}
