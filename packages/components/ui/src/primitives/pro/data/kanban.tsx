/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { GripVertical } from 'lucide-react';
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Row, ScrollView, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';

export interface KanbanCardItem {
  readonly id: string;
  readonly [key: string]: unknown;
}

export interface KanbanColumnData<T extends KanbanCardItem = KanbanCardItem> {
  readonly id: string;
  readonly title: string;
  readonly items: readonly T[];
}

export interface KanbanState<T extends KanbanCardItem = KanbanCardItem> {
  readonly columns: readonly KanbanColumnData<T>[];
  readonly addItem: (columnId: string, item: T) => void;
  readonly removeItem: (columnId: string, itemId: string) => void;
  readonly moveItem: (fromCol: string, toCol: string, itemId: string, toIndex?: number) => void;
  readonly updateItem: (columnId: string, itemId: string, patch: Partial<T>) => void;
  readonly size: ControlSize;
}

const KanbanContext = React.createContext<KanbanState | null>(null);
const KanbanColumnContext = React.createContext<{
  readonly id: string;
  readonly count: number;
} | null>(null);

export function useKanban(): KanbanState | null {
  return React.useContext(KanbanContext);
}

export function useKanbanColumn() {
  return React.useContext(KanbanColumnContext);
}

export function useKanbanCardPlaceholder() {
  return null;
}

export interface KanbanProps<T extends KanbanCardItem = KanbanCardItem> {
  readonly id?: string;
  readonly columns?: readonly KanbanColumnData<T>[];
  readonly defaultColumns?: readonly KanbanColumnData<T>[];
  readonly onColumnsChange?: (columns: KanbanColumnData<T>[]) => void;
  readonly size?: ControlSize;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function KanbanRoot<T extends KanbanCardItem = KanbanCardItem>({
  id,
  columns: controlledColumns,
  defaultColumns = [],
  onColumnsChange,
  size = 'md',
  className,
  style,
  children,
}: KanbanProps<T>): React.ReactElement {
  const [uncontrolled, setUncontrolled] =
    React.useState<readonly KanbanColumnData<T>[]>(defaultColumns);
  const columns = controlledColumns ?? uncontrolled;
  const commit = React.useCallback(
    (next: KanbanColumnData<T>[]) => {
      if (controlledColumns === undefined) setUncontrolled(next);
      onColumnsChange?.(next);
    },
    [controlledColumns, onColumnsChange],
  );

  const addItem = React.useCallback(
    (columnId: string, item: T) => {
      commit(columns.map((c) => (c.id === columnId ? { ...c, items: [...c.items, item] } : c)));
    },
    [columns, commit],
  );

  const removeItem = React.useCallback(
    (columnId: string, itemId: string) => {
      commit(
        columns.map((c) =>
          c.id === columnId ? { ...c, items: c.items.filter((i) => i.id !== itemId) } : c,
        ),
      );
    },
    [columns, commit],
  );

  const moveItem = React.useCallback(
    (fromCol: string, toCol: string, itemId: string, toIndex?: number) => {
      const source = columns.find((c) => c.id === fromCol);
      const moving = source?.items.find((i) => i.id === itemId);
      if (!moving) return;
      const next = columns.map((c) => {
        if (c.id === fromCol && c.id === toCol) {
          const rest = c.items.filter((i) => i.id !== itemId);
          const idx = toIndex ?? rest.length;
          return { ...c, items: [...rest.slice(0, idx), moving, ...rest.slice(idx)] };
        }
        if (c.id === fromCol) return { ...c, items: c.items.filter((i) => i.id !== itemId) };
        if (c.id === toCol) {
          const idx = toIndex ?? c.items.length;
          return { ...c, items: [...c.items.slice(0, idx), moving, ...c.items.slice(idx)] };
        }
        return c;
      });
      commit(next);
    },
    [columns, commit],
  );

  const updateItem = React.useCallback(
    (columnId: string, itemId: string, patch: Partial<T>) => {
      commit(
        columns.map((c) =>
          c.id === columnId
            ? { ...c, items: c.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) }
            : c,
        ),
      );
    },
    [columns, commit],
  );

  const state: KanbanState = {
    columns,
    addItem: (columnId, item) => addItem(columnId, item as T),
    removeItem,
    moveItem,
    updateItem: (columnId, itemId, patch) => updateItem(columnId, itemId, patch as Partial<T>),
    size,
  };

  return (
    <KanbanContext.Provider value={state}>
      <ScrollView
        orientation="horizontal"
        className={className}
        style={composeStyles({ layout: { width: pct(100) } }, style)}
      >
        <Row
          id={id}
          align="start"
          gapPx={12}
          dataKind="kanban"
          style={{ layout: { padding: insets(4) } }}
        >
          {children}
        </Row>
      </ScrollView>
    </KanbanContext.Provider>
  );
}

export function KanbanColumn({
  id,
  count = 0,
  className,
  style,
  children,
}: {
  readonly id: string;
  readonly count?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  return (
    <KanbanColumnContext.Provider value={{ id, count }}>
      <Stack
        gapPx={10}
        className={className}
        dataKind="kanban-column"
        style={composeStyles(
          {
            layout: { width: px(280), flexShrink: 0, padding: insets(12) },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            corners: corners(theme.palette.radii.card),
            border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          },
          style,
        )}
      >
        {children}
      </Stack>
    </KanbanColumnContext.Provider>
  );
}

export function KanbanColumnHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row justify="between" align="center" gapPx={8} className={className} style={style}>
      {children}
    </Row>
  );
}

export function KanbanColumnTitle({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={14} weight={600} tone="primary" className={className} style={style}>
      {children}
    </Text>
  );
}

export function KanbanColumnCount({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const col = React.useContext(KanbanColumnContext);
  return (
    <Box
      style={{
        layout: { padding: insets(2, 7) },
        material: new SolidMaterial(colorToken('soft')),
        corners: corners(999, 'round'),
      }}
    >
      <Text mono size={11.5} weight={600} tone="secondary">
        {children ?? col?.count ?? 0}
      </Text>
    </Box>
  );
}

export function KanbanColumnIndicator({ color }: { readonly color?: string }): React.ReactElement {
  void color;
  return (
    <Box
      style={{
        layout: { width: px(8), height: px(8) },
        material: new SolidMaterial(colorToken('accent')),
        corners: corners(999, 'round'),
      }}
    />
  );
}

export function KanbanColumnActions({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row gapPx={4} align="center">
      {children}
    </Row>
  );
}

export function KanbanColumnBody({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={8} className={className} style={style}>
      {children}
    </Stack>
  );
}

export function KanbanCardList({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={8} className={className} dataKind="kanban-card-list" style={style}>
      {children}
    </Stack>
  );
}

export function KanbanCard({
  onPress,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly textValue?: string;
  readonly onPress?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const cardStyle = composeStyles(
    {
      layout: {
        width: pct(100),
        padding: insets(10, 12),
        display: 'flex',
        direction: 'column',
        gap: px(6),
      },
      material: new SolidMaterial(colorToken('card')),
      corners: corners(theme.palette.radii.field),
      border: { width: 1, style: 'solid', color: colorToken('border') },
    },
    style,
  );
  if (onPress) {
    return (
      <Pressable
        className={className}
        dataKind="kanban-card"
        onActivate={onPress}
        style={cardStyle}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <Box className={className} dataKind="kanban-card" style={cardStyle}>
      {children}
    </Box>
  );
}

export function KanbanDropIndicator(): React.ReactElement {
  return (
    <Box
      style={{
        layout: { width: pct(100), height: px(2) },
        material: new SolidMaterial(colorToken('accent')),
        corners: corners(1),
      }}
    />
  );
}

export function KanbanDragHandle({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box style={{ cursor: 'grab', typography: { color: colorToken('textMuted') } }}>
      {children ?? <KgxIcon icon={GripVertical} size={14} />}
    </Box>
  );
}

export const Kanban = Object.assign(KanbanRoot, {
  Column: KanbanColumn,
  ColumnBody: KanbanColumnBody,
  ColumnHeader: KanbanColumnHeader,
  ColumnActions: KanbanColumnActions,
  ColumnIndicator: KanbanColumnIndicator,
  ColumnTitle: KanbanColumnTitle,
  ColumnCount: KanbanColumnCount,
  CardList: KanbanCardList,
  Card: KanbanCard,
  DropIndicator: KanbanDropIndicator,
  DragHandle: KanbanDragHandle,
  ScrollShadow: ScrollView,
});
