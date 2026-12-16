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
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { Button } from '../kit/button.js';
import { useControllable } from '../kit/controllable.js';
import type { IconSource } from '../icons/types.js';
import { AlertDialog } from '../overlay/dialogs.js';
import {
  ListRefreshBar,
  ListRowLeading,
  ListRowTrailing,
  type ListRowAccessory,
} from './list-accessories.js';

export type { ListRowAccessory };

export interface OutlineNode<T = unknown> {
  readonly id: string;
  readonly label: React.ReactNode;
  readonly icon?: string;
  readonly data?: T;
  readonly children?: readonly OutlineNode<T>[];
}

function OutlineBranch<T>({
  node,
  depth,
  expanded,
  selectedId,
  toggleExpand,
  onSelect,
  renderRow,
}: {
  readonly node: OutlineNode<T>;
  readonly depth: number;
  readonly expanded: ReadonlySet<string>;
  readonly selectedId?: string | null;
  readonly toggleExpand: (id: string) => void;
  readonly onSelect?: (node: OutlineNode<T>) => void;
  readonly renderRow?: (node: OutlineNode<T>, depth: number) => React.ReactNode;
}): React.ReactElement {
  const hasChildren = Boolean(node.children && node.children.length > 0);
  const isOpen = expanded.has(node.id);
  const isSelected = selectedId === node.id;

  return (
    <Stack gapPx={1} style={{ layout: { width: pct(100) } }}>
      <Pressable
        role="treeitem"
        ariaExpanded={hasChildren ? isOpen : undefined}
        ariaSelected={isSelected}
        onActivate={() => {
          if (hasChildren) toggleExpand(node.id);
          onSelect?.(node);
        }}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            width: pct(100),
            padding: insets(6, 10, 6, 10 + depth * 16),
          },
          material: new SolidMaterial(
            isSelected ? colorToken('selectionHighlight') : transparentColor,
          ),
          corners: corners(6),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
          states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        }}
      >
        {hasChildren ? (
          <KgxIcon name={isOpen ? 'chevron-down' : 'chevron-right'} size={13} />
        ) : (
          <Box style={{ layout: { width: px(13), flexShrink: 0 } }} />
        )}
        {node.icon && <KgxIcon name={node.icon} size={14} />}
        <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          {renderRow ? (
            renderRow(node, depth)
          ) : (
            <Text size={13} weight={isSelected ? 600 : 400} tone="primary">
              {node.label}
            </Text>
          )}
        </Box>
      </Pressable>
      {hasChildren &&
        isOpen &&
        node.children?.map((child) => (
          <OutlineBranch
            key={child.id}
            node={child}
            depth={depth + 1}
            expanded={expanded}
            selectedId={selectedId}
            toggleExpand={toggleExpand}
            onSelect={onSelect}
            renderRow={renderRow}
          />
        ))}
    </Stack>
  );
}

/** Hierarchical recursive tree view supporting expand/collapse chevrons and single selection. */
export function OutlineGroup<T = unknown>({
  id,
  data,
  expandedIds: controlledExpanded,
  defaultExpandedIds,
  onExpandedChange,
  selectedId: controlledSelected,
  onSelectionChange,
  renderRow,
  className,
  style,
}: {
  readonly id?: string;
  readonly data: readonly OutlineNode<T>[];
  readonly expandedIds?: ReadonlySet<string>;
  readonly defaultExpandedIds?: readonly string[];
  readonly onExpandedChange?: (ids: Set<string>) => void;
  readonly selectedId?: string | null;
  readonly onSelectionChange?: (node: OutlineNode<T>) => void;
  readonly renderRow?: (node: OutlineNode<T>, depth: number) => React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const [localExpanded, setLocalExpanded] = React.useState<Set<string>>(
    () => new Set(defaultExpandedIds ?? data.map((d) => d.id)),
  );
  const [localSelected, setLocalSelected] = React.useState<string | null>(null);
  const expanded = controlledExpanded ?? localExpanded;
  const selectedId = controlledSelected !== undefined ? controlledSelected : localSelected;

  const toggleExpand = React.useCallback(
    (nodeId: string) => {
      const next = new Set(expanded);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      if (controlledExpanded === undefined) setLocalExpanded(next);
      onExpandedChange?.(next);
    },
    [controlledExpanded, expanded, onExpandedChange],
  );

  const handleSelect = React.useCallback(
    (node: OutlineNode<T>) => {
      if (controlledSelected === undefined) setLocalSelected(node.id);
      onSelectionChange?.(node);
    },
    [controlledSelected, onSelectionChange],
  );

  return (
    <Stack
      id={id}
      role="tree"
      gapPx={2}
      className={className}
      dataKind="outline-group"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {data.map((node) => (
        <OutlineBranch
          key={node.id}
          node={node}
          depth={0}
          expanded={expanded}
          selectedId={selectedId}
          toggleExpand={toggleExpand}
          onSelect={handleSelect}
          renderRow={renderRow}
        />
      ))}
    </Stack>
  );
}

export type ListStyle = 'plain' | 'grouped' | 'insetGrouped' | 'sidebar';

const ListStyleContext = React.createContext<ListStyle>('insetGrouped');

/** Styled row container supporting `plain`, `grouped`, `insetGrouped`, and `sidebar` list appearances. */
export function List({
  id,
  listStyle = 'insetGrouped',
  onRefresh,
  isRefreshing,
  refreshLabel,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly listStyle?: ListStyle;
  readonly onRefresh?: () => Promise<void> | void;
  readonly isRefreshing?: boolean;
  readonly refreshLabel?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const isBoxed = listStyle === 'insetGrouped' || listStyle === 'grouped';
  const rows = React.Children.toArray(children);

  const listStack = (
    <Stack
      id={id}
      role="list"
      gapPx={isBoxed ? 0 : 2}
      className={className}
      dataKind="list"
      style={composeStyles(
        isBoxed
          ? {
              layout: { width: pct(100), overflow: 'hidden' },
              material: new SolidMaterial(colorToken('surfaceSecondary')),
              corners: corners(
                listStyle === 'insetGrouped' ? theme.palette.radii.card : 0,
                'superellipse',
                1.2,
              ),
              border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
            }
          : { layout: { width: pct(100) } },
        style,
      )}
    >
      {isBoxed
        ? rows.map((child, idx) => (
            <React.Fragment
              key={React.isValidElement(child) && child.key != null ? child.key : idx}
            >
              {idx > 0 && (
                <Box style={{ layout: { width: pct(100), padding: insets(0, 0, 0, 14) } }}>
                  <Box
                    style={{
                      layout: { width: pct(100), height: px(1) },
                      material: new SolidMaterial(colorToken('borderSubtle')),
                    }}
                  />
                </Box>
              )}
              {child}
            </React.Fragment>
          ))
        : children}
    </Stack>
  );

  return (
    <ListStyleContext.Provider value={listStyle}>
      {onRefresh ? (
        <Stack gapPx={6} style={{ layout: { width: pct(100) } }}>
          <ListRefreshBar
            onRefresh={onRefresh}
            isRefreshing={isRefreshing}
            refreshLabel={refreshLabel}
          />
          {listStack}
        </Stack>
      ) : (
        listStack
      )}
    </ListStyleContext.Provider>
  );
}

export interface ListSwipeAction {
  readonly id: string;
  readonly label: string;
  readonly role?: 'default' | 'destructive';
  readonly onPress: () => void;
}

/** Interactive row inside `List` with optional selected highlight, trailing accessory, and contextual actions. */
export function ListRow({
  isSelected = false,
  icon,
  badge,
  accessory = 'none',
  trailing,
  swipeActions,
  onDelete,
  onSelect,
  className,
  style,
  children,
}: {
  readonly isSelected?: boolean;
  readonly icon?: IconSource;
  readonly badge?: string | number;
  readonly accessory?: ListRowAccessory;
  readonly trailing?: React.ReactNode;
  readonly swipeActions?: readonly ListSwipeAction[];
  readonly onDelete?: () => void;
  readonly onSelect?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const listStyle = React.useContext(ListStyleContext);
  const isBoxed = listStyle === 'insetGrouped' || listStyle === 'grouped';
  const rowStyle = composeStyles(
    {
      layout: {
        display: 'flex',
        direction: 'row',
        alignItems: 'center',
        justifyContent: 'between',
        gap: px(10),
        width: pct(100),
        padding: insets(10, 14),
      },
      material: new SolidMaterial(
        isSelected
          ? colorToken('selectionHighlight')
          : isBoxed
            ? transparentColor
            : colorToken('surface'),
      ),
      corners: corners(isBoxed ? 0 : 8),
      border: { width: 0, style: 'none', color: transparentColor },
      states: onSelect
        ? { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } }
        : undefined,
    },
    style,
  );

  const hasActions = Boolean(swipeActions && swipeActions.length > 0);
  const trailingSlot = (
    <ListRowTrailing
      badge={badge}
      accessory={accessory}
      showReorderGrip={Boolean(onDelete)}
      trailing={trailing}
    />
  );

  if (onSelect && !hasActions && !onDelete) {
    return (
      <Pressable
        role="listitem"
        ariaSelected={isSelected}
        onActivate={onSelect}
        className={className}
        style={composeStyles(rowStyle, { cursor: 'pointer' })}
      >
        <ListRowLeading icon={icon} />
        <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>{children}</Box>
        {trailingSlot}
      </Pressable>
    );
  }

  return (
    <Row role="listitem" className={className} style={rowStyle}>
      <ListRowLeading icon={icon} onDelete={onDelete} />
      {onSelect ? (
        <Pressable
          ariaSelected={isSelected}
          onActivate={onSelect}
          style={{
            layout: { flexGrow: 1, minWidth: px(0), display: 'flex', alignItems: 'center' },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
            cursor: 'pointer',
          }}
        >
          {children}
        </Pressable>
      ) : (
        <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>{children}</Box>
      )}
      {(trailingSlot !== null || hasActions) && (
        <Row align="center" gapPx={6} style={{ layout: { flexShrink: 0 } }}>
          {swipeActions?.map((act) => (
            <Button
              key={act.id}
              size="sm"
              variant={act.role === 'destructive' ? 'danger-soft' : 'secondary'}
              onPress={act.onPress}
            >
              {act.label}
            </Button>
          ))}
          {trailingSlot}
        </Row>
      )}
    </Row>
  );
}

export interface ConfirmationAction {
  readonly id: string;
  readonly label: string;
  readonly role?: 'default' | 'destructive' | 'cancel';
  readonly onPress?: () => void;
}

/** Modal action confirmation dialog composing `@kgx/ui` `AlertDialog`. */
export function ConfirmationDialog({
  title,
  message,
  isPresented: controlledOpen,
  defaultPresented = false,
  onPresentedChange,
  actions,
}: {
  readonly title: string;
  readonly message?: string;
  readonly isPresented?: boolean;
  readonly defaultPresented?: boolean;
  readonly onPresentedChange?: (open: boolean) => void;
  readonly actions: readonly ConfirmationAction[];
}): React.ReactElement {
  const [open, setOpen] = useControllable(controlledOpen, defaultPresented, onPresentedChange);
  const hasDestructive = actions.some((a) => a.role === 'destructive');
  return (
    <AlertDialog isOpen={open} onOpenChange={setOpen} status={hasDestructive ? 'danger' : 'accent'}>
      <AlertDialog.Backdrop>
        <AlertDialog.Container size="sm">
          <AlertDialog.Header>
            <AlertDialog.Heading>{title}</AlertDialog.Heading>
          </AlertDialog.Header>
          {message && (
            <AlertDialog.Body>
              <Text size={13.5} tone="secondary">
                {message}
              </Text>
            </AlertDialog.Body>
          )}
          <AlertDialog.Footer
            style={{ layout: { direction: 'column', gap: px(6), width: pct(100) } }}
          >
            {actions.map((act) => (
              <Button
                key={act.id}
                size="sm"
                fullWidth
                variant={
                  act.role === 'destructive'
                    ? 'danger'
                    : act.role === 'cancel'
                      ? 'ghost'
                      : 'secondary'
                }
                onPress={() => {
                  act.onPress?.();
                  setOpen(false);
                }}
              >
                {act.label}
              </Button>
            ))}
          </AlertDialog.Footer>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}

export { TimelineView, Canvas } from './canvas-timeline.js';
