/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import type { ControlSize } from '../../tokens/controls.js';
import { Box, Pressable, Row, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useCollectionSelection, type CollectionKey, type SelectionMode } from './selection.js';
import { useSay } from '../provider/language.js';

export interface TagRenderState {
  readonly isSelected: boolean;
  readonly isDisabled: boolean;
}

interface TagGroupCtx {
  readonly size: ControlSize;
  readonly variant: 'default' | 'surface';
  readonly selectionMode: SelectionMode;
  readonly isDisabled: boolean;
  readonly isSelected: (key: CollectionKey) => boolean;
  readonly isItemDisabled: (key: CollectionKey) => boolean;
  readonly toggle: (key: CollectionKey) => void;
  readonly remove?: (key: CollectionKey) => void;
}

const TagGroupContext = React.createContext<TagGroupCtx | null>(null);
const TagItemContext = React.createContext<{
  readonly id: CollectionKey;
  readonly isDisabled: boolean;
} | null>(null);

export interface TagGroupProps {
  readonly id?: string;
  readonly selectionMode?: SelectionMode;
  readonly selectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly defaultSelectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly onSelectionChange?: (keys: 'all' | Set<CollectionKey>) => void;
  readonly disabledKeys?: Iterable<CollectionKey>;
  readonly isDisabled?: boolean;
  readonly onRemove?: (keys: Set<CollectionKey>) => void;
  readonly size?: ControlSize;
  readonly variant?: 'default' | 'surface';
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function TagGroupRoot({
  id,
  selectionMode = 'none',
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  disabledKeys,
  isDisabled = false,
  onRemove,
  size = 'md',
  variant = 'default',
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: TagGroupProps): React.ReactElement {
  const sel = useCollectionSelection({
    selectionMode,
    selectedKeys,
    defaultSelectedKeys,
    disabledKeys,
    onSelectionChange,
  });

  const remove = onRemove ? (key: CollectionKey) => onRemove(new Set([key])) : undefined;

  return (
    <TagGroupContext.Provider
      value={{
        size,
        variant,
        selectionMode,
        isDisabled,
        isSelected: sel.isSelected,
        isItemDisabled: (key) => isDisabled || sel.isDisabled(key),
        toggle: sel.toggleKey,
        remove,
      }}
    >
      <Stack
        id={id}
        role="group"
        ariaLabel={ariaLabel}
        gapPx={6}
        className={className}
        dataKind="tag-group"
        style={style}
      >
        {children}
      </Stack>
    </TagGroupContext.Provider>
  );
}

export function TagGroupList<T = unknown>({
  items,
  renderEmptyState,
  className,
  style,
  children,
}: {
  readonly items?: readonly T[];
  readonly renderEmptyState?: () => React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((item: T) => React.ReactNode);
}): React.ReactElement {
  const isEmpty = items !== undefined && items.length === 0;
  const content =
    typeof children === 'function' && items
      ? items.map((item, idx) => <React.Fragment key={idx}>{children(item)}</React.Fragment>)
      : typeof children === 'function'
        ? null
        : children;
  return (
    <Row
      role="grid"
      gapPx={6}
      wrap
      align="center"
      className={className}
      dataKind="tag-group-list"
      style={style}
    >
      {isEmpty && renderEmptyState ? renderEmptyState() : content}
    </Row>
  );
}

export interface TagProps {
  readonly id: CollectionKey;
  readonly textValue?: string;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: TagRenderState) => React.ReactNode);
}

function TagRoot({
  id,
  textValue,
  isDisabled = false,
  className,
  style,
  children,
}: TagProps): React.ReactElement {
  const group = React.useContext(TagGroupContext);
  const disabled = Boolean(isDisabled || group?.isItemDisabled(id));
  const isSelected = Boolean(group?.isSelected(id));
  const size = group?.size ?? 'md';
  const padY = size === 'lg' ? 5 : size === 'sm' ? 2 : 3;
  const padX = size === 'lg' ? 12 : size === 'sm' ? 8 : 10;
  const fontSize = size === 'lg' ? 13 : size === 'sm' ? 11.5 : 12.5;

  const handleKeyDown = (event: HostKeyEvent) => {
    if (disabled) return;
    if ((event.key === 'Backspace' || event.key === 'Delete') && group?.remove) {
      event.preventDefault();
      group.remove(id);
    }
  };

  const state: TagRenderState = { isSelected, isDisabled: disabled };

  return (
    <TagItemContext.Provider value={{ id, isDisabled: disabled }}>
      <Pressable
        id={String(id)}
        role="row"
        ariaSelected={group?.selectionMode !== 'none' ? isSelected : undefined}
        ariaLabel={textValue}
        disabled={disabled}
        className={className}
        dataKind="tag"
        dataAttrs={{ selected: isSelected ? 'true' : undefined }}
        onActivate={() => {
          if (!disabled && group?.selectionMode !== 'none') group?.toggle(id);
        }}
        onKeyDown={handleKeyDown}
        style={composeStyles(
          {
            layout: {
              display: 'inline-flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(6),
              padding: insets(padY, padX),
            },
            material: new SolidMaterial(
              isSelected
                ? colorToken('accent')
                : group?.variant === 'surface'
                  ? colorToken('card')
                  : colorToken('soft'),
            ),
            corners: corners(999, 'round'),
            border: {
              width: 1,
              style: 'solid',
              color: isSelected ? colorToken('accent') : colorToken('border'),
            },
            typography: {
              size: fontSize,
              weight: 500,
              color: isSelected ? colorToken('accentForeground') : colorToken('textPrimary'),
            },
            opacity: disabled ? 0.45 : 1,
            cursor: disabled ? 'default' : group?.selectionMode !== 'none' ? 'pointer' : 'default',
          },
          style,
        )}
      >
        {typeof children === 'function' ? (
          children(state)
        ) : typeof children === 'string' || typeof children === 'number' ? (
          <Text
            size={fontSize}
            weight={500}
            style={{
              typography: {
                color: isSelected ? colorToken('accentForeground') : colorToken('textPrimary'),
              },
            }}
          >
            {children}
          </Text>
        ) : (
          children
        )}
      </Pressable>
    </TagItemContext.Provider>
  );
}

export function TagRemoveButton({
  'aria-label': ownAriaLabel,
  className,
  style,
  onPress,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onPress?: () => void;
}): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Remove tag');
  const group = React.useContext(TagGroupContext);
  const item = React.useContext(TagItemContext);
  const disabled = Boolean(item?.isDisabled || group?.isDisabled);
  return (
    <Box stopPropagation>
      <Pressable
        ariaLabel={ariaLabel}
        disabled={disabled}
        className={className}
        dataKind="tag-remove-button"
        onActivate={() => {
          if (disabled) return;
          if (item && group?.remove) group.remove(item.id);
          onPress?.();
        }}
        style={composeStyles(
          {
            layout: {
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(16),
              height: px(16),
            },
            material: new SolidMaterial(transparentColor),
            corners: corners(999, 'round'),
            border: { width: 0, style: 'none', color: transparentColor },
            cursor: disabled ? 'default' : 'pointer',
          },
          style,
        )}
      >
        <KgxIcon name="close" size={11} strokeWidth={2} />
      </Pressable>
    </Box>
  );
}

export const Tag = Object.assign(TagRoot, {
  RemoveButton: TagRemoveButton,
});

export const TagGroup = Object.assign(TagGroupRoot, {
  List: TagGroupList,
});
