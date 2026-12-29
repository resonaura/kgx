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
import type { HostKeyEvent } from '@kgx/host';
import { popoverContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { KgxSpinner } from '../spinner.js';
import { useCollectionSelection, type CollectionKey, type SelectionMode } from './selection.js';
import { useSay } from '../provider/language.js';

export interface ListBoxItemRenderState {
  readonly isSelected: boolean;
  readonly isDisabled: boolean;
  readonly isFocused: boolean;
}

interface ListBoxCtx {
  readonly selectionMode: SelectionMode;
  readonly isSelected: (key: CollectionKey) => boolean;
  readonly isDisabled: (key: CollectionKey) => boolean;
  readonly focusedKey: CollectionKey | null;
  readonly setFocusedKey: (key: CollectionKey | null) => void;
  readonly activateKey: (key: CollectionKey) => void;
  readonly registerKey: (key: CollectionKey, disabled: boolean) => () => void;
  readonly moveFocus: (current: CollectionKey, dir: 1 | -1 | 'first' | 'last') => void;
}

export const ListBoxContext = React.createContext<ListBoxCtx | null>(null);
const ListBoxItemContext = React.createContext<ListBoxItemRenderState | null>(null);

export interface ListBoxProps<T = unknown> {
  readonly id?: string;
  readonly items?: readonly T[];
  readonly selectionMode?: SelectionMode;
  readonly selectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly defaultSelectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly onSelectionChange?: (keys: 'all' | Set<CollectionKey>) => void;
  readonly disabledKeys?: Iterable<CollectionKey>;
  readonly disallowEmptySelection?: boolean;
  readonly onAction?: (key: CollectionKey) => void;
  readonly variant?: 'default' | 'secondary';
  readonly renderEmptyState?: () => React.ReactNode;
  readonly 'aria-label'?: string;
  readonly 'aria-labelledby'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((item: T) => React.ReactNode);
}

function renderDefaultListBoxItem(item: unknown, idx: number): React.ReactElement {
  if (typeof item === 'string' || typeof item === 'number') {
    return (
      <ListBoxItem key={String(item)} id={item} textValue={String(item)}>
        {String(item)}
      </ListBoxItem>
    );
  }
  const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
  const rawId = rec?.id ?? rec?.key ?? rec?.value;
  const itemId: CollectionKey =
    typeof rawId === 'string' || typeof rawId === 'number' ? rawId : idx;
  const rawLabel = rec?.label ?? rec?.name ?? rec?.title ?? rec?.textValue ?? String(itemId);
  const label: React.ReactNode =
    typeof rawLabel === 'string' || typeof rawLabel === 'number' || React.isValidElement(rawLabel)
      ? rawLabel
      : String(itemId);
  const textValue =
    typeof rec?.textValue === 'string'
      ? rec.textValue
      : typeof rawLabel === 'string' || typeof rawLabel === 'number'
        ? String(rawLabel)
        : String(itemId);
  const disabled = Boolean(rec?.disabled ?? rec?.isDisabled);
  return (
    <ListBoxItem key={String(itemId)} id={itemId} textValue={textValue} isDisabled={disabled}>
      {label}
    </ListBoxItem>
  );
}

function ListBoxRoot<T = unknown>({
  id,
  items,
  selectionMode = 'none',
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  disabledKeys,
  disallowEmptySelection = false,
  onAction,
  variant = 'default',
  renderEmptyState,
  'aria-label': ownAriaLabel,
  'aria-labelledby': ariaLabelledBy,
  className,
  style,
  children,
}: ListBoxProps<T>): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('List');
  const { theme } = useKgxUi();
  const sel = useCollectionSelection({
    selectionMode,
    selectedKeys,
    defaultSelectedKeys,
    disabledKeys,
    disallowEmptySelection,
    onSelectionChange,
  });
  const [focusedKey, setFocusedKey] = React.useState<CollectionKey | null>(null);
  const orderRef = React.useRef<Array<{ key: CollectionKey; disabled: boolean }>>([]);

  const registerKey = React.useCallback((key: CollectionKey, disabled: boolean) => {
    const idx = orderRef.current.findIndex((e) => e.key === key);
    if (idx >= 0) orderRef.current[idx] = { key, disabled };
    else orderRef.current.push({ key, disabled });
    return () => {
      orderRef.current = orderRef.current.filter((e) => e.key !== key);
    };
  }, []);

  const moveFocus = React.useCallback((current: CollectionKey, dir: 1 | -1 | 'first' | 'last') => {
    const enabled = orderRef.current.filter((e) => !e.disabled);
    if (enabled.length === 0) return;
    if (dir === 'first') {
      setFocusedKey(enabled[0]!.key);
      return;
    }
    if (dir === 'last') {
      setFocusedKey(enabled[enabled.length - 1]!.key);
      return;
    }
    const pos = enabled.findIndex((e) => e.key === current);
    const next = enabled[(pos + dir + enabled.length) % enabled.length];
    if (next) setFocusedKey(next.key);
  }, []);

  const activateKey = React.useCallback(
    (key: CollectionKey) => {
      if (sel.isDisabled(key)) return;
      if (selectionMode !== 'none') sel.toggleKey(key);
      onAction?.(key);
    },
    [onAction, sel, selectionMode],
  );

  const renderedChildren =
    typeof children === 'function' && items
      ? items.map((item, idx) => <React.Fragment key={idx}>{children(item)}</React.Fragment>)
      : typeof children === 'function'
        ? null
        : children !== undefined
          ? children
          : items
            ? items.map((item, idx) => renderDefaultListBoxItem(item, idx))
            : null;

  const isEmpty = items !== undefined && items.length === 0;

  return (
    <ListBoxContext.Provider
      value={{
        selectionMode,
        isSelected: sel.isSelected,
        isDisabled: sel.isDisabled,
        focusedKey,
        setFocusedKey,
        activateKey,
        registerKey,
        moveFocus,
      }}
    >
      <Stack
        id={id}
        role="listbox"
        ariaLabel={ariaLabel}
        ariaLabelledBy={ariaLabelledBy}
        ariaMultiSelectable={selectionMode === 'multiple' ? true : undefined}
        gapPx={2}
        className={className}
        dataKind="listbox"
        style={composeStyles(
          {
            layout: { width: pct(100), padding: insets(4) },
            material: new SolidMaterial(
              variant === 'secondary' ? colorToken('surfaceSecondary') : transparentColor,
            ),
            corners: corners(theme.palette.radii.card),
          },
          style,
        )}
      >
        {isEmpty && renderEmptyState ? renderEmptyState() : renderedChildren}
      </Stack>
    </ListBoxContext.Provider>
  );
}

export interface ListBoxItemProps {
  readonly id: CollectionKey;
  readonly textValue?: string;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onAction?: () => void;
  readonly children?: React.ReactNode | ((state: ListBoxItemRenderState) => React.ReactNode);
}

export function ListBoxItem({
  id,
  textValue,
  isDisabled = false,
  className,
  style,
  onAction,
  children,
}: ListBoxItemProps): React.ReactElement {
  const { theme } = useKgxUi();
  const lb = React.useContext(ListBoxContext);
  const disabled = Boolean(isDisabled || lb?.isDisabled(id));
  const isSelected = Boolean(lb?.isSelected(id));
  const isFocused = lb?.focusedKey === id;
  const skin = useSkin(popoverContract.name, {
    state: isSelected ? 'selected' : isFocused ? 'active' : 'idle',
  });

  const registerKey = lb?.registerKey;
  React.useEffect(() => registerKey?.(id, disabled), [disabled, id, registerKey]);

  const state: ListBoxItemRenderState = { isSelected, isDisabled: disabled, isFocused };

  const handleKeyDown = (event: HostKeyEvent) => {
    if (!lb) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      lb.moveFocus(id, 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      lb.moveFocus(id, -1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      lb.moveFocus(id, 'first');
    } else if (event.key === 'End') {
      event.preventDefault();
      lb.moveFocus(id, 'last');
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!disabled) {
        lb.activateKey(id);
        onAction?.();
      }
    }
  };

  return (
    <ListBoxItemContext.Provider value={state}>
      <Pressable
        id={String(id)}
        role="option"
        ariaSelected={lb?.selectionMode !== 'none' ? isSelected : undefined}
        ariaLabel={textValue}
        disabled={disabled}
        className={className}
        dataKind="listbox-item"
        dataAttrs={{ selected: isSelected ? 'true' : undefined }}
        onFocus={() => lb?.setFocusedKey(id)}
        onPointerEnter={() => lb?.setFocusedKey(id)}
        onActivate={() => {
          if (disabled) return;
          lb?.activateKey(id);
          onAction?.();
        }}
        onKeyDown={handleKeyDown}
        style={composeStyles(
          skin.style('option', {
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              gap: px(10),
              width: pct(100),
              minHeight: px(34),
              padding: insets(6, 10),
            },
            material: new SolidMaterial(
              isSelected ? colorToken('selectionHighlight') : transparentColor,
            ),
            corners: corners(theme.palette.radii.control),
            border: { width: 0, style: 'none', color: transparentColor },
            opacity: disabled ? 0.4 : 1,
            cursor: disabled ? 'default' : 'pointer',
            states: disabled
              ? undefined
              : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
          }),
          style,
        )}
      >
        {typeof children === 'function' ? (
          children(state)
        ) : typeof children === 'string' || typeof children === 'number' ? (
          <>
            <Text
              size={13.5}
              weight={isSelected ? 600 : 400}
              tone="primary"
              style={{ layout: { flexGrow: 1 } }}
            >
              {children}
            </Text>
            {lb?.selectionMode !== 'none' && <ListBoxItemIndicator />}
          </>
        ) : (
          children
        )}
      </Pressable>
    </ListBoxItemContext.Provider>
  );
}

export function ListBoxItemIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: ListBoxItemRenderState) => React.ReactNode);
}): React.ReactElement | null {
  const item = React.useContext(ListBoxItemContext);
  if (!item?.isSelected) return null;
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="listbox-item-indicator"
      style={composeStyles(
        { layout: { flexShrink: 0 }, typography: { color: colorToken('accent') } },
        style,
      )}
    >
      {typeof children === 'function'
        ? children(item)
        : (children ?? <KgxIcon name="check" size={14} strokeWidth={2} />)}
    </Box>
  );
}

export function ListBoxSection({
  title,
  className,
  style,
  children,
}: {
  readonly title?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      role="group"
      gapPx={2}
      className={className}
      dataKind="listbox-section"
      style={composeStyles({ layout: { padding: insets(4, 0) } }, style)}
    >
      {title != null && <ListBoxHeader>{title}</ListBoxHeader>}
      {children}
    </Stack>
  );
}

export function ListBoxHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      className={className}
      dataKind="listbox-header"
      style={composeStyles({ layout: { padding: insets(4, 10) } }, style)}
    >
      <Text
        size={11.5}
        weight={600}
        tone="muted"
        style={{ typography: { uppercase: true, letterSpacing: 0.04 } }}
      >
        {children}
      </Text>
    </Box>
  );
}

export function ListBoxLoadMoreItem({
  isLoading = false,
  onLoadMore,
  className,
  style,
  children,
}: {
  readonly isLoading?: boolean;
  readonly onLoadMore?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  return (
    <Pressable
      disabled={isLoading}
      className={className}
      dataKind="listbox-load-more"
      onActivate={() => {
        if (!isLoading) onLoadMore?.();
      }}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: insets(8),
            width: pct(100),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: isLoading ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {isLoading ? (
        <KgxSpinner size="sm" />
      ) : (
        (children ?? (
          <Text size={12.5} tone="accent" weight={500}>
            {t('Load more')}
          </Text>
        ))
      )}
    </Pressable>
  );
}

export const ListBox = Object.assign(ListBoxRoot, {
  Item: ListBoxItem,
  ItemIndicator: ListBoxItemIndicator,
  Section: ListBoxSection,
  Header: ListBoxHeader,
  LoadMoreItem: ListBoxLoadMoreItem,
});
