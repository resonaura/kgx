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
import { inputContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { layerSurface } from '../../styles/feedback.js';
import { composeStyles } from '../../styles/sheet.js';
import { CONTROL_SIZES, type ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, Stack, Text, TextInput } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { KgxPopover } from '../feedback.js';
import { FieldDoor } from '../kit/picker/field.js';
import { useControllable } from '../kit/controllable.js';
import { FieldContext } from '../form/context.js';
import { ListBoxContext } from './listbox.js';
import { useRingAround } from './ring.js';
import { useCollectionSelection, type CollectionKey, type SelectionMode } from './selection.js';
import { useSay } from '../provider/language.js';

interface ComboCtx {
  readonly id: string;
  readonly inputValue: string;
  readonly setInputValue: (val: string) => void;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly selectedKeys: 'all' | Set<CollectionKey>;
  readonly selectionMode: SelectionMode;
  readonly placeholder: string;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly fullWidth: boolean;
  readonly size: ControlSize;
  readonly clear: () => void;
}

export const ComboBoxContext = React.createContext<ComboCtx | null>(null);

const COMBO_SLOTS = new WeakMap<object, 'popover' | 'trigger'>();

export function registerComboSlot(component: object, role: 'popover' | 'trigger'): void {
  COMBO_SLOTS.set(component, role);
}

function hasComboSlot(node: React.ReactNode, role: 'popover' | 'trigger'): boolean {
  return (
    React.isValidElement(node) &&
    typeof node.type === 'function' &&
    COMBO_SLOTS.get(node.type) === role
  );
}

/** What the field says while it is empty, wherever in the group somebody has put it. */
function placeholderIn(node: React.ReactNode): string | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<{ placeholder?: unknown; children?: React.ReactNode }>(child))
      continue;
    const { placeholder, children } = child.props;
    const found = typeof placeholder === 'string' ? placeholder : placeholderIn(children);
    if (found) return found;
  }
  return undefined;
}

/** The field is in the popover, which has just opened to type into it. */
const TypedHere = React.createContext(false);

export interface ComboBoxProps {
  readonly id?: string;
  readonly name?: string;
  readonly inputValue?: string;
  readonly defaultInputValue?: string;
  readonly onInputChange?: (value: string) => void;
  readonly selectionMode?: 'single' | 'multiple';
  readonly selectedKey?: CollectionKey | null;
  readonly defaultSelectedKey?: CollectionKey | null;
  readonly onSelectionChange?: (key: CollectionKey | null | Set<CollectionKey>) => void;
  readonly value?: CollectionKey | readonly CollectionKey[] | null;
  readonly defaultValue?: CollectionKey | readonly CollectionKey[] | null;
  readonly onChange?: (value: CollectionKey | readonly CollectionKey[] | null) => void;
  readonly disabledKeys?: Iterable<CollectionKey>;
  readonly allowsCustomValue?: boolean;
  readonly allowsEmptyCollection?: boolean;
  readonly menuTrigger?: 'focus' | 'input' | 'manual';
  readonly placeholder?: string;
  readonly isOpen?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly fullWidth?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly size?: ControlSize;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function ComboBoxRoot({
  id: explicitId,
  name,
  inputValue: controlledInput,
  defaultInputValue = '',
  onInputChange,
  selectionMode = 'single',
  selectedKey,
  defaultSelectedKey,
  onSelectionChange,
  value,
  defaultValue,
  onChange,
  disabledKeys,
  menuTrigger = 'input',
  placeholder: ownPlaceholder,
  isOpen: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  isDisabled = false,
  isReadOnly = false,
  isRequired = false,
  isInvalid = false,
  fullWidth = false,
  size = 'md',
  className,
  style,
  children,
}: ComboBoxProps): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Search or select...');
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const [inputValue, setInputValueRaw] = useControllable(
    controlledInput,
    defaultInputValue,
    onInputChange,
  );
  const [open, setOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);

  const initialSel = React.useMemo(() => {
    const src = defaultValue ?? defaultSelectedKey;
    if (src == null) return new Set<CollectionKey>();
    return Array.isArray(src) ? new Set(src) : new Set([src]);
  }, [defaultSelectedKey, defaultValue]);

  const controlledSel = React.useMemo(() => {
    const src = value !== undefined ? value : selectedKey;
    if (src === undefined) return undefined;
    if (src === null) return new Set<CollectionKey>();
    return Array.isArray(src) ? new Set(src) : new Set([src]);
  }, [selectedKey, value]);

  const sel = useCollectionSelection({
    selectionMode,
    selectedKeys: controlledSel,
    defaultSelectedKeys: initialSel,
    disabledKeys,
    onSelectionChange: (keys) => {
      const arr = keys === 'all' ? [] : [...keys];
      if (selectionMode === 'multiple') {
        onSelectionChange?.(new Set(arr));
        onChange?.(arr);
      } else {
        const picked = arr[0] ?? null;
        onSelectionChange?.(picked);
        onChange?.(picked);
        if (picked != null) setInputValueRaw(String(picked));
        setOpen(false);
      }
    },
  });

  const [focusedKey, setFocusedKey] = React.useState<CollectionKey | null>(null);
  const setInputValue = (next: string) => {
    setInputValueRaw(next);
    if (menuTrigger === 'input' || menuTrigger === 'focus') setOpen(true);
  };

  const clear = () => {
    if (isDisabled || isReadOnly) return;
    setInputValueRaw('');
    sel.clearSelection();
    onSelectionChange?.(selectionMode === 'multiple' ? new Set() : null);
    onChange?.(selectionMode === 'multiple' ? [] : null);
  };

  const nodes = React.Children.toArray(children);
  const popoverNode = nodes.find(
    (n) => (React.isValidElement(n) && n.type === ComboBoxPopover) || hasComboSlot(n, 'popover'),
  );
  const inputNode = nodes.find(
    (n) => (React.isValidElement(n) && n.type === ComboBoxInputGroup) || hasComboSlot(n, 'trigger'),
  );
  const otherNodes = nodes.filter((n) => n !== popoverNode && n !== inputNode);
  const field = inputNode ?? (
    <ComboBoxInputGroup>
      <ComboBoxInput />
      <ComboBoxTrigger />
    </ComboBoxInputGroup>
  );
  const { theme, contentHost } = useKgxUi();
  const inLayer = contentHost.popoverTakesKeyboard === true;

  return (
    <FieldContext.Provider
      value={{
        id,
        labelId: `${id}-label`,
        descriptionId: `${id}-desc`,
        errorId: `${id}-error`,
        name,
        value: inputValue,
        onValueChange: setInputValue,
        isDisabled,
        isReadOnly,
        isRequired,
        isInvalid,
        validationErrors: [],
        fullWidth,
      }}
    >
      <ComboBoxContext.Provider
        value={{
          id,
          inputValue,
          setInputValue,
          open,
          setOpen,
          selectedKeys: sel.selectedKeys,
          selectionMode,
          placeholder,
          isDisabled,
          isReadOnly,
          isInvalid,
          fullWidth,
          size,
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
            activateKey: (key) => sel.toggleKey(key),
            registerKey: () => () => undefined,
            moveFocus: () => undefined,
          }}
        >
          <Stack
            id={id}
            gapPx={6}
            className={className}
            dataKind="combobox"
            style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
          >
            {otherNodes}
            <KgxPopover
              open={open}
              placement="bottom"
              bare
              onOpenChange={setOpen}
              trigger={
                inLayer ? (
                  <FieldDoor
                    label={placeholderIn(field) ?? placeholder}
                    open={open}
                    radiusPx={theme.palette.radii.field}
                    disabled={isDisabled || isReadOnly}
                    onOpen={() => setOpen(true)}
                  >
                    {field}
                  </FieldDoor>
                ) : (
                  field
                )
              }
            >
              {inLayer && <TypedHere.Provider value>{field}</TypedHere.Provider>}
              {popoverNode}
            </KgxPopover>
          </Stack>
        </ListBoxContext.Provider>
      </ComboBoxContext.Provider>
    </FieldContext.Provider>
  );
}

export function ComboBoxInputGroup({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const cb = React.useContext(ComboBoxContext);
  const skin = useSkin(inputContract.name, { size: cb?.size ?? 'md' });
  const dim = CONTROL_SIZES[cb?.size ?? 'md'];
  const { ring, listeners } = useRingAround();
  return (
    <Row
      {...listeners}
      role="group"
      gapPx={6}
      align="center"
      className={className}
      dataKind="combobox-input-group"
      style={composeStyles(
        skin.style(
          'field',
          {
            layout: {
              display: 'inline-flex',
              direction: 'row',
              alignItems: 'center',
              minHeight: px(dim.height),
              minWidth: px(200),
              padding: insets(0, 8),
              ...(cb?.fullWidth ? { width: pct(100) } : {}),
            },
            material: new SolidMaterial(colorToken('card')),
            corners: corners(theme.palette.radii.field),
            border: {
              width: 1,
              style: 'solid',
              color: cb?.isInvalid ? colorToken('critical') : colorToken('border'),
            },
            opacity: cb?.isDisabled ? 0.5 : 1,
          },
          ['field', 'card'],
        ),
        ring,
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function ComboBoxInput({
  placeholder,
  className,
  style,
}: {
  readonly placeholder?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const cb = React.useContext(ComboBoxContext);
  const autoFocus = React.useContext(TypedHere);
  return (
    <TextInput
      autoFocus={autoFocus}
      role="combobox"
      value={cb?.inputValue ?? ''}
      placeholder={placeholder ?? cb?.placeholder}
      disabled={cb?.isDisabled}
      readOnly={cb?.isReadOnly}
      ariaExpanded={cb?.open}
      ariaAutoComplete="list"
      className={className}
      style={composeStyles(
        {
          layout: { flexGrow: 1, minWidth: px(0), width: pct(100), padding: insets(6, 2) },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { size: 13.5, color: colorToken('textPrimary') },
        },
        style,
      )}
      onChange={(next) => cb?.setInputValue(next)}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') cb?.setOpen(false);
        else if (ev.key === 'ArrowDown') cb?.setOpen(true);
      }}
    />
  );
}

export function ComboBoxValue({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const cb = React.useContext(ComboBoxContext);
  const keys = cb && cb.selectedKeys !== 'all' ? [...cb.selectedKeys] : [];
  return (
    <Text
      size={13.5}
      tone={keys.length > 0 ? 'primary' : 'muted'}
      className={className}
      style={style}
    >
      {children ?? (keys.length > 0 ? keys.join(', ') : cb?.placeholder)}
    </Text>
  );
}

export function ComboBoxTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const cb = React.useContext(ComboBoxContext);
  return (
    <Pressable
      ariaLabel={t('Toggle options')}
      ariaExpanded={cb?.open}
      disabled={cb?.isDisabled}
      className={className}
      dataKind="combobox-trigger"
      onActivate={() => cb && !cb.isDisabled && cb.setOpen(!cb.open)}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(24),
            height: px(24),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { color: colorToken('textMuted') },
          cursor: cb?.isDisabled ? 'default' : 'pointer',
          transform: cb?.open ? { rotateDeg: 180 } : undefined,
          transitionMs: 140,
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="chevron-down" size={14} strokeWidth={1.75} />}
    </Pressable>
  );
}

export function ComboBoxPopover({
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
      dataKind="combobox-popover"
      style={composeStyles(
        {
          layout: { minWidth: px(220), maxHeight: px(280), overflow: 'auto', padding: insets(4) },
          ...layerSurface(theme),
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export const ComboBox = Object.assign(ComboBoxRoot, {
  InputGroup: ComboBoxInputGroup,
  Input: ComboBoxInput,
  Value: ComboBoxValue,
  Trigger: ComboBoxTrigger,
  Popover: ComboBoxPopover,
});
