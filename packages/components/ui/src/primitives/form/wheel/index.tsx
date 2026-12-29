/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Text } from '../../elements.js';
import { WheelDrum } from './drum.js';
import { WHEEL_DRUM_HEIGHT_PX, WHEEL_LENS_HEIGHT_PX, type PickerStyleOption } from './math.js';
import { useSay } from '../../provider/language.js';

export { WheelDrum, type WheelDrumProps } from './drum.js';
export { type PickerStyleOption } from './math.js';

export interface WheelPickerColumn<T extends string = string> {
  readonly id?: string;
  readonly label?: string;
  readonly options: readonly PickerStyleOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  /** Stationary inline unit label pinned inside the center pill next to scrolling values. */
  readonly unit?: string;
  /** Reserved pixel width for the unit label so column alignment stays locked when pluralizing. */
  readonly unitWidthPx?: number;
  /** Enables seamless circular wrap-around scrolling on this column. */
  readonly loop?: boolean;
  /** Horizontal alignment of scrolling items (`right` by default when `unit` is set). */
  readonly align?: 'left' | 'center' | 'right';
  /** Fixed pixel width for this column (defaults to equal flex share). */
  readonly widthPx?: number;
  /** Optional static separator symbol rendered inside the center pill right after this column (e.g. `:`). */
  readonly separatorAfter?: string;
  readonly disabled?: boolean;
}

export interface WheelPickerProps {
  readonly id?: string;
  readonly ariaLabel?: string;
  readonly columns: readonly WheelPickerColumn<string>[];
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

/**
 * Unified multi-column 3D cylindrical wheel picker with a single subtle frameless capsule
 * selection pill spanning all columns together, inline stationary units, circular wrap-around,
 * smooth spring wheel/trackpad scrolling, flick inertia, tap-to-roll, and keyboard typeahead.
 */
export function WheelPicker({
  id,
  ariaLabel,
  columns,
  disabled = false,
  className,
  style,
}: WheelPickerProps): React.ReactElement {
  const t = useSay();
  const { theme } = useKgxUi();
  const lensTop = Math.round((WHEEL_DRUM_HEIGHT_PX - WHEEL_LENS_HEIGHT_PX) / 2);
  const pillAlpha = theme.mode === 'dark' ? 0.085 : 0.06;

  return (
    <Box
      id={id}
      role={columns.length > 1 ? 'group' : undefined}
      ariaLabel={columns.length > 1 ? (ariaLabel ?? t('Wheel picker group')) : undefined}
      className={className}
      dataKind="picker-wheel-group"
      style={composeStyles(
        {
          layout: {
            position: 'relative',
            width: pct(100),
            height: px(WHEEL_DRUM_HEIGHT_PX),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          opacity: disabled ? 0.5 : 1,
          selectNone: true,
        },
        style,
      )}
    >
      {/* Single subtle unified capsule selection pill spanning all columns */}
      <Box
        ariaHidden
        dataKind="picker-wheel-pill"
        style={{
          layout: {
            position: 'absolute',
            inset: { top: px(lensTop), left: px(0), right: px(0) },
            height: px(WHEEL_LENS_HEIGHT_PX),
            zIndex: 1,
          },
          material: new SolidMaterial(colorToken('textPrimary', pillAlpha)),
          corners: corners(WHEEL_LENS_HEIGHT_PX / 2, 'round'),
          pointerEvents: 'none',
        }}
      />

      {columns.map((col, idx) => (
        <React.Fragment key={col.id ?? col.label ?? idx}>
          <WheelDrum
            id={columns.length === 1 ? (col.id ?? id) : col.id}
            ariaLabel={col.label ?? ariaLabel}
            options={col.options}
            value={col.value}
            onChange={col.onChange}
            unit={col.unit}
            unitWidthPx={col.unitWidthPx}
            loop={col.loop}
            align={col.align}
            widthPx={col.widthPx}
            disabled={disabled || col.disabled}
          />
          {col.separatorAfter !== undefined && (
            <Box
              ariaHidden
              style={{
                layout: {
                  width: px(12),
                  height: px(WHEEL_LENS_HEIGHT_PX),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  zIndex: 4,
                },
                pointerEvents: 'none',
              }}
            >
              <Text
                size={18}
                weight={500}
                tone="primary"
                style={{ typography: { align: 'center' } }}
              >
                {col.separatorAfter}
              </Text>
            </Box>
          )}
        </React.Fragment>
      ))}
    </Box>
  );
}

/** Single-column 3D cylindrical wheel picker view used by `<Picker pickerStyle="wheel" />`. */
export function WheelPickerView<T extends string>({
  id,
  label,
  options,
  value,
  onChange,
  unit,
  loop,
  disabled = false,
  className,
  style,
}: {
  readonly id?: string;
  readonly label?: string;
  readonly options: readonly PickerStyleOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly unit?: string;
  readonly loop?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <WheelPicker
      className={className}
      disabled={disabled}
      style={style}
      columns={[
        {
          id,
          label,
          options,
          value,
          onChange: (next) => onChange(next as T),
          unit,
          loop,
          disabled,
        },
      ]}
    />
  );
}
