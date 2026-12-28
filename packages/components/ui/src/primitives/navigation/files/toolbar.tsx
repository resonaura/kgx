/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Pressable, Row, Text, TextInput } from '../../elements.js';
import { KgxIcon, type KgxIconProps } from '../../icons/lucide.js';
import type { SemanticIconName } from '../../icons/types.js';
import { useSkin } from '../../../design/skin.js';
import { toolbarContract } from '@kgx/contracts';
import { useKgxUi } from '../../context.js';
import { createGlassSurfaceMaterial } from '../../../tokens/controls.js';
import { ToolbarGroup } from '../../kit/toolbar.js';
import { ActionMenu, type MenuEntry } from '../../kit/menu.js';
import { sortLabels, type FileViewMode, type FileSort, type FileSortKey } from './model.js';

const modes: readonly (readonly [FileViewMode, string, SemanticIconName])[] = [
  ['icons', 'Icons', 'layout-grid'],
  ['list', 'List', 'list'],
  ['columns', 'Columns', 'columns'],
  ['gallery', 'Gallery', 'gallery'],
];

/** The way back and forward through the places a window has shown. Without an action, one is dim. */
export function HistoryButtons({
  onBack,
  onForward,
  backLabel = 'Back',
  forwardLabel = 'Forward',
  width = 30,
}: {
  readonly onBack?: () => void;
  readonly onForward?: () => void;
  readonly backLabel?: string;
  readonly forwardLabel?: string;
  readonly width?: number;
}): React.ReactElement {
  return (
    <Pill>
      <Tool label={backLabel} icon="chevron-left" action={onBack} width={width} />
      <Rule />
      <Tool label={forwardLabel} icon="chevron-right" action={onForward} width={width} />
    </Pill>
  );
}

function Tool({
  label,
  icon,
  action,
  selected,
  width = 34,
  chevron,
}: {
  label: string;
  icon: KgxIconProps['icon'];
  action?: () => void;
  selected?: boolean;
  width?: number;
  chevron?: 'sort' | 'view';
}) {
  const skin = useSkin(toolbarContract.name);
  const radius =
    skin.kind('group') === 'skin' ? skin.design?.resolved.palette.radii.control : undefined;
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaPressed={selected}
      disabled={!action}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          gap: px(2),
          flexShrink: 0,
          height: px(28),
          width: px(width),
          alignItems: 'center',
          justifyContent: 'center',
          padding: insets(0),
        },
        corners: corners(radius ?? 14, 'round'),
        material: new SolidMaterial(selected ? colorToken('selectionHighlight') : transparentColor),
        opacity: action ? 1 : 0.35,
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <KgxIcon icon={icon} size={18} strokeWidth={1.8} />
      {chevron && (
        <KgxIcon
          name={chevron === 'view' ? 'chevrons-up-down' : 'chevron-down'}
          size={chevron === 'view' ? 12 : 10}
          strokeWidth={2.5}
        />
      )}
    </Pressable>
  );
}
function useToolbarGlass() {
  const { theme, viewport } = useKgxUi();
  const skin = useSkin(toolbarContract.name);
  if (skin.kind('group') !== 'default') return undefined;
  return viewport.reducedTransparency
    ? new SolidMaterial(colorToken('surfaceElevated'))
    : createGlassSurfaceMaterial(theme, { variant: 'field', refractionStrength: 6 });
}
function Pill({ children }: { children: React.ReactNode }) {
  const material = useToolbarGlass();
  return (
    <ToolbarGroup
      heightPx={36}
      style={{ ...(material ? { material } : {}), layout: { padding: insets(0, 3), gap: px(1) } }}
    >
      {children}
    </ToolbarGroup>
  );
}
function Rule() {
  return (
    <Box
      ariaHidden
      style={{
        layout: { width: px(1), height: px(17) },
        material: new SolidMaterial(colorToken('separator')),
      }}
    />
  );
}
function Popup({
  items,
  label,
  icon,
  sort = false,
}: {
  items: readonly MenuEntry[];
  label: string;
  icon: KgxIconProps['icon'];
  sort?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      items={items}
      aria-label={label}
      trigger={
        <Tool
          label={label}
          icon={icon}
          action={() => setOpen(!open)}
          selected={open}
          chevron={sort ? 'sort' : label === 'View' ? 'view' : undefined}
          width={sort || label === 'View' ? 40 : 32}
        />
      }
    />
  );
}
export function fileSortMenu(sort: FileSort, change: (value: FileSort) => void): MenuEntry[] {
  return (Object.keys(sortLabels) as FileSortKey[]).map((key) => ({
    label: sortLabels[key],
    checked: sort.key === key,
    onSelect: () => change({ key }),
  }));
}

function LocationPopup({
  title,
  icon = 'folder',
  items,
}: {
  readonly title: string;
  readonly icon?: KgxIconProps['icon'];
  readonly items: readonly MenuEntry[];
}) {
  const [open, setOpen] = React.useState(false);
  const material = useToolbarGlass();
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      items={items}
      aria-label={`Current folder: ${title}`}
      trigger={
        <Pressable
          ariaLabel={`Current folder: ${title}`}
          onActivate={() => setOpen(!open)}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              gap: px(8),
              height: px(32),
              minWidth: px(164),
              maxWidth: px(250),
              padding: insets(0, 10),
            },
            corners: corners(9, 'superellipse', 1.4),
            material: material ?? new SolidMaterial(colorToken('surfaceSecondary')),
            border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
            states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
          }}
        >
          <Row align="center" gapPx={7} style={{ layout: { minWidth: px(0), flexShrink: 1 } }}>
            <KgxIcon icon={icon} size={14} color={colorToken('accent')} />
            <Text
              size={13}
              weight={600}
              style={{ layout: { minWidth: px(0) }, typography: { truncate: true } }}
            >
              {title}
            </Text>
          </Row>
          <KgxIcon name="chevrons-up-down" size={12} color={colorToken('textSecondary')} />
        </Pressable>
      }
    />
  );
}

export interface FileToolbarProps {
  readonly title: string;
  readonly mode: FileViewMode;
  readonly onModeChange: (mode: FileViewMode) => void;
  readonly sort: FileSort;
  readonly onSortChange: (sort: FileSort) => void;
  readonly search: string;
  readonly onSearchChange: (query: string) => void;
  readonly onBack?: () => void;
  readonly onForward?: () => void;
  readonly hasSelection?: boolean;
  readonly onQuickView?: () => void;
  readonly onShare?: () => void;
  readonly onTag?: () => void;
  readonly actions?: readonly MenuEntry[];
  readonly leading?: React.ReactNode;
  /** macOS NSOpenPanel / NSSavePanel toolbar layout with a centered folder popup. */
  readonly chooserMode?: boolean;
  readonly locationIcon?: KgxIconProps['icon'];
  readonly locationMenu?: readonly MenuEntry[];
}

export function FileToolbar({
  title,
  mode,
  onModeChange,
  sort,
  onSortChange,
  search,
  onSearchChange,
  onBack,
  onForward,
  hasSelection = true,
  onQuickView,
  onShare,
  onTag,
  actions,
  leading,
  chooserMode = false,
  locationIcon,
  locationMenu,
}: FileToolbarProps) {
  const material = useToolbarGlass();
  const [width, resize] = React.useState(640);
  const [searching, setSearching] = React.useState(false);
  const narrow = width < (chooserMode ? 520 : 755);
  const overflow = width < 480;
  const tiny = width < 415;
  const expand = narrow && (searching || search.length > 0);
  const sortItems = fileSortMenu(sort, onSortChange);
  const extra: MenuEntry[] = [
    ...(overflow && onQuickView
      ? [{ label: 'Quick View', disabled: !hasSelection, onSelect: onQuickView }]
      : []),
    ...(overflow && onShare
      ? [{ label: 'Share…', disabled: !hasSelection, onSelect: onShare }]
      : []),
    ...(overflow && onTag ? [{ label: 'Tags…', disabled: !hasSelection, onSelect: onTag }] : []),
    ...(actions ?? []),
    ...(actions?.length ? ['separator' as const] : []),
    ...(tiny || actions ? [{ label: 'Sort By', submenu: sortItems }] : []),
  ];
  return (
    <Row
      role="toolbar"
      ariaLabel="File toolbar"
      onLayout={(bounds) => resize(bounds.width)}
      gapPx={narrow ? 5 : 9}
      style={{
        layout: { height: px(52), flexShrink: 0, padding: insets(0, chooserMode ? 12 : 8) },
      }}
    >
      {leading}
      {!expand && chooserMode && (
        <>
          <HistoryButtons onBack={onBack} onForward={onForward} width={28} />
          <Pill>
            <Popup
              label="View"
              icon={modes.find(([id]) => id === mode)?.[2] ?? 'layout-grid'}
              items={modes.map(([id, label]) => ({
                label,
                checked: mode === id,
                onSelect: () => onModeChange(id),
              }))}
            />
          </Pill>
          {!tiny && (
            <Pill>
              <Popup label="Sort by" icon="list-filter" sort items={sortItems} />
            </Pill>
          )}
          <Row justify="center" align="center" style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <LocationPopup
              title={title}
              icon={locationIcon}
              items={
                locationMenu && locationMenu.length > 0
                  ? locationMenu
                  : [{ label: title, checked: true, onSelect: () => undefined }]
              }
            />
          </Row>
        </>
      )}
      {!expand && !chooserMode && (
        <>
          <HistoryButtons onBack={onBack} onForward={onForward} />
          <Text
            size={15}
            weight={600}
            style={{
              layout: { minWidth: px(0), flexGrow: 1, flexShrink: 1 },
              typography: { truncate: true },
            }}
          >
            {title}
          </Text>
          {narrow ? (
            <Pill>
              <Popup
                label="View"
                icon={modes.find(([id]) => id === mode)?.[2] ?? 'list'}
                items={modes.map(([id, label]) => ({
                  label,
                  checked: mode === id,
                  onSelect: () => onModeChange(id),
                }))}
              />
            </Pill>
          ) : (
            <Pill>
              {modes.map(([id, label, icon], i) => (
                <React.Fragment key={id}>
                  {i > 0 && modes[i - 1]?.[0] !== mode && mode !== id && <Rule />}
                  <Tool
                    label={label}
                    icon={icon}
                    selected={mode === id}
                    action={() => onModeChange(id)}
                    width={37}
                  />
                </React.Fragment>
              ))}
            </Pill>
          )}
          {!tiny && (
            <Pill>
              <Popup label="Sort by" icon="list-filter" sort items={sortItems} />
            </Pill>
          )}
          {(extra.length > 0 || (!overflow && (onQuickView || onShare || onTag))) && (
            <Pill>
              {!overflow && onQuickView && (
                <Tool
                  label="Quick View"
                  icon="eye"
                  action={hasSelection ? onQuickView : undefined}
                />
              )}
              {!overflow && onShare && (
                <Tool label="Share" icon="share" action={hasSelection ? onShare : undefined} />
              )}
              {!overflow && onTag && (
                <Tool label="Tags" icon="tags" action={hasSelection ? onTag : undefined} />
              )}
              {extra.length > 0 && <Popup label="More" icon="more-horizontal" items={extra} />}
            </Pill>
          )}
        </>
      )}
      {narrow && !expand ? (
        <Pill>
          <Tool label="Search" icon="search" action={() => setSearching(true)} width={29} />
        </Pill>
      ) : (
        <ToolbarGroup
          heightPx={36}
          style={{
            ...(material ? { material } : {}),
            layout: {
              padding: insets(0, 10),
              gap: px(7),
              ...(narrow
                ? { flexGrow: 1, minWidth: px(0) }
                : chooserMode
                  ? { width: px(Math.min(200, Math.max(132, width - 460))) }
                  : { width: px(Math.min(320, Math.max(110, width - 572))) }),
            },
          }}
        >
          <KgxIcon name="search" size={15} color={colorToken('textSecondary')} />
          <TextInput
            ariaLabel="Search files"
            value={search}
            onChange={onSearchChange}
            placeholder="Search"
            autoFocus={expand}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onSearchChange('');
                setSearching(false);
              }
            }}
            style={{
              layout: {
                minWidth: px(0),
                width: px(0),
                flexGrow: 1,
                height: px(28),
                padding: insets(0),
              },
              typography: { size: 13, color: colorToken('textPrimary') },
              material: new SolidMaterial(transparentColor),
              border: { width: 0, style: 'none', color: transparentColor },
            }}
          />
          {(expand || search) && (
            <Tool
              label="Clear search"
              icon="close"
              width={20}
              action={() => {
                onSearchChange('');
                setSearching(false);
              }}
            />
          )}
        </ToolbarGroup>
      )}
    </Row>
  );
}
