/* SPDX-License-Identifier: Apache-2.0. */
import {
  Agenda,
  Chip,
  DataGrid,
  FileTree,
  Kanban,
  List,
  ListRow,
  OutlineGroup,
  Row,
  Text,
  type OutlineNode,
} from '@kgx/ui';
import type { Category } from '../types.js';

interface PkgRow {
  readonly id: string;
  readonly pkg: string;
  readonly layer: string;
  readonly status: string;
}

const KANBAN_COLS = [
  {
    id: 'backlog',
    title: 'Queued',
    items: [
      { id: 'k1', title: 'Refine adaptive grid layout' },
      { id: 'k2', title: 'Generate SDK examples' },
    ],
  },
  {
    id: 'progress',
    title: 'In Progress',
    items: [{ id: 'k3', title: 'Studio single-page showcase' }],
  },
  {
    id: 'done',
    title: 'Verified',
    items: [{ id: 'k4', title: 'Lucide icon integration' }],
  },
] as const;

export const dataViewsCategory: Category = {
  id: 'data-views',
  title: 'Data & Workspace',
  specimens: [
    {
      name: 'DataGrid',
      description:
        'Typed data table supporting multi-selection, sorting, resizable columns, and tree hierarchies.',
      wide: true,
      render: () => (
        <DataGrid<PkgRow>
          selectionMode="multiple"
          defaultSelectedKeys={['ui']}
          columns={[
            { id: 'pkg', header: 'Package', accessorKey: 'pkg', allowsSorting: true },
            { id: 'layer', header: 'Layer', accessorKey: 'layer', allowsSorting: true },
            {
              id: 'status',
              header: 'Status',
              cell: (row) => (
                <Chip
                  size="sm"
                  variant="soft"
                  color={row.status === 'Verified' ? 'success' : 'accent'}
                >
                  {row.status}
                </Chip>
              ),
            },
          ]}
          data={[
            { id: 'ir', pkg: '@kgx/ir', layer: 'core', status: 'Verified' },
            { id: 'ui', pkg: '@kgx/ui', layer: 'components', status: 'Verified' },
            { id: 'charts', pkg: '@kgx/charts', layer: 'components', status: 'Active' },
          ]}
        />
      ),
    },
    {
      name: 'Agenda',
      description:
        'Calendar scheduler with SegmentedControl view switcher (Day, 3-Day, Week, Month) and interactive events.',
      wide: true,
      render: () => (
        <Agenda
          defaultView="day"
          defaultDate="2026-06-15"
          events={[
            {
              id: 'e1',
              title: 'Theme Audit',
              start: '2026-06-15T09:00:00',
              end: '2026-06-15T10:30:00',
            },
            {
              id: 'e2',
              title: 'Engine Sync',
              start: '2026-06-15T13:00:00',
              end: '2026-06-15T14:00:00',
            },
          ]}
        />
      ),
    },
    {
      name: 'FileTree',
      description:
        'Hierarchical project explorer with expand/collapse folders and keyboard navigation.',
      wide: true,
      render: () => (
        <FileTree defaultExpandedKeys={['src', 'primitives']}>
          <FileTree.Item id="src" title="src">
            <FileTree.Item id="primitives" title="primitives">
              <FileTree.Item id="button" title="button.tsx" isLeaf />
              <FileTree.Item id="table" title="table.tsx" isLeaf />
            </FileTree.Item>
            <FileTree.Item id="index" title="index.ts" isLeaf />
          </FileTree.Item>
        </FileTree>
      ),
    },
    {
      name: 'Kanban',
      description:
        'Multi-column workflow board with priority indicators, card drag handles, and item management.',
      wide: true,
      render: () => (
        <Kanban
          defaultColumns={KANBAN_COLS.map((c) => ({
            id: c.id,
            title: c.title,
            items: [...c.items],
          }))}
        >
          {KANBAN_COLS.map((col) => (
            <Kanban.Column key={col.id} id={col.id} count={col.items.length}>
              <Kanban.ColumnHeader>
                <Row gapPx={8} align="center">
                  <Kanban.ColumnTitle>{col.title}</Kanban.ColumnTitle>
                  <Kanban.ColumnCount>{col.items.length}</Kanban.ColumnCount>
                </Row>
              </Kanban.ColumnHeader>
              <Kanban.CardList>
                {col.items.map((item) => (
                  <Kanban.Card key={item.id}>
                    <Row gapPx={8} align="center">
                      <Kanban.DragHandle />
                      <Text size={13}>{item.title}</Text>
                    </Row>
                  </Kanban.Card>
                ))}
              </Kanban.CardList>
            </Kanban.Column>
          ))}
        </Kanban>
      ),
    },
    {
      name: 'List',
      description: 'Inset-grouped or sidebar row list container with interactive selection.',
      render: () => (
        <List listStyle="insetGrouped">
          <ListRow
            isSelected
            onSelect={() => {}}
            trailing={
              <Text mono size={12} tone="muted">
                120 Hz
              </Text>
            }
          >
            <Text size={13.5} weight={600}>
              Display Refresh
            </Text>
          </ListRow>
          <ListRow
            onSelect={() => {}}
            trailing={
              <Text mono size={12} tone="muted">
                Enabled
              </Text>
            }
          >
            <Text size={13.5}>Hardware Acceleration</Text>
          </ListRow>
        </List>
      ),
    },
    {
      name: 'OutlineGroup',
      description:
        'Recursive tree view with expand/collapse disclosure chevrons and item selection.',
      render: () => <OutlineGroup data={OUTLINE_DATA} />,
    },
  ],
};

const OUTLINE_DATA: readonly OutlineNode[] = [
  {
    id: 'src',
    label: 'Sources',
    icon: 'folder',
    children: [
      { id: 'app', label: 'AppMain.tsx', icon: 'file' },
      { id: 'theme', label: 'Tokens.ts', icon: 'file' },
    ],
  },
  {
    id: 'docs',
    label: 'Documentation',
    icon: 'folder',
    children: [{ id: 'guide', label: 'Guide.md', icon: 'file' }],
  },
];
