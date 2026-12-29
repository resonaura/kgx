/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';
import { Box, Row, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { ToggleButton, ToggleButtonGroup } from '../kit/button/toggle.js';
import { normalizeSystemIcon } from '../layout/style-context.js';
import {
  WheelPicker,
  WheelPickerView,
  type PickerStyleOption,
  type WheelPickerColumn,
  type WheelPickerProps,
} from './wheel/index.js';
import { useSay } from '../provider/language.js';

export {
  WheelPicker,
  WheelPickerView,
  type PickerStyleOption,
  type WheelPickerColumn,
  type WheelPickerProps,
};

/** Compact icon-and-label palette selection bar over `ToggleButtonGroup`. */
export function PalettePickerView<T extends string>({
  id,
  label,
  options,
  value,
  onChange,
  disabled = false,
  className,
  style,
}: {
  readonly id?: string;
  readonly label?: string;
  readonly options: readonly PickerStyleOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  return (
    <Box id={id} dataKind="picker-palette" className={className} style={style}>
      <ToggleButtonGroup
        selectionMode="single"
        disallowEmptySelection
        size="sm"
        isDisabled={disabled}
        aria-label={label ?? t('Palette picker')}
        selectedKeys={[value]}
        onSelectionChange={(keys) => {
          const next = Array.from(keys)[0] as T | undefined;
          if (next !== undefined) onChange(next);
        }}
      >
        {options.map((opt) => (
          <ToggleButton
            key={opt.value}
            value={opt.value}
            isIconOnly={opt.icon !== undefined && !opt.label}
            isDisabled={disabled || opt.disabled}
            aria-label={opt.label}
          >
            <Row align="center" gapPx={5}>
              {opt.icon !== undefined && <KgxIcon icon={normalizeSystemIcon(opt.icon)} size={14} />}
              {opt.label ? <Text size={12.5}>{opt.label}</Text> : null}
            </Row>
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Box>
  );
}
