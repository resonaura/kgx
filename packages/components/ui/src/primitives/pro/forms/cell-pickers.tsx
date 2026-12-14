/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { KgxPopover } from '../../feedback.js';
import { useControllable } from '../../kit/controllable.js';
import { ColorModel, ColorPickerContext, parseColor, type ColorInput } from '../../color/utils.js';
import { ColorSwatch } from '../../color/swatch.js';
import { ListBoxContext } from '../../collection/listbox.js';
import { useCollectionSelection, type CollectionKey } from '../../collection/selection.js';
import { CellLabel, cellMaterial, type CellVariant } from './cell-controls.js';

interface CellSelectCtx {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly selected: CollectionKey | null;
  readonly isDisabled: boolean;
}

const CellSelectContext = React.createContext<CellSelectCtx | null>(null);

export interface CellSelectProps {
  readonly id?: string;
  readonly value?: CollectionKey | null;
  readonly defaultValue?: CollectionKey | null;
  readonly onChange?: (value: CollectionKey | null) => void;
  readonly isOpen?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly isDisabled?: boolean;
  readonly variant?: CellVariant;
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function CellSelectRoot({
  id,
  value: controlledValue,
  defaultValue = null,
  onChange,
  isOpen: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  isDisabled = false,
  variant = 'default',
  placement = 'bottom',
  className,
  style,
  children,
}: CellSelectProps): React.ReactElement {
  const { theme } = useKgxUi();
  const [open, setOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);
  const sel = useCollectionSelection({
    selectionMode: 'single',
    selectedKeys:
      controlledValue !== undefined
        ? controlledValue == null
          ? []
          : [controlledValue]
        : undefined,
    defaultSelectedKeys: defaultValue == null ? [] : [defaultValue],
    onSelectionChange: (keys) => {
      const next = keys === 'all' ? null : ([...keys][0] ?? null);
      onChange?.(next);
      setOpen(false);
    },
  });
  const selected = sel.selectedKeys === 'all' ? null : ([...sel.selectedKeys][0] ?? null);

  const nodes = React.Children.toArray(children);
  const popoverNode = nodes.find((n) => React.isValidElement(n) && n.type === CellSelectPopover);
  const triggerNode = nodes.find((n) => React.isValidElement(n) && n.type === CellSelectTrigger);

  return (
    <CellSelectContext.Provider value={{ open, setOpen, selected, isDisabled }}>
      <ListBoxContext.Provider
        value={{
          selectionMode: 'single',
          isSelected: sel.isSelected,
          isDisabled: sel.isDisabled,
          focusedKey: null,
          setFocusedKey: () => undefined,
          activateKey: (key) => {
            sel.toggleKey(key);
            setOpen(false);
          },
          registerKey: () => () => undefined,
          moveFocus: () => undefined,
        }}
      >
        <Box
          id={id}
          className={className}
          dataKind="cell-select"
          style={composeStyles(
            {
              layout: { width: pct(100), padding: insets(10, 14) },
              material: cellMaterial(variant),
              corners: corners(theme.palette.radii.card),
              border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
            },
            style,
          )}
        >
          <KgxPopover
            open={open}
            placement={placement}
            onOpenChange={setOpen}
            trigger={triggerNode ?? <CellSelectTrigger />}
          >
            {popoverNode}
          </KgxPopover>
        </Box>
      </ListBoxContext.Provider>
    </CellSelectContext.Provider>
  );
}

export function CellSelectTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(CellSelectContext);
  return (
    <Pressable
      ariaExpanded={ctx?.open}
      ariaHasPopup="listbox"
      disabled={ctx?.isDisabled}
      className={className}
      onActivate={() => ctx && !ctx.isDisabled && ctx.setOpen(!ctx.open)}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(10),
            width: pct(100),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: ctx?.isDisabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function CellSelectValue({
  placeholder = 'Select',
  className,
  style,
  children,
}: {
  readonly placeholder?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(CellSelectContext);
  return (
    <Text
      size={13.5}
      tone={ctx?.selected != null ? 'secondary' : 'muted'}
      className={className}
      style={style}
    >
      {children ?? (ctx?.selected != null ? String(ctx.selected) : placeholder)}
    </Text>
  );
}

export function CellSelectIndicator({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      className={className}
      style={composeStyles({ typography: { color: colorToken('textMuted') } }, style)}
    >
      <KgxIcon name="chevron-down" size={14} strokeWidth={1.75} />
    </Box>
  );
}

export function CellSelectPopover({
  className,
  style,
  children,
}: {
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  return (
    <Box
      className={className}
      style={composeStyles(
        {
          layout: { minWidth: px(180), padding: insets(4) },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(theme.palette.radii.panel),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export const CellSelect = Object.assign(CellSelectRoot, {
  Trigger: CellSelectTrigger,
  Label: CellLabel,
  Value: CellSelectValue,
  Indicator: CellSelectIndicator,
  Popover: CellSelectPopover,
});

export interface CellColorPickerProps {
  readonly id?: string;
  readonly value?: ColorInput;
  readonly defaultValue?: ColorInput;
  readonly onChange?: (color: ColorModel) => void;
  readonly isDisabled?: boolean;
  readonly variant?: CellVariant;
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function CellColorPickerRoot({
  id,
  value: controlledValue,
  defaultValue = '#3B82F6',
  onChange,
  isDisabled = false,
  variant = 'default',
  placement = 'bottom',
  className,
  style,
  children,
}: CellColorPickerProps): React.ReactElement {
  const { theme } = useKgxUi();
  const [color, setColor] = useControllable(
    controlledValue !== undefined ? parseColor(controlledValue) : undefined,
    parseColor(defaultValue),
    onChange,
  );
  const [open, setOpen] = React.useState(false);

  const nodes = React.Children.toArray(children);
  const popoverNode = nodes.find(
    (n) => React.isValidElement(n) && n.type === CellColorPickerPopover,
  );
  const triggerNode = nodes.find(
    (n) => React.isValidElement(n) && n.type === CellColorPickerTrigger,
  );

  return (
    <ColorPickerContext.Provider
      value={{ color, setColor, commitColor: () => undefined, open, setOpen, isDisabled }}
    >
      <Box
        id={id}
        className={className}
        dataKind="cell-color-picker"
        style={composeStyles(
          {
            layout: { width: pct(100), padding: insets(10, 14) },
            material: cellMaterial(variant),
            corners: corners(theme.palette.radii.card),
            border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          },
          style,
        )}
      >
        <KgxPopover
          open={open}
          placement={placement}
          onOpenChange={setOpen}
          trigger={triggerNode ?? <CellColorPickerTrigger />}
        >
          {popoverNode}
        </KgxPopover>
      </Box>
    </ColorPickerContext.Provider>
  );
}

export function CellColorPickerTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(ColorPickerContext);
  return (
    <Pressable
      ariaExpanded={ctx?.open}
      ariaHasPopup="dialog"
      disabled={ctx?.isDisabled}
      className={className}
      onActivate={() => ctx && !ctx.isDisabled && ctx.setOpen(!ctx.open)}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(10),
            width: pct(100),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: ctx?.isDisabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function CellColorPickerValueDisplay({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(ColorPickerContext);
  return (
    <Text mono size={12.5} tone="secondary" className={className} style={style}>
      {ctx?.color.toString('hex')}
    </Text>
  );
}

export function CellColorPickerSwatch(): React.ReactElement {
  const ctx = React.useContext(ColorPickerContext);
  return <ColorSwatch color={ctx?.color} size="sm" shape="circle" />;
}

export function CellColorPickerPopover({
  className,
  style,
  children,
}: {
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  return (
    <Box
      className={className}
      style={composeStyles(
        {
          layout: { minWidth: px(220), padding: insets(12) },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(theme.palette.radii.panel),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export const CellColorPicker = Object.assign(CellColorPickerRoot, {
  Trigger: CellColorPickerTrigger,
  Label: CellLabel,
  ValueDisplay: CellColorPickerValueDisplay,
  Swatch: CellColorPickerSwatch,
  Popover: CellColorPickerPopover,
});
