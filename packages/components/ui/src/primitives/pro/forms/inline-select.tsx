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
import { layerSurface } from '../../../styles/feedback.js';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Select as KitSelect, type SelectFieldItem } from '../../kit/select.js';
import { KgxPopover } from '../../feedback.js';
import { ListBoxContext } from '../../collection/listbox.js';
import { useCollectionSelection, type CollectionKey } from '../../collection/selection.js';
import { useSay } from '../../provider/language.js';

interface InlineSelectCtx {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly selected: readonly CollectionKey[];
}

const InlineSelectContext = React.createContext<InlineSelectCtx | null>(null);

export interface InlineSelectProps {
  readonly id?: string;
  readonly selectionMode?: 'single' | 'multiple';
  readonly value?: CollectionKey | readonly CollectionKey[] | null;
  readonly defaultValue?: CollectionKey | readonly CollectionKey[] | null;
  readonly onChange?: (value: CollectionKey | CollectionKey[] | null) => void;
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function InlineSelectRoot({
  id,
  selectionMode = 'single',
  value: controlledValue,
  defaultValue,
  onChange,
  placement = 'bottom',
  className,
  style,
  children,
}: InlineSelectProps): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const toKeys = (v: CollectionKey | readonly CollectionKey[] | null | undefined) =>
    v == null ? [] : Array.isArray(v) ? v : [v];
  const sel = useCollectionSelection({
    selectionMode,
    selectedKeys: controlledValue !== undefined ? toKeys(controlledValue) : undefined,
    defaultSelectedKeys: toKeys(defaultValue),
    onSelectionChange: (keys) => {
      const arr = keys === 'all' ? [] : [...keys];
      if (selectionMode === 'multiple') onChange?.(arr);
      else {
        onChange?.(arr[0] ?? null);
        setOpen(false);
      }
    },
  });
  const selected = sel.selectedKeys === 'all' ? [] : [...sel.selectedKeys];
  const nodes = React.Children.toArray(children);
  const popoverNode = nodes.find((n) => React.isValidElement(n) && n.type === InlineSelectPopover);
  const triggerNode = nodes.find((n) => React.isValidElement(n) && n.type === InlineSelectTrigger);

  return (
    <InlineSelectContext.Provider value={{ open, setOpen, selected }}>
      <ListBoxContext.Provider
        value={{
          selectionMode,
          isSelected: sel.isSelected,
          isDisabled: sel.isDisabled,
          focusedKey: null,
          setFocusedKey: () => undefined,
          activateKey: (k) => {
            sel.toggleKey(k);
            if (selectionMode === 'single') setOpen(false);
          },
          registerKey: () => () => undefined,
          moveFocus: () => undefined,
        }}
      >
        <Box id={id} className={className} dataKind="inline-select" style={style}>
          <KgxPopover
            open={open}
            placement={placement}
            bare
            onOpenChange={setOpen}
            trigger={
              triggerNode ?? (
                <InlineSelectTrigger>
                  <InlineSelectValue />
                  <InlineSelectIndicator />
                </InlineSelectTrigger>
              )
            }
          >
            {popoverNode}
          </KgxPopover>
        </Box>
      </ListBoxContext.Provider>
    </InlineSelectContext.Provider>
  );
}

export function InlineSelectTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(InlineSelectContext);
  return (
    <Pressable
      ariaExpanded={ctx?.open}
      ariaHasPopup="listbox"
      className={className}
      onActivate={() => ctx?.setOpen(!ctx.open)}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            padding: insets(4, 8),
          },
          material: new SolidMaterial(transparentColor),
          corners: corners(8),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
          states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function InlineSelectValue({
  placeholder: ownPlaceholder,
  className,
  style,
  children,
}: {
  readonly placeholder?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Select');
  const ctx = React.useContext(InlineSelectContext);
  const text = ctx && ctx.selected.length > 0 ? ctx.selected.join(', ') : placeholder;
  return (
    <Text size={13.5} weight={500} tone="primary" className={className} style={style}>
      {children ?? text}
    </Text>
  );
}

export function InlineSelectIndicator({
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
      <KgxIcon name="chevron-down" size={13} strokeWidth={1.75} />
    </Box>
  );
}

export function InlineSelectPopover({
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
          ...layerSurface(theme),
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export const InlineSelect = Object.assign(InlineSelectRoot, {
  Trigger: InlineSelectTrigger,
  Value: InlineSelectValue,
  Indicator: InlineSelectIndicator,
  Popover: InlineSelectPopover,
});

export interface NativeSelectProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onChange?: (value: string) => void;
  readonly isDisabled?: boolean;
  readonly isInvalid?: boolean;
  readonly fullWidth?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function collectSelectItems(node: React.ReactNode): SelectFieldItem[] {
  const items: SelectFieldItem[] = [];
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement<Record<string, unknown>>(child)) return;
    if (child.type === NativeSelectOption) {
      const value = String(child.props.value ?? '');
      const label = typeof child.props.children === 'string' ? child.props.children : value;
      items.push({ value, label, disabled: Boolean(child.props.disabled) });
    } else if (child.props.children !== undefined) {
      items.push(...collectSelectItems(child.props.children as React.ReactNode));
    }
  });
  return items;
}

function NativeSelectRoot({
  id,
  name,
  value,
  defaultValue,
  onChange,
  isDisabled = false,
  isInvalid = false,
  fullWidth = false,
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: NativeSelectProps): React.ReactElement {
  const items = React.useMemo(() => collectSelectItems(children), [children]);
  return (
    <KitSelect
      id={id}
      name={name}
      items={items}
      value={value}
      defaultValue={defaultValue ?? items[0]?.value}
      disabled={isDisabled}
      aria-label={ariaLabel}
      aria-invalid={isInvalid}
      className={className}
      style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
      onChange={onChange}
    />
  );
}

export function NativeSelectTrigger({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <>{children}</>;
}

export function NativeSelectIndicator(): React.ReactElement | null {
  return null;
}

export function NativeSelectOption(_props: {
  readonly value: string;
  readonly disabled?: boolean;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  return null;
}

export function NativeSelectOptGroup({
  children,
}: {
  readonly label: string;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <>{children}</>;
}

export const NativeSelect = Object.assign(NativeSelectRoot, {
  Trigger: NativeSelectTrigger,
  Indicator: NativeSelectIndicator,
  Option: NativeSelectOption,
  OptGroup: NativeSelectOptGroup,
});
