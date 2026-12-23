/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
  type ColorValue,
  type UiStyleSpec,
} from '@kgx/ir';
import { readToken } from '@kgx/theme';
import { useKgxUi } from '../../../context.js';
import { Box, Pressable, Row, ScrollView, Stack, Text } from '../../../elements.js';
import { KgxIcon } from '../../../icons/lucide.js';
import { normalizeSystemIcon } from '../../../layout/style-context.js';
import { ActionMenu, type MenuEntry } from '../../../kit/menu.js';
import type { HostKeyEvent } from '@kgx/host';
import type { WindowControlsProps } from '../lights.js';
import type { FileItem, FileSort, FileViewMode } from '../model.js';
import type { FileSidebarSection } from '../sidebar.js';
import { fileSortMenu } from '../toolbar.js';
import { FileIcon } from '../preview.js';
import { formatSize } from '../model.js';

export type RetroExplorerKind = 'classic' | 'luna' | 'aero' | 'metro' | 'acryl' | 'fluent';

export function useRetroExplorer(): RetroExplorerKind | undefined {
  const { design } = useKgxUi();
  if (!design) return undefined;
  const value = readToken(design.resolved.tokens, 'desktop.explorer');
  return value === 'classic' ||
    value === 'luna' ||
    value === 'aero' ||
    value === 'metro' ||
    value === 'acryl' ||
    value === 'fluent'
    ? value
    : undefined;
}

export function readColorToken(name: string, fallback: ColorValue): ColorValue {
  const { design } = useKgxUi();
  const value = design ? readToken(design.resolved.tokens, name) : undefined;
  if (typeof value === 'number' && value >= 0) {
    return rgba((value >> 16) & 255, (value >> 8) & 255, value & 255);
  }
  return fallback;
}

export interface RetroExplorerProps {
  readonly root: FileItem;
  readonly path: readonly FileItem[];
  readonly current: FileItem;
  readonly items: readonly FileItem[];
  readonly selected?: FileItem;
  readonly selection: string | null;
  readonly locations?: readonly FileSidebarSection[];
  readonly mode: FileViewMode;
  readonly sort: FileSort;
  readonly search: string;
  readonly height: number;
  readonly sidebarWidth?: number;
  readonly windowControls?: WindowControlsProps;
  readonly style?: UiStyleSpec;
  readonly banner?: (directory: FileItem) => React.ReactNode;
  readonly preview?: (item: FileItem) => React.ReactNode;
  readonly empty?: React.ReactNode;
  readonly onBack?: () => void;
  readonly onForward?: () => void;
  readonly onUp?: () => void;
  readonly onNavigate: (id: string) => void;
  readonly onOpen: (item: FileItem) => void;
  readonly onSelect: (id: string | null) => void;
  readonly onExpand?: (item: FileItem) => void;
  readonly onModeChange: (mode: FileViewMode) => void;
  readonly onSortChange: (sort: FileSort) => void;
  readonly onSearchChange: (query: string) => void;
  readonly onFileKeyDown?: (event: HostKeyEvent, item: FileItem | null) => void;
  readonly onShare?: (item: FileItem) => void;
  readonly onTag?: (item: FileItem) => void;
  readonly menu: (item: FileItem | null) => readonly MenuEntry[];
  readonly rawMenu?: readonly MenuEntry[];
  readonly viewContent: React.ReactNode;
}

export function buildWindowsPath(path: readonly FileItem[], drive = 'C:\\'): string {
  if (!path.length) return drive;
  const parts = path.map((item) => item.name);
  return drive + parts.join('\\');
}

export function formatExplorerStatus(items: readonly FileItem[], selected?: FileItem): string {
  if (selected) {
    const size =
      selected.size !== undefined
        ? ' · ' + formatSize(selected.size)
        : selected.children
          ? ' · ' + (selected.childCount ?? selected.children.length) + ' items'
          : '';
    return `1 object(s) selected${size}`;
  }
  return `${items.length} object(s)`;
}

export function runMenuCommand(
  entries: readonly MenuEntry[],
  match: string,
): (() => void) | undefined {
  const lower = match.toLowerCase();
  for (const entry of entries) {
    if (
      entry === 'separator' ||
      entry.type === 'custom' ||
      entry.type === 'separator' ||
      entry.type === 'label' ||
      entry.disabled
    ) {
      continue;
    }
    if (
      typeof entry.label === 'string' &&
      entry.label.toLowerCase().includes(lower) &&
      entry.onSelect
    ) {
      return entry.onSelect;
    }
  }
  return undefined;
}

export function viewModeMenuEntries(
  mode: FileViewMode,
  onModeChange: (mode: FileViewMode) => void,
  labels: Readonly<Record<FileViewMode, string>> = {
    icons: 'Large Icons',
    list: 'Details',
    columns: 'Columns',
    gallery: 'Preview',
  },
): MenuEntry[] {
  return (['icons', 'list', 'columns', 'gallery'] as const).map((id) => ({
    label: labels[id],
    checked: mode === id,
    onSelect: () => onModeChange(id),
  }));
}

export function ExplorerMenuBar({
  menus,
  style,
  itemStyle,
}: {
  readonly menus: readonly { readonly label: string; readonly items: readonly MenuEntry[] }[];
  readonly style?: UiStyleSpec;
  readonly itemStyle?: UiStyleSpec;
}) {
  const [openMenu, setOpenMenu] = React.useState<string | null>(null);
  return (
    <Row
      role="menubar"
      ariaLabel="Explorer menu bar"
      align="center"
      gapPx={2}
      style={{
        layout: { height: px(22), flexShrink: 0, padding: insets(0, 4) },
        ...style,
      }}
    >
      {menus.map(({ label, items }) => {
        const open = openMenu === label;
        return (
          <ActionMenu
            key={label}
            open={open}
            onOpenChange={(next) => setOpenMenu(next ? label : null)}
            items={items}
            aria-label={label + ' menu'}
            trigger={
              <Pressable
                ariaLabel={label}
                ariaPressed={open}
                onActivate={() => setOpenMenu(open ? null : label)}
                style={{
                  layout: {
                    display: 'flex',
                    alignItems: 'center',
                    height: px(18),
                    padding: insets(0, 6),
                    flexShrink: 0,
                  },
                  corners: corners(0),
                  material: new SolidMaterial(open ? colorToken('accent') : transparentColor),
                  typography: {
                    size: 11,
                    color: open ? colorToken('accentForeground') : colorToken('textPrimary'),
                  },
                  states: {
                    hover: {
                      material: new SolidMaterial(
                        open ? colorToken('accent') : colorToken('selectionHighlight'),
                      ),
                    },
                  },
                  ...itemStyle,
                }}
              >
                <Text
                  size={11}
                  style={{
                    typography: {
                      color: open ? colorToken('accentForeground') : colorToken('textPrimary'),
                    },
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            }
          />
        );
      })}
    </Row>
  );
}

export function buildStandardMenus(props: RetroExplorerProps, includeTools = false) {
  const fileItems: MenuEntry[] = [
    ...(props.rawMenu ?? []),
    ...(props.rawMenu?.length ? ['separator' as const] : []),
    ...(props.selected ? [{ label: 'Open', onSelect: () => props.onOpen(props.selected!) }] : []),
    {
      label: 'Refresh',
      onSelect: () => runMenuCommand(props.rawMenu ?? [], 'refresh')?.(),
    },
  ];
  const editItems: MenuEntry[] = [];
  for (const label of ['Cut', 'Copy', 'Paste', 'Duplicate', 'Rename', 'Move to Trash'] as const) {
    const action = runMenuCommand(props.rawMenu ?? [], label);
    if (action) editItems.push({ label, onSelect: action });
  }
  const viewItems: MenuEntry[] = [
    ...viewModeMenuEntries(props.mode, props.onModeChange),
    'separator',
    { label: 'Arrange Icons by', submenu: fileSortMenu(props.sort, props.onSortChange) },
    'separator',
    {
      label: 'Refresh',
      onSelect: () => runMenuCommand(props.rawMenu ?? [], 'refresh')?.(),
    },
  ];
  const goItems: MenuEntry[] = [
    { label: 'Back', disabled: !props.onBack, onSelect: props.onBack },
    { label: 'Forward', disabled: !props.onForward, onSelect: props.onForward },
    { label: 'Up One Level', disabled: !props.onUp, onSelect: props.onUp },
    'separator',
    ...(props.locations?.flatMap((section) => section.items).slice(0, 8) ?? []).map((item) => ({
      label: item.label,
      onSelect: () => props.onNavigate(item.id),
    })),
  ];
  return [
    { label: 'File', items: fileItems.length ? fileItems : [{ label: 'Open', disabled: true }] },
    {
      label: 'Edit',
      items: editItems.length ? editItems : [{ label: 'Select All', disabled: true }],
    },
    { label: 'View', items: viewItems },
    { label: includeTools ? 'Favorites' : 'Go', items: goItems },
    ...(includeTools
      ? [{ label: 'Tools', items: [{ label: 'Folder Options…', disabled: true }] }]
      : []),
    { label: 'Help', items: [{ label: 'About Explorer', disabled: true }] },
  ];
}

export function ExplorerBreadcrumbs({
  path,
  onNavigate,
  separator = 'chevron-right',
  fontSize = 12,
  hoverColor,
}: {
  readonly path: readonly FileItem[];
  readonly onNavigate: (id: string) => void;
  readonly separator?: 'chevron-right' | 'slash';
  readonly fontSize?: number;
  readonly hoverColor?: ColorValue;
}) {
  return (
    <Row
      align="center"
      gapPx={2}
      style={{ layout: { minWidth: px(0), flexGrow: 1, overflow: 'hidden' } }}
    >
      {path.map((item, i) => (
        <React.Fragment key={item.id}>
          {i > 0 &&
            (separator === 'slash' ? (
              <Text size={fontSize} tone="muted">
                \
              </Text>
            ) : (
              <KgxIcon name="chevron-right" size={11} color={colorToken('textSecondary')} />
            ))}
          <Pressable
            ariaLabel={item.name}
            onActivate={() => onNavigate(item.id)}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(4),
                padding: insets(1, 5),
                minWidth: px(0),
                flexShrink: i === path.length - 1 ? 0 : 1,
                height: px(20),
              },
              corners: corners(2),
              material: new SolidMaterial(transparentColor),
              states: {
                hover: {
                  material: new SolidMaterial(hoverColor ?? colorToken('selectionHighlight')),
                },
              },
            }}
          >
            {i === 0 && <FileIcon item={item} size={13} />}
            <Text
              size={fontSize}
              weight={i === path.length - 1 ? 600 : 400}
              style={{ layout: { minWidth: px(0) }, typography: { truncate: true } }}
            >
              {item.name}
            </Text>
          </Pressable>
        </React.Fragment>
      ))}
    </Row>
  );
}

export function ExplorerTreePane({
  sections,
  currentId,
  onNavigate,
  width,
  square = false,
  indicator = 'fill',
  showHeaders = true,
  headerColor,
  style,
}: {
  readonly sections: readonly FileSidebarSection[];
  readonly currentId: string;
  readonly onNavigate: (id: string) => void;
  readonly width: number;
  readonly square?: boolean;
  readonly indicator?: 'fill' | 'bar' | 'pill';
  readonly showHeaders?: boolean;
  readonly headerColor?: ColorValue;
  readonly style?: UiStyleSpec;
}) {
  const useAccent = indicator === 'fill' && square;
  const activeBg = useAccent ? colorToken('accent') : colorToken('selectionHighlight');
  const activeFg = useAccent ? colorToken('accentForeground') : colorToken('textPrimary');
  const radius = indicator === 'pill' ? 4 : square ? 0 : 3;
  return (
    <ScrollView
      ariaLabel="File locations"
      shadowSizePx={0}
      style={{
        layout: {
          width: px(width),
          minWidth: px(0),
          height: pct(100),
          flexShrink: 0,
          padding: insets(6, 4),
        },
        material: new SolidMaterial(colorToken('surface')),
        ...style,
      }}
    >
      <Stack gapPx={showHeaders ? 8 : 2} style={{ layout: { width: pct(100) } }}>
        {sections.map((section, sectionIdx) => (
          <Stack key={section.title ?? sectionIdx} gapPx={1}>
            {showHeaders && section.title && (
              <Text
                size={11}
                weight={600}
                style={{
                  layout: { padding: insets(2, 8) },
                  typography: { color: headerColor ?? colorToken('textSecondary') },
                }}
              >
                {section.title}
              </Text>
            )}
            {section.items.map((item) => {
              const active = item.id === currentId;
              return (
                <Pressable
                  key={item.id}
                  ariaLabel={item.label}
                  ariaPressed={active}
                  disabled={item.disabled}
                  onActivate={() => onNavigate(item.id)}
                  style={{
                    layout: {
                      position: 'relative',
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      gap: px(6),
                      width: pct(100),
                      height: px(
                        indicator === 'pill' ? 30 : indicator === 'bar' ? 28 : square ? 22 : 26,
                      ),
                      padding: insets(
                        0,
                        8,
                        0,
                        indicator === 'pill' || indicator === 'bar' ? 12 : 8,
                      ),
                    },
                    corners: corners(radius),
                    material: new SolidMaterial(active ? activeBg : transparentColor),
                    states: {
                      hover: {
                        material: new SolidMaterial(
                          active ? activeBg : colorToken('selectionHighlight'),
                        ),
                      },
                    },
                  }}
                >
                  {active && (indicator === 'pill' || indicator === 'bar') && (
                    <Box
                      ariaHidden
                      style={{
                        layout: {
                          position: 'absolute',
                          inset: {
                            left: px(indicator === 'pill' ? 3 : 0),
                            top: px(indicator === 'pill' ? 7 : 4),
                            bottom: px(indicator === 'pill' ? 7 : 4),
                          },
                          width: px(3),
                        },
                        corners: corners(indicator === 'pill' ? 2 : 0, 'round'),
                        material: new SolidMaterial(colorToken('accent')),
                        pointerEvents: 'none',
                      }}
                    />
                  )}
                  {React.isValidElement(item.icon) ? (
                    item.icon
                  ) : item.icon ? (
                    <KgxIcon
                      icon={normalizeSystemIcon(item.icon)}
                      size={14}
                      color={active ? activeFg : (item.color ?? colorToken('accent'))}
                    />
                  ) : (
                    <Box
                      ariaHidden
                      style={{
                        layout: { width: px(10), height: px(10), flexShrink: 0 },
                        corners: corners(square ? 0 : 5, 'round'),
                        material: new SolidMaterial(item.color ?? colorToken('textSecondary')),
                      }}
                    />
                  )}
                  <Text
                    size={12}
                    weight={active ? 600 : 400}
                    style={{
                      layout: { minWidth: px(0), flexGrow: 1 },
                      typography: {
                        truncate: true,
                        color: active ? activeFg : colorToken('textPrimary'),
                      },
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </Stack>
        ))}
      </Stack>
    </ScrollView>
  );
}
