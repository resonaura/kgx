/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Pressable, Row, Stack, Text } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import { Popover } from '../kit/picker/menu.js';
import { ColorArea } from './area.js';
import { ColorField } from './field.js';
import { ColorSlider } from './slider.js';
import { ColorSwatch } from './swatch.js';
import { ColorModel, ColorPickerContext, parseColor, type ColorInput } from './utils.js';
import { useSay } from '../provider/language.js';

export interface ColorPickerProps {
  readonly id?: string;
  readonly value?: ColorInput;
  readonly defaultValue?: ColorInput;
  readonly onChange?: (color: ColorModel) => void;
  readonly onChangeEnd?: (color: ColorModel) => void;
  readonly isOpen?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function ColorPickerRoot({
  id,
  value: controlledValue,
  defaultValue = '#3B82F6',
  onChange,
  onChangeEnd,
  isOpen: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  isDisabled = false,
  className,
  style,
  children,
}: ColorPickerProps): React.ReactElement {
  const controlledModel = React.useMemo(
    () => (controlledValue !== undefined ? parseColor(controlledValue) : undefined),
    [controlledValue],
  );
  const initialModel = React.useMemo(() => parseColor(defaultValue), [defaultValue]);
  const [color, setColor] = useControllable(controlledModel, initialModel, onChange);
  const [open, setOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);

  const commitColor = React.useCallback(
    (next: ColorModel) => {
      onChangeEnd?.(next);
    },
    [onChangeEnd],
  );

  return (
    <ColorPickerContext.Provider
      value={{ color, setColor, commitColor, open, setOpen, isDisabled }}
    >
      <Stack id={id} gapPx={6} className={className} dataKind="color-picker" style={style}>
        {children ?? <ColorPickerPopover />}
      </Stack>
    </ColorPickerContext.Provider>
  );
}

export function ColorPickerTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const ctx = React.useContext(ColorPickerContext);
  return (
    <Pressable
      ariaExpanded={ctx?.open}
      ariaHasPopup="dialog"
      disabled={ctx?.isDisabled}
      className={className}
      dataKind="color-picker-trigger"
      onActivate={() => ctx && !ctx.isDisabled && ctx.setOpen(!ctx.open)}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            padding: insets(6, 10),
          },
          material: new SolidMaterial(colorToken('card')),
          corners: corners(theme.palette.radii.field),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          opacity: ctx?.isDisabled ? 0.5 : 1,
          cursor: ctx?.isDisabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {children ?? (
        <Row gapPx={8} align="center">
          <ColorSwatch color={ctx?.color} size="sm" shape="circle" />
          <Text mono size={13} tone="primary">
            {ctx?.color.toString('hex')}
          </Text>
        </Row>
      )}
    </Pressable>
  );
}

export function ColorPickerPopover({
  trigger,
  children,
}: {
  readonly trigger?: React.ReactNode;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const autoId = React.useId();
  const ctx = React.useContext(ColorPickerContext);
  return (
    <Popover
      baseId={`color-picker-${autoId}`}
      open={Boolean(ctx?.open)}
      minWidth={248}
      maxHeight={420}
      paddingPx={12}
      ariaLabel={t('Color picker')}
      onOpenChange={(next) => ctx?.setOpen(next)}
      trigger={trigger ?? <ColorPickerTrigger />}
    >
      {children ?? (
        <Stack gapPx={12}>
          <ColorArea />
          <ColorSlider channel="hue" />
          <ColorSlider channel="alpha" />
          <ColorField fullWidth />
        </Stack>
      )}
    </Popover>
  );
}

export const ColorPicker = Object.assign(ColorPickerRoot, {
  Trigger: ColorPickerTrigger,
  Popover: ColorPickerPopover,
});
