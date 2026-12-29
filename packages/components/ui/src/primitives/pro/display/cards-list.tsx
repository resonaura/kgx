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
import { Box, Pressable, Stack, Text } from '../../elements.js';
import { KgxPopover } from '../../feedback.js';
import { useControllable } from '../../kit/controllable.js';
import {
  useCollectionSelection,
  type CollectionKey,
  type SelectionMode,
} from '../../collection/selection.js';
import { useSay } from '../../provider/language.js';
export {
  ItemCard,
  ItemCardAction,
  ItemCardContent,
  ItemCardDescription,
  ItemCardGroup,
  ItemCardGroupDescription,
  ItemCardGroupHeader,
  ItemCardGroupTitle,
  ItemCardIcon,
  ItemCardTitle,
  type ItemCardGroupProps,
  type ItemCardProps,
  type ItemCardVariant,
} from './item-card.js';

interface ListViewCtx {
  readonly selectionMode: SelectionMode;
  readonly isSelected: (key: CollectionKey) => boolean;
  readonly isDisabled: (key: CollectionKey) => boolean;
  readonly activate: (key: CollectionKey) => void;
}

const ListViewContext = React.createContext<ListViewCtx | null>(null);

export interface ListViewProps<T = unknown> {
  readonly id?: string;
  readonly variant?: 'default' | 'secondary';
  readonly selectionMode?: SelectionMode;
  readonly selectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly defaultSelectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly onSelectionChange?: (keys: 'all' | Set<CollectionKey>) => void;
  readonly disabledKeys?: Iterable<CollectionKey>;
  readonly items?: readonly T[];
  readonly onAction?: (key: CollectionKey) => void;
  readonly renderEmptyState?: () => React.ReactNode;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((item: T) => React.ReactNode);
}

function ListViewRoot<T = unknown>({
  id,
  variant = 'default',
  selectionMode = 'none',
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  disabledKeys,
  items,
  onAction,
  renderEmptyState,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: ListViewProps<T>): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('List view');
  const { theme } = useKgxUi();
  const sel = useCollectionSelection({
    selectionMode,
    selectedKeys,
    defaultSelectedKeys,
    disabledKeys,
    onSelectionChange,
  });
  const isEmpty = items !== undefined && items.length === 0;
  const content =
    typeof children === 'function' && items
      ? items.map((item, idx) => <React.Fragment key={idx}>{children(item)}</React.Fragment>)
      : typeof children === 'function'
        ? null
        : children;

  return (
    <ListViewContext.Provider
      value={{
        selectionMode,
        isSelected: sel.isSelected,
        isDisabled: sel.isDisabled,
        activate: (key) => {
          if (sel.isDisabled(key)) return;
          if (selectionMode !== 'none') sel.toggleKey(key);
          onAction?.(key);
        },
      }}
    >
      <Stack
        id={id}
        role="listbox"
        ariaLabel={ariaLabel}
        ariaMultiSelectable={selectionMode === 'multiple' ? true : undefined}
        gapPx={0}
        className={className}
        dataKind="list-view"
        style={composeStyles(
          {
            layout: { width: pct(100), overflow: 'hidden' },
            material: new SolidMaterial(
              variant === 'secondary' ? colorToken('surfaceSecondary') : colorToken('card'),
            ),
            corners: corners(theme.palette.radii.card),
            border: { width: 1, style: 'solid', color: colorToken('border') },
          },
          style,
        )}
      >
        {isEmpty && renderEmptyState ? renderEmptyState() : content}
      </Stack>
    </ListViewContext.Provider>
  );
}

export function ListViewItem({
  id,
  textValue,
  isDisabled = false,
  className,
  style,
  onAction,
  children,
}: {
  readonly id: CollectionKey;
  readonly textValue?: string;
  readonly isDisabled?: boolean;
  readonly href?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onAction?: () => void;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const lv = React.useContext(ListViewContext);
  const disabled = Boolean(isDisabled || lv?.isDisabled(id));
  const selected = Boolean(lv?.isSelected(id));
  return (
    <Pressable
      id={String(id)}
      role="option"
      ariaSelected={lv?.selectionMode !== 'none' ? selected : undefined}
      ariaLabel={textValue}
      disabled={disabled}
      className={className}
      dataKind="list-view-item"
      onActivate={() => {
        if (disabled) return;
        lv?.activate(id);
        onAction?.();
      }}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(12),
            width: pct(100),
            padding: insets(10, 14),
          },
          material: new SolidMaterial(
            selected ? colorToken('selectionHighlight') : transparentColor,
          ),
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
          },
          opacity: disabled ? 0.45 : 1,
          cursor: disabled ? 'default' : 'pointer',
          states: disabled
            ? undefined
            : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function ListViewItemContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      gapPx={2}
      className={className}
      style={composeStyles({ layout: { flexGrow: 1, minWidth: px(0) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function ListViewTitle({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={13.5} weight={600} tone="primary" className={className} style={style}>
      {children}
    </Text>
  );
}

export function ListViewDescription({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={12} tone="muted" className={className} style={style}>
      {children}
    </Text>
  );
}

export function ListViewItemAction({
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
      stopPropagation
      className={className}
      style={composeStyles({ layout: { flexShrink: 0 } }, style)}
    >
      {children}
    </Box>
  );
}

export const ListView = Object.assign(ListViewRoot, {
  Item: ListViewItem,
  ItemContent: ListViewItemContent,
  Title: ListViewTitle,
  Description: ListViewDescription,
  ItemAction: ListViewItemAction,
});

interface HoverCardCtx {
  readonly open: boolean;
  readonly openSoon: () => void;
  readonly closeSoon: () => void;
  readonly setOpen: (open: boolean) => void;
  readonly placement: 'top' | 'bottom' | 'left' | 'right';
}

const HoverCardContext = React.createContext<HoverCardCtx | null>(null);

export interface HoverCardProps {
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly openDelay?: number;
  readonly closeDelay?: number;
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly isDisabled?: boolean;
  readonly children?: React.ReactNode;
}

function HoverCardRoot({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  openDelay = 250,
  closeDelay = 150,
  placement = 'bottom',
  isDisabled = false,
  children,
}: HoverCardProps): React.ReactElement {
  const [open, setOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };
  React.useEffect(() => clear, []);

  const openSoon = () => {
    if (isDisabled) return;
    clear();
    timerRef.current = setTimeout(() => setOpen(true), openDelay);
  };
  const closeSoon = () => {
    clear();
    timerRef.current = setTimeout(() => setOpen(false), closeDelay);
  };

  const nodes = React.Children.toArray(children);
  const triggerNode = nodes.find((n) => React.isValidElement(n) && n.type === HoverCardTrigger);
  const contentNodes = nodes.filter((n) => n !== triggerNode);

  return (
    <HoverCardContext.Provider value={{ open, openSoon, closeSoon, setOpen, placement }}>
      <KgxPopover
        open={open}
        placement={placement}
        bare
        onOpenChange={setOpen}
        trigger={triggerNode ?? null}
      >
        {contentNodes}
      </KgxPopover>
    </HoverCardContext.Provider>
  );
}

export function HoverCardTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const hc = React.useContext(HoverCardContext);
  return (
    <Box
      className={className}
      dataKind="hover-card-trigger"
      onPointerEnter={() => hc?.openSoon()}
      onPointerLeave={() => hc?.closeSoon()}
      onFocusCapture={() => hc?.openSoon()}
      onBlurCapture={() => hc?.closeSoon()}
      style={composeStyles({ layout: { display: 'inline-flex' } }, style)}
    >
      {children}
    </Box>
  );
}

export function HoverCardContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const hc = React.useContext(HoverCardContext);
  return (
    <Box
      className={className}
      dataKind="hover-card-content"
      onPointerEnter={() => hc?.openSoon()}
      onPointerLeave={() => hc?.closeSoon()}
      style={composeStyles(
        {
          layout: { width: px(280), padding: insets(14) },
          ...layerSurface(theme),
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function HoverCardArrow(): React.ReactElement {
  return (
    <Box
      ariaHidden
      style={{
        layout: { width: px(8), height: px(8) },
        material: new SolidMaterial(colorToken('surfaceElevated')),
        transform: { rotateDeg: 45 },
      }}
    />
  );
}

export const HoverCard = Object.assign(HoverCardRoot, {
  Trigger: HoverCardTrigger,
  Content: HoverCardContent,
  Arrow: HoverCardArrow,
});
