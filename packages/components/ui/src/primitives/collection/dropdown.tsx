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
import { useMenuMetrics } from '../kit/picker/metrics.js';
import { menuContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { layerSurface } from '../../styles/feedback.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { KgxPopover } from '../feedback.js';
import { Separator } from '../layout/separator.js';
import { useControllable } from '../kit/controllable.js';
import { useCollectionSelection, type CollectionKey, type SelectionMode } from './selection.js';
import { useSay } from '../provider/language.js';

interface DropdownCtx {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly triggerMode: 'press' | 'longPress';
}

const DropdownContext = React.createContext<DropdownCtx | null>(null);

interface DropdownMenuCtx {
  readonly selectionMode: SelectionMode;
  readonly isSelected: (key: CollectionKey) => boolean;
  readonly isDisabled: (key: CollectionKey) => boolean;
  readonly choose: (key: CollectionKey) => void;
}

const DropdownMenuContext = React.createContext<DropdownMenuCtx | null>(null);
const DropdownItemContext = React.createContext<{
  readonly isSelected: boolean;
  readonly isDisabled: boolean;
} | null>(null);

export interface DropdownProps {
  readonly id?: string;
  readonly isOpen?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly trigger?: 'press' | 'longPress';
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function DropdownRoot({
  id,
  isOpen: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  trigger = 'press',
  placement = 'bottom',
  className,
  style,
  children,
}: DropdownProps): React.ReactElement {
  const [open, setOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);
  const nodes = React.Children.toArray(children);
  const triggerNode = nodes.find((n) => React.isValidElement(n) && n.type === DropdownTrigger);
  const contentNodes = nodes.filter((n) => n !== triggerNode);

  return (
    <DropdownContext.Provider value={{ open, setOpen, triggerMode: trigger }}>
      <KgxPopover
        id={id}
        open={open}
        placement={placement}
        className={className}
        bare
        style={style}
        onOpenChange={setOpen}
        trigger={triggerNode ?? null}
      >
        {contentNodes}
      </KgxPopover>
    </DropdownContext.Provider>
  );
}

export function DropdownTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(DropdownContext);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  return (
    <Box
      className={className}
      dataKind="dropdown-trigger"
      onPress={() => {
        if (ctx && ctx.triggerMode !== 'longPress') ctx.setOpen(!ctx.open);
      }}
      onPointerDown={() => {
        if (ctx?.triggerMode === 'longPress') {
          timerRef.current = setTimeout(() => ctx.setOpen(true), 420);
        }
      }}
      onPointerUpEvent={() => {
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      }}
      style={composeStyles({ layout: { display: 'inline-flex' } }, style)}
    >
      {children}
    </Box>
  );
}

export function DropdownPopover({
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
  const skin = useSkin(menuContract.name);
  return (
    <Box
      className={className}
      dataKind="dropdown-popover"
      style={composeStyles(
        skin.style(
          'surface',
          {
            layout: { minWidth: px(188), padding: insets(4) },
            ...layerSurface(theme),
          },
          ['overlay', 'surface'],
        ),
        style,
      )}
    >
      {children}
    </Box>
  );
}

export interface DropdownMenuProps {
  readonly selectionMode?: SelectionMode;
  readonly selectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly defaultSelectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly onSelectionChange?: (keys: 'all' | Set<CollectionKey>) => void;
  readonly disabledKeys?: Iterable<CollectionKey>;
  readonly onAction?: (key: CollectionKey) => void;
  readonly closeOnSelect?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function DropdownMenu({
  selectionMode = 'none',
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  disabledKeys,
  onAction,
  closeOnSelect,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: DropdownMenuProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Menu');
  const dropdown = React.useContext(DropdownContext);
  const sel = useCollectionSelection({
    selectionMode,
    selectedKeys,
    defaultSelectedKeys,
    disabledKeys,
    onSelectionChange,
  });

  const choose = React.useCallback(
    (key: CollectionKey) => {
      if (sel.isDisabled(key)) return;
      if (selectionMode !== 'none') sel.toggleKey(key);
      onAction?.(key);
      const shouldClose = closeOnSelect ?? selectionMode !== 'multiple';
      if (shouldClose) dropdown?.setOpen(false);
    },
    [closeOnSelect, dropdown, onAction, sel, selectionMode],
  );

  return (
    <DropdownMenuContext.Provider
      value={{ selectionMode, isSelected: sel.isSelected, isDisabled: sel.isDisabled, choose }}
    >
      <Stack
        role="menu"
        ariaLabel={ariaLabel}
        gapPx={2}
        className={className}
        dataKind="dropdown-menu"
        style={style}
      >
        {children}
      </Stack>
    </DropdownMenuContext.Provider>
  );
}

export interface DropdownItemProps {
  readonly id: CollectionKey;
  readonly textValue?: string;
  readonly variant?: 'default' | 'danger';
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onAction?: () => void;
  readonly children?: React.ReactNode;
}

export function DropdownItem({
  id,
  textValue,
  variant = 'default',
  isDisabled = false,
  className,
  style,
  onAction,
  children,
}: DropdownItemProps): React.ReactElement {
  const { theme } = useKgxUi();
  const menu = React.useContext(DropdownMenuContext);
  const { row, compact } = useMenuMetrics();
  const disabled = Boolean(isDisabled || menu?.isDisabled(id));
  const isSelected = Boolean(menu?.isSelected(id));
  const skin = useSkin(menuContract.name, {
    tone: variant === 'danger' ? 'critical' : 'neutral',
    state: isSelected ? 'active' : 'idle',
  });

  return (
    <DropdownItemContext.Provider value={{ isSelected, isDisabled: disabled }}>
      <Pressable
        role={
          menu?.selectionMode === 'single'
            ? 'menuitemradio'
            : menu?.selectionMode === 'multiple'
              ? 'menuitemcheckbox'
              : 'menuitem'
        }
        ariaChecked={menu?.selectionMode !== 'none' ? isSelected : undefined}
        ariaLabel={textValue}
        disabled={disabled}
        className={className}
        dataKind="dropdown-item"
        onActivate={() => {
          if (disabled) return;
          menu?.choose(id);
          onAction?.();
        }}
        style={composeStyles(
          skin.style('item', {
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              gap: px(10),
              width: pct(100),
              minHeight: px(row),
              padding: insets(compact ? 2 : 6, 10),
            },
            material: new SolidMaterial(transparentColor),
            corners: corners(compact ? 7 : Math.max(4, theme.palette.radii.control - 2)),
            border: { width: 0, style: 'none', color: transparentColor },
            typography: {
              size: 13,
              weight: 500,
              color: variant === 'danger' ? colorToken('critical') : colorToken('textPrimary'),
            },
            opacity: disabled ? 0.4 : 1,
            cursor: disabled ? 'default' : 'pointer',
            states: disabled
              ? undefined
              : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
          }),
          style,
        )}
      >
        {typeof children === 'string' || typeof children === 'number' ? (
          <Text size={13} weight={500} tone={variant === 'danger' ? 'critical' : 'primary'}>
            {children}
          </Text>
        ) : (
          children
        )}
      </Pressable>
    </DropdownItemContext.Provider>
  );
}

export function DropdownItemIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const item = React.useContext(DropdownItemContext);
  if (!item?.isSelected) return null;
  return (
    <Box
      ariaHidden
      className={className}
      style={composeStyles({ typography: { color: colorToken('accent') } }, style)}
    >
      {children ?? <KgxIcon name="check" size={14} strokeWidth={2} />}
    </Box>
  );
}

export function DropdownSection({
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
    <Stack role="group" gapPx={2} className={className} dataKind="dropdown-section" style={style}>
      {title != null && <DropdownHeader>{title}</DropdownHeader>}
      {children}
    </Stack>
  );
}

export function DropdownHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box className={className} style={composeStyles({ layout: { padding: insets(4, 10) } }, style)}>
      <Text size={11.5} weight={600} tone="muted">
        {children}
      </Text>
    </Box>
  );
}

export function DropdownSubmenuIndicator({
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
      ariaHidden
      className={className}
      style={composeStyles({ typography: { color: colorToken('textMuted') } }, style)}
    >
      {children ?? <KgxIcon name="chevron-right" size={13} strokeWidth={1.75} />}
    </Box>
  );
}

export function DropdownSubmenuTrigger({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const [subOpen, setSubOpen] = React.useState(false);
  const nodes = React.Children.toArray(children);
  const triggerNode = nodes[0] ?? null;
  const subPopover = nodes.slice(1);
  return (
    <Box
      onPointerEnter={() => setSubOpen(true)}
      onPointerLeave={() => setSubOpen(false)}
      style={{ layout: { position: 'relative', width: pct(100) } }}
    >
      <KgxPopover
        open={subOpen}
        placement="right"
        bare
        onOpenChange={setSubOpen}
        trigger={triggerNode}
      >
        {subPopover}
      </KgxPopover>
    </Box>
  );
}

export function DropdownSeparator({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Separator
      isDecorative
      className={className}
      style={composeStyles({ layout: { margin: insets(4, 0) } }, style)}
    />
  );
}

export const Dropdown = Object.assign(DropdownRoot, {
  Trigger: DropdownTrigger,
  Popover: DropdownPopover,
  Menu: DropdownMenu,
  Section: DropdownSection,
  Header: DropdownHeader,
  Item: DropdownItem,
  ItemIndicator: DropdownItemIndicator,
  SubmenuTrigger: DropdownSubmenuTrigger,
  SubmenuIndicator: DropdownSubmenuIndicator,
  Separator: DropdownSeparator,
});
