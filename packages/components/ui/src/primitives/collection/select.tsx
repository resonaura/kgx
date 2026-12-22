/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { selectContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { CONTROL_SIZES, type ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { KgxPopover } from '../feedback.js';
import { CloseButton } from '../kit/button/close.js';
import { compactPickerStyle, PickerIndicator, usePickerHover } from '../kit/picker/appearance.js';
import { useControllable, usePlatformControlSize } from '../kit/controllable.js';
import { Select as KitSelect, type SelectFieldProps as KitSelectProps } from '../kit/select.js';
import { FieldContext } from '../form/context.js';
import { ListBoxContext } from './listbox.js';
import { useCollectionSelection, type CollectionKey, type SelectionMode } from './selection.js';

interface SelectCompoundCtx {
  readonly id: string;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly selectionMode: SelectionMode;
  readonly selectedKeys: 'all' | Set<CollectionKey>;
  readonly labels: ReadonlyMap<CollectionKey, string>;
  readonly placeholder: string;
  readonly isDisabled: boolean;
  readonly isInvalid: boolean;
  readonly fullWidth: boolean;
  readonly size: ControlSize;
  readonly hover: ReturnType<typeof usePickerHover>;
  readonly clear: () => void;
}

const SelectCompoundContext = React.createContext<SelectCompoundCtx | null>(null);

export interface CompoundSelectProps<T extends string = string> extends Omit<
  KitSelectProps<T>,
  'items' | 'value' | 'defaultValue' | 'onChange'
> {
  readonly items?: KitSelectProps<T>['items'];
  readonly selectionMode?: 'single' | 'multiple';
  readonly value?: T | readonly T[] | null;
  readonly defaultValue?: T | readonly T[] | null;
  readonly onChange?: (value: T | T[] | null) => void;
  readonly onClear?: () => void;
  readonly isOpen?: boolean;
  readonly isDisabled?: boolean;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly disabledKeys?: Iterable<CollectionKey>;
  readonly fullWidth?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly children?: React.ReactNode;
}

/** One value from a list of items: the callback always gets a value. */
export interface SingleSelectProps<T extends string = string> extends Omit<
  CompoundSelectProps<T>,
  'items' | 'value' | 'defaultValue' | 'onChange' | 'multiple' | 'selectionMode' | 'children'
> {
  readonly items: KitSelectProps<T>['items'];
  readonly value?: T | null;
  readonly defaultValue?: T | null;
  readonly multiple?: false;
  readonly selectionMode?: 'single';
  readonly onChange?: (value: T) => void;
  readonly children?: undefined;
}

function SelectRoot<T extends string = string>(props: SingleSelectProps<T>): React.ReactElement;
function SelectRoot<T extends string = string>(props: CompoundSelectProps<T>): React.ReactElement;
function SelectRoot<T extends string = string>(props: CompoundSelectProps<T>): React.ReactElement {
  if (props.items !== undefined && props.children === undefined) {
    const flatProps: KitSelectProps<T> = {
      id: props.id,
      name: props.name,
      items: props.items,
      value: typeof props.value === 'string' ? props.value : undefined,
      defaultValue: typeof props.defaultValue === 'string' ? props.defaultValue : undefined,
      multiple: props.multiple ?? props.selectionMode === 'multiple',
      values: props.values ?? (Array.isArray(props.value) ? props.value : undefined),
      defaultValues:
        props.defaultValues ?? (Array.isArray(props.defaultValue) ? props.defaultValue : undefined),
      open: props.open ?? props.isOpen,
      defaultOpen: props.defaultOpen,
      placeholder: props.placeholder,
      disabled: props.disabled ?? props.isDisabled,
      required: props.required ?? props.isRequired,
      size: props.size ?? props.controlSize,
      'aria-label': props['aria-label'],
      'aria-invalid': props['aria-invalid'] ?? props.isInvalid,
      className: props.className,
      style: props.style,
      onChange: props.onChange ? (v) => props.onChange?.(v) : undefined,
      onValueChange: props.onValueChange,
      onMultiChange: (values) => {
        props.onMultiChange?.(values);
        props.onChange?.(values);
      },
      onOpenChange: props.onOpenChange,
    };
    return <KitSelect {...flatProps} />;
  }

  return <CompoundSelect {...props} />;
}

function CompoundSelect<T extends string>(props: CompoundSelectProps<T>) {
  const autoId = React.useId();
  const {
    id: explicitId,
    name,
    selectionMode = props.multiple ? 'multiple' : 'single',
    value: controlledValue,
    defaultValue,
    onChange,
    onClear,
    isOpen,
    open: openProp,
    defaultOpen = false,
    onOpenChange,
    placeholder = 'Select an option',
    disabled,
    isDisabled,
    required,
    isRequired,
    isInvalid = false,
    disabledKeys,
    fullWidth = false,
    size: explicitSize,
    className,
    style,
    children,
  } = props;

  const size = usePlatformControlSize(explicitSize ?? props.controlSize);
  const id = explicitId ?? autoId;
  const effDisabled = Boolean(isDisabled ?? disabled);
  const [open, setOpen] = useControllable(isOpen ?? openProp, defaultOpen, onOpenChange);

  const hover = usePickerHover(effDisabled, open);
  const toInitialSet = (v: T | readonly T[] | null | undefined): Set<CollectionKey> => {
    if (v == null) return new Set();
    if (Array.isArray(v)) return new Set(v);
    return new Set([v as T]);
  };

  const sel = useCollectionSelection({
    selectionMode,
    selectedKeys: controlledValue !== undefined ? toInitialSet(controlledValue) : undefined,
    defaultSelectedKeys: toInitialSet(defaultValue),
    disabledKeys,
    onSelectionChange: (keys) => {
      const arr = keys === 'all' ? [] : ([...keys] as T[]);
      if (selectionMode === 'multiple') {
        onChange?.(arr);
      } else {
        onChange?.(arr[0] ?? null);
        setOpen(false);
      }
    },
  });

  const labelsRef = React.useRef(new Map<CollectionKey, string>());
  const [focusedKey, setFocusedKey] = React.useState<CollectionKey | null>(null);
  const orderRef = React.useRef<Array<{ key: CollectionKey; disabled: boolean }>>([]);

  const registerKey = React.useCallback((key: CollectionKey, itemDisabled: boolean) => {
    const idx = orderRef.current.findIndex((e) => e.key === key);
    if (idx >= 0) orderRef.current[idx] = { key, disabled: itemDisabled };
    else orderRef.current.push({ key, disabled: itemDisabled });
    if (!labelsRef.current.has(key)) labelsRef.current.set(key, String(key));
    return () => {
      orderRef.current = orderRef.current.filter((e) => e.key !== key);
    };
  }, []);

  const clear = () => {
    if (effDisabled) return;
    sel.clearSelection();
    onChange?.(selectionMode === 'multiple' ? [] : null);
    onClear?.();
  };

  const nodes = React.Children.toArray(children);
  const popoverNode = nodes.find((n) => React.isValidElement(n) && n.type === SelectPopover);
  const triggerNode = nodes.find((n) => React.isValidElement(n) && n.type === SelectTrigger);
  const otherNodes = nodes.filter((n) => n !== popoverNode && n !== triggerNode);

  return (
    <FieldContext.Provider
      value={{
        id,
        labelId: `${id}-label`,
        descriptionId: `${id}-desc`,
        errorId: `${id}-error`,
        name,
        isDisabled: effDisabled,
        isReadOnly: false,
        isRequired: Boolean(isRequired ?? required),
        isInvalid,
        validationErrors: [],
        fullWidth,
      }}
    >
      <SelectCompoundContext.Provider
        value={{
          id,
          open,
          setOpen,
          selectionMode,
          selectedKeys: sel.selectedKeys,
          labels: labelsRef.current,
          placeholder,
          isDisabled: effDisabled,
          isInvalid,
          fullWidth,
          size,
          hover,
          clear,
        }}
      >
        <ListBoxContext.Provider
          value={{
            selectionMode,
            isSelected: sel.isSelected,
            isDisabled: sel.isDisabled,
            focusedKey,
            setFocusedKey,
            activateKey: (key) => {
              sel.toggleKey(key);
              if (selectionMode === 'single') setOpen(false);
            },
            registerKey,
            moveFocus: () => undefined,
          }}
        >
          <Stack
            id={id}
            gapPx={6}
            className={className}
            dataKind="select"
            style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
          >
            {otherNodes}
            <KgxPopover
              open={open}
              placement="bottom"
              onOpenChange={setOpen}
              trigger={
                triggerNode ?? (
                  <SelectTrigger>
                    <SelectValue />
                    <SelectIndicator />
                  </SelectTrigger>
                )
              }
            >
              {popoverNode}
            </KgxPopover>
          </Stack>
        </ListBoxContext.Provider>
      </SelectCompoundContext.Provider>
    </FieldContext.Provider>
  );
}

export function SelectTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const ctx = React.useContext(SelectCompoundContext);
  const skin = useSkin(selectContract.name);
  const dim = CONTROL_SIZES[ctx?.size ?? 'md'];
  return (
    <Pressable
      ariaExpanded={ctx?.open}
      onPointerEnter={ctx?.hover.onPointerEnter}
      onPointerLeave={ctx?.hover.onPointerLeave}
      ariaHasPopup="listbox"
      disabled={ctx?.isDisabled}
      className={className}
      dataKind="select-trigger"
      onActivate={() => ctx && !ctx.isDisabled && ctx.setOpen(!ctx.open)}
      style={composeStyles(
        skin.style(
          'field',
          ctx?.size === 'sm'
            ? compactPickerStyle(ctx.hover.active, ctx.isDisabled, ctx.isInvalid)
            : {
                layout: {
                  display: 'inline-flex',
                  direction: 'row',
                  alignItems: 'center',
                  justifyContent: 'between',
                  gap: px(8),
                  minHeight: px(dim.height),
                  minWidth: px(180),
                  padding: insets(0, 12),
                  ...(ctx?.fullWidth ? { width: pct(100) } : {}),
                },
                material: new SolidMaterial(colorToken('card')),
                corners: corners(theme.palette.radii.field),
                border: {
                  width: 1,
                  style: 'solid',
                  color: ctx?.isInvalid ? colorToken('critical') : colorToken('border'),
                },
                opacity: ctx?.isDisabled ? 0.5 : 1,
                cursor: ctx?.isDisabled ? 'default' : 'pointer',
              },
          ['field', 'card'],
        ),
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function SelectValue({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?:
    | React.ReactNode
    | ((state: {
        readonly isPlaceholder: boolean;
        readonly selectedItems: readonly CollectionKey[];
      }) => React.ReactNode);
}): React.ReactElement {
  const ctx = React.useContext(SelectCompoundContext);
  const keys = ctx && ctx.selectedKeys !== 'all' ? [...ctx.selectedKeys] : [];
  const isPlaceholder = keys.length === 0;
  const text = isPlaceholder
    ? (ctx?.placeholder ?? '')
    : keys.map((k) => ctx?.labels.get(k) ?? String(k)).join(', ');
  if (typeof children === 'function') {
    return (
      <Box className={className} style={style}>
        {children({ isPlaceholder, selectedItems: keys })}
      </Box>
    );
  }
  return (
    <Text
      size={ctx?.size === 'sm' ? 13 : 13.5}
      tone={isPlaceholder ? 'muted' : 'primary'}
      className={className}
      style={composeStyles(
        {
          layout: { flexGrow: 1, minWidth: px(0), overflow: 'hidden' },
          typography: { align: ctx?.size === 'sm' ? 'right' : 'left', truncate: true, maxLines: 1 },
        },
        style,
      )}
    >
      {children ?? text}
    </Text>
  );
}

export function SelectIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(SelectCompoundContext);
  if (ctx?.size === 'sm')
    return (
      <PickerIndicator active={ctx.hover.active} className={className} style={style}>
        {children}
      </PickerIndicator>
    );
  return (
    <Box
      ariaHidden
      className={className}
      style={composeStyles(
        {
          typography: { color: colorToken('textMuted') },
          transform: ctx?.open ? { rotateDeg: 180 } : undefined,
          transitionMs: 140,
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="chevron-down" size={14} strokeWidth={1.75} />}
    </Box>
  );
}

export function SelectClearButton({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement | null {
  const ctx = React.useContext(SelectCompoundContext);
  const hasValue = ctx && ctx.selectedKeys !== 'all' && ctx.selectedKeys.size > 0;
  if (!hasValue || ctx.isDisabled) return null;
  return (
    <Box stopPropagation onPress={() => ctx.clear()}>
      <CloseButton
        size="sm"
        aria-label="Clear selection"
        className={className}
        style={style}
        onPress={() => ctx.clear()}
      />
    </Box>
  );
}

export function SelectPopover({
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
      dataKind="select-popover"
      style={composeStyles(
        {
          layout: { minWidth: px(200), maxHeight: px(280), overflow: 'auto', padding: insets(4) },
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

export const Select = Object.assign(SelectRoot, {
  Trigger: SelectTrigger,
  Value: SelectValue,
  Indicator: SelectIndicator,
  ClearButton: SelectClearButton,
  Popover: SelectPopover,
});
