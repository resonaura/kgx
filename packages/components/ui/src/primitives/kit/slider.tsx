/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { sliderContract } from '@kgx/contracts';
import type { HostMotionLayerHandle } from '@kgx/host';
import {
  colorToken,
  corners,
  pct,
  px,
  SolidMaterial,
  type ColorValue,
  type UiStyleSpec,
} from '@kgx/ir';
import { useSkin } from '../../design/skin.js';
import { sliderStyles } from '../../styles/controls.js';
import { composeStyles } from '../../styles/sheet.js';
import { SLIDER_SIZES, type ControlSize } from '../../tokens/controls.js';
import { useKgxStyles } from '../context.js';
import { Box, RangeInput, Row, Text } from '../elements.js';
import { SliderHandle } from './slider/handle.js';
import { sliderTicks, type SliderScale, type SliderScaleProps } from './slider/scale.js';
import { SliderTicks } from './slider/ticks.js';

export interface SliderProps extends SliderScaleProps {
  readonly id?: string;
  readonly value?: number;
  readonly defaultValue?: number;
  readonly size?: ControlSize;
  readonly controlSize?: ControlSize;
  readonly accentColor?: ColorValue;
  readonly disabled?: boolean;
  readonly label?: React.ReactNode;
  readonly valueLabel?: React.ReactNode;
  readonly minLabel?: React.ReactNode;
  readonly maxLabel?: React.ReactNode;
  readonly currentValueLabel?: React.ReactNode;
  readonly minimumValueLabel?: React.ReactNode;
  readonly maximumValueLabel?: React.ReactNode;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onChange?: (value: number) => void;
  readonly onValueChange?: (value: number) => void;
  readonly onChangeEnd?: (value: number) => void;
}

interface SurfaceProps extends Omit<
  SliderProps,
  'value' | 'defaultValue' | 'onChange' | 'onValueChange' | 'onChangeEnd'
> {
  readonly size: ControlSize;
  readonly values: readonly number[];
  readonly scale: SliderScale;
  readonly updateAt: (index: number, value: number, commit: boolean) => void;
}

function caption(node: React.ReactNode, style: UiStyleSpec) {
  return typeof node === 'string' || typeof node === 'number' ? (
    <Text style={style}>{node}</Text>
  ) : (
    node
  );
}

/** Shared horizontal geometry and optics. Every handle keeps its own focusable host input. */
export function SliderSurface(props: SurfaceProps) {
  const {
    id,
    scale,
    values,
    updateAt,
    disabled,
    size,
    accentColor,
    label,
    className,
    style,
    onEditingChanged,
  } = props;
  const { min, max, step, start, end, ratio } = scale;
  const skin = useSkin(sliderContract.name);
  const dim = SLIDER_SIZES[size];
  const [width, setWidth] = React.useState(0);
  const [held, setHeld] = React.useState<number | null>(null);
  const railLayerRef = React.useRef<HostMotionLayerHandle | null>(null);
  const ticks = sliderTicks(props, scale);
  const current = props.currentValueLabel ?? props.valueLabel;
  const minimum = props.minimumValueLabel ?? props.minLabel;
  const maximum = props.maximumValueLabel ?? props.maxLabel;
  const first = values[0] ?? min;
  const last = values.at(-1) ?? first;
  const range = values.length > 1;
  const styles = useKgxStyles(sliderStyles, {
    ratioPct: ratio(last) * 100,
    disabled,
    size,
    accentColor,
  });
  const measured = width > dim.thumbWidth;
  const half = dim.thumbWidth / 2;
  const travel = Math.max(0, width - dim.thumbWidth);
  const center = (value: number) => half + travel * ratio(value);
  const origin = range ? first : scale.clamp(props.neutralValue ?? min);
  const left = Math.min(origin, last);
  const right = Math.max(origin, last);
  const trackTop = (dim.height - dim.trackHeight) / 2;
  const tickTop = trackTop + dim.trackHeight + 3;
  const height = ticks.length
    ? Math.max(dim.height, tickTop + (ticks.some((t) => t.label != null) ? 17 : 2))
    : dim.height;
  const name = props['aria-label'] ?? (typeof label === 'string' ? label : 'Slider');
  const fillEdge = (v: number) => (v === min ? 0 : v === max ? width : center(v));
  const inset = (v: number) => (measured ? px(center(v)) : pct(ratio(v) * 100));

  React.useEffect(() => {
    if (disabled && held !== null) {
      setHeld(null);
      onEditingChanged?.(false);
    }
  }, [disabled, held, onEditingChanged]);

  return (
    <Box
      id={id}
      className={className}
      style={composeStyles(styles.root, size === 'sm' && { layout: { gap: px(2) } }, style)}
    >
      {(label != null || current != null) && (
        <Row style={styles.header}>
          {caption(label, styles.label) ?? <Box />}
          {caption(current, styles.valueLabel)}
        </Row>
      )}
      <Box
        style={composeStyles(styles.trackHost, {
          layout: { height: px(height), contain: 'layout style' },
          selectNone: range || measured || undefined,
        })}
        onLayout={(next) => {
          if (next.width > 0 && Math.abs(next.width - width) > 0.25) setWidth(next.width);
        }}
      >
        <Box
          ariaHidden
          motionLayer={{ scaleY: 1 }}
          motionLayerRef={railLayerRef}
          style={skin.style('rail', {
            layout: {
              position: 'absolute',
              inset: { top: px(trackTop), left: px(0), right: px(0) },
              height: px(dim.trackHeight),
              overflow: 'hidden',
            },
            material: new SolidMaterial(colorToken('sliderRail')),
            corners: corners(999, 'round'),
            pointerEvents: 'none',
          })}
        >
          <Box
            ariaHidden
            style={skin.style('fill', {
              layout: {
                ...(left > min && {
                  position: 'absolute' as const,
                  inset: {
                    left: measured ? px(fillEdge(left)) : pct(100 * ratio(left)),
                    top: px(0),
                  },
                }),
                width: measured
                  ? px(fillEdge(right) - fillEdge(left))
                  : pct(100 * (ratio(right) - ratio(left))),
                height: pct(100),
              },
              material: new SolidMaterial(accentColor ?? colorToken('controlAccent')),
              corners: corners(999, 'round'),
              pointerEvents: 'none',
            })}
          />
          {start > min && (
            <Box
              style={{
                layout: {
                  position: 'absolute',
                  inset: {
                    left: px(0),
                    right: inset(max - (start - min)),
                    top: px(0),
                    bottom: px(0),
                  },
                },
                material: new SolidMaterial(colorToken('surfaceSecondary')),
                opacity: 0.6,
              }}
            />
          )}
          {end < max && (
            <Box
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: inset(end), right: px(0), top: px(0), bottom: px(0) },
                },
                material: new SolidMaterial(colorToken('surfaceSecondary')),
                opacity: 0.6,
              }}
            />
          )}
        </Box>
        {ticks.length > 0 && (
          <SliderTicks
            ticks={ticks}
            width={width}
            scale={scale}
            top={tickTop}
            inset={half}
            segmented={props.segmented}
            trackHeight={dim.trackHeight}
          />
        )}
        {values.map((value, i) => (
          <SliderHandle
            key={i}
            id={id ? id + '-thumb' + (range ? '-' + i : '') : undefined}
            size={size}
            progress={ratio(value)}
            held={i === held}
            trackWidth={width}
            railLayerRef={railLayerRef}
          />
        ))}
        {values.map((value, i) => {
          const prev = values[i - 1];
          const next = values[i + 1];
          const low = prev ?? start;
          const high = next ?? end;
          const input = (
            <RangeInput
              id={id ? id + '-input' + (range ? '-' + i : '') : undefined}
              ariaLabel={
                range
                  ? name + ' ' + (i === 0 ? 'minimum' : i === values.length - 1 ? 'maximum' : i + 1)
                  : name
              }
              min={low}
              max={high}
              value={value}
              step={step}
              thumbInset={half}
              disabled={disabled}
              onPressStart={() => {
                setHeld(i);
                onEditingChanged?.(true);
              }}
              onPressEnd={() => {
                setHeld(null);
                onEditingChanged?.(false);
              }}
              onChange={(n) => updateAt(i, n, false)}
              onChangeEnd={(n) => updateAt(i, n, true)}
            />
          );
          if (!range && start === min && end === max)
            return <React.Fragment key={i}>{input}</React.Fragment>;
          // Clip at the midpoint, keeping the input's true bounds and pointer capture throughout a drag.
          const clipLeft = !measured || prev === undefined ? 0 : (center(prev) + center(value)) / 2;
          const clipRight =
            !measured || next === undefined ? 0 : width - (center(value) + center(next)) / 2;
          return (
            <Box
              key={i}
              style={{
                layout: {
                  position: 'absolute',
                  overflow: 'hidden',
                  width: measured ? px(width - clipLeft - clipRight) : pct(100),
                  height: pct(100),
                  inset: { top: px(0), left: px(clipLeft) },
                },
              }}
            >
              <Box
                style={{
                  layout: {
                    position: 'absolute',
                    width: measured
                      ? px(dim.thumbWidth + travel * (ratio(high) - ratio(low)))
                      : pct(100),
                    height: pct(100),
                    inset: { top: px(0), left: px(travel * ratio(low) - clipLeft) },
                  },
                }}
              >
                {input}
              </Box>
            </Box>
          );
        })}
      </Box>
      {(minimum != null || maximum != null) && (
        <Row style={styles.boundsRow}>
          {caption(minimum ?? '', styles.boundText)}
          {caption(maximum ?? '', styles.boundText)}
        </Row>
      )}
    </Box>
  );
}
