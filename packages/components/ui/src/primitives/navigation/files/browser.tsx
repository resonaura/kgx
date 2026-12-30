/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { Window } from '../window.js';
import { useSkin } from '../../../design/skin.js';
import { windowContract } from '@kgx/contracts';
import { corners, insets, px, transparentColor, type UiStyleSpec } from '@kgx/ir';
import type { HostBounds, HostKeyEvent } from '@kgx/host';
import { Box, Text, Row } from '../../elements.js';
import { WINDOW_LIGHTS_INSET } from '../../../tokens/chrome.js';
import { SidebarLayout } from '../sidebar-layout.js';
import type { SidebarBackdrop } from '../sidebar.js';
import { useControllable } from '../../kit/controllable.js';
import type { MenuEntry } from '../../kit/menu.js';
import {
  filePath,
  sortFiles,
  type FileItem,
  type FileSort,
  type FileViewProps,
  type FileViewMode,
  fileCount,
} from './model.js';
import { groupLabels, ICON_SIZES, type FileGroupKey } from './groups.js';
import { Slider } from '../../form/slider.js';
import { FileToolbar, fileSortMenu } from './toolbar.js';
import type { FileSidebarSection } from './sidebar.js';
import { FileView } from './view.js';
import { FilePathBar } from './preview.js';
import { WindowControls, type WindowControlsProps } from './lights.js';
import { useRetroExplorer, type RetroExplorerProps } from './retro/shared.js';
import { ClassicFileExplorer } from './retro/classic.js';
import { LunaFileExplorer } from './retro/luna.js';
import { AeroFileExplorer } from './retro/aero.js';
import { MetroFileExplorer } from './retro/metro.js';
import { AcrylFileExplorer } from './retro/acryl.js';
import { FluentFileExplorer } from './retro/fluent.js';
import { useUiLanguage, type Say } from '../../provider/language.js';

export interface FileBrowserProps extends Pick<
  FileViewProps,
  | 'onExpand'
  | 'onFileKeyDown'
  | 'selection'
  | 'onSelectionChange'
  | 'onOpen'
  | 'preview'
  | 'empty'
  | 'sort'
  | 'onSortChange'
  | 'selected'
  | 'onSelectedChange'
  | 'renaming'
  | 'unnamed'
  | 'groundRef'
  | 'onRename'
  | 'onDropItems'
  | 'onDragOut'
  | 'onFilesDrop'
  | 'onDragChange'
  | 'foldersFirst'
  | 'endings'
  | 'groupBy'
  | 'iconSize'
  | 'showItemInfo'
  | 'onMenuChange'
> {
  /** With these the person gathers entries and makes icons larger. */
  readonly onGroupByChange?: (key: FileGroupKey | undefined) => void;
  readonly onIconSizeChange?: (size: number) => void;
  /** Stands after the count of entries, such as the space that is left. */
  readonly note?: string;
  /** The way to what is chosen, below the list. */
  readonly pathBar?: boolean;
  /** macOS NSOpenPanel / NSSavePanel toolbar layout with a centered folder popup. */
  readonly chooserToolbar?: boolean;
  readonly root: FileItem;
  /** A provider can supply just the current listing plus its ancestors. */
  readonly directoryPath?: readonly FileItem[];
  readonly backdrop?: SidebarBackdrop | boolean;
  readonly search?: string;
  readonly onSearchChange?: (query: string) => void;
  readonly externalSearch?: boolean;
  readonly locations?: readonly FileSidebarSection[];
  /** Virtual folders (tags, recents, etc.) keyed by sidebar location id. */
  readonly collections?: Readonly<Record<string, readonly FileItem[]>>;
  readonly location?: string;
  readonly defaultLocation?: string;
  readonly onLocationChange?: (id: string) => void;
  readonly mode?: FileViewMode;
  readonly defaultMode?: FileViewMode;
  readonly onModeChange?: (mode: FileViewMode) => void;
  readonly windowControls?: WindowControlsProps;
  readonly menu?: (item: FileItem | null, directory: FileItem) => readonly MenuEntry[];
  readonly onQuickView?: (item: FileItem) => void;
  readonly onShare?: (item: FileItem) => void;
  readonly onTag?: (item: FileItem) => void;
  readonly banner?: (directory: FileItem) => React.ReactNode;
  readonly height?: number;
  readonly sidebarWidth?: number;
  readonly style?: UiStyleSpec;
}

const groupMenu = (
  current: FileGroupKey | undefined,
  change: (key: FileGroupKey | undefined) => void,
  say: Say,
): MenuEntry[] => [
  { label: say('None'), checked: current === undefined, onSelect: () => change(undefined) },
  'separator',
  ...(['kind', 'modified', 'size', 'tags'] as const).map((key) => ({
    label: say(groupLabels[key]),
    checked: current === key,
    onSelect: () => change(key),
  })),
];

/** Browses an application-owned tree. File mutations and window commands stay with the host. */
export function FileBrowser(props: FileBrowserProps) {
  const language = useUiLanguage();
  const t = language.say;
  const { root, locations, windowControls, height = 480, style, menu, banner, preview } = props;
  const [location, setLocation] = useControllable(
    props.location,
    props.defaultLocation ?? root.id,
    props.onLocationChange,
  );
  const [mode, setMode] = useControllable<FileViewMode>(
    props.mode,
    props.defaultMode ?? 'list',
    props.onModeChange,
  );
  const [selection, select] = useControllable<string | null>(
    props.selection,
    null,
    props.onSelectionChange,
  );
  const [folderSort, setFolderSort] = useControllable<FileSort>(
    props.sort,
    { key: 'name' },
    props.onSortChange,
  );
  const [collectionSort, setCollectionSort] = useControllable<FileSort>(
    props.sort,
    { key: 'opened', descending: true },
    props.onSortChange,
  );
  const [search, setSearch] = useControllable(props.search, '', props.onSearchChange);
  const [history, remember] = React.useState<{ back: string[]; forward: string[] }>({
    back: [],
    forward: [],
  });
  function resolve(id: string): FileItem[] {
    if (props.collections && Object.hasOwn(props.collections, id)) {
      const place = locations?.flatMap((section) => section.items).find((item) => item.id === id);
      return [
        { id, virtual: true, name: place?.label ?? id, children: props.collections[id] ?? [] },
      ];
    }
    return filePath([root], id);
  }
  const resolved = props.directoryPath ?? resolve(location);
  const path = resolved.at(-1)?.children ? resolved : [root];
  const current = path.at(-1) ?? root;
  const sort = current.virtual ? collectionSort : folderSort;
  const setSort = current.virtual ? setCollectionSort : setFolderSort;
  const query = props.externalSearch ? '' : search.trim().toLocaleLowerCase();
  const items = React.useMemo(
    () =>
      query
        ? (current.children?.filter((item) => item.name.toLocaleLowerCase().includes(query)) ?? [])
        : (current.children ?? []),
    [current, query],
  );
  const selectedPath = filePath(items, selection);
  const first =
    mode === 'gallery' && !selectedPath.length
      ? sortFiles(items, sort, props.foldersFirst)[0]
      : undefined;
  const branch = first ? [first] : selectedPath;
  const parents = branch[0]?.ancestors ?? (current.virtual ? [] : path);
  const selected = branch.at(-1);
  const focus = selected ?? null;
  const navigate = (id: string, direction?: 'back' | 'forward') => {
    const next = resolve(id).at(-1);
    if (!props.directoryPath && !next?.children) return;
    if (current.id !== id) {
      remember(({ back, forward }) =>
        direction === 'back'
          ? { back: back.slice(0, -1), forward: [...forward, current.id] }
          : {
              back: [...back, current.id],
              forward: direction === 'forward' ? forward.slice(0, -1) : [],
            },
      );
      setLocation(id);
    }
    select(null);
    setSearch('');
  };
  const open = (item: FileItem) => {
    if (item.children) navigate(item.id);
    else props.onOpen?.(item);
  };
  /** The folder that a drag has begun in, for as long as it lasts. */
  const [origin, setOrigin] = React.useState<string | null>(null);
  const dragging = origin !== null;
  /** It outlives the drag, for the way back. */
  const left = React.useRef<string | null>(null);
  const targets = React.useRef(new Map<string, HostBounds>());
  const measure = React.useCallback((id: string, bounds: HostBounds) => {
    targets.current.set(id, bounds);
  }, []);
  const dropAt = (x: number, y: number): string | null => {
    for (const [id, at] of targets.current)
      if (x >= at.x && x < at.x + at.width && y >= at.y && y < at.y + at.height) return id;
    return null;
  };
  const travel = (direction: 'back' | 'forward') => {
    const id = history[direction].at(-1);
    return id ? () => navigate(id, direction) : undefined;
  };
  const windowSkin = useSkin(windowContract.name);
  const retroExplorer = useRetroExplorer();
  const framed = windowControls && windowSkin.kind('controls') === 'skin';
  const controls = windowControls && !framed ? <WindowControls {...windowControls} /> : null;
  // The bar has 8 at its side already.
  const inBar = controls && (
    <Box style={{ layout: { flexShrink: 0, padding: insets(0, 0, 0, WINDOW_LIGHTS_INSET - 8) } }}>
      {controls}
    </Box>
  );
  const actions = (item: FileItem | null): MenuEntry[] => [
    ...(item ? [{ label: t('Open'), onSelect: () => open(item) }] : []),
    ...(menu?.(item, current) ?? []),
    ...(item || menu ? ['separator' as const] : []),
    { label: t('Sort By'), submenu: fileSortMenu(sort, setSort, t) },
    ...(props.onGroupByChange && (mode === 'icons' || mode === 'list')
      ? [{ label: t('Group By'), submenu: groupMenu(props.groupBy, props.onGroupByChange, t) }]
      : []),
  ];
  const choose = (id: string | null) => {
    select(id);
    const next = filePath(items, id).at(-1);
    if (mode === 'columns' && next?.children) props.onExpand?.(next);
  };
  const onKey = (event: HostKeyEvent, item: FileItem | null): boolean => {
    if (props.onFileKeyDown?.(event, item) === true) return true;
    if (!event.metaKey && !event.ctrlKey) return false;
    const parent = path.at(-2);
    const go =
      event.key === '['
        ? travel('back')
        : event.key === ']'
          ? travel('forward')
          : event.key === 'ArrowUp'
            ? parent && (() => navigate(parent.id))
            : event.key === 'ArrowDown' || event.key.toLowerCase() === 'o'
              ? item && (() => open(item))
              : undefined;
    if (!go) return false;
    event.preventDefault();
    event.stopPropagation();
    go();
    return true;
  };
  const viewContent = (
    <FileView
      // The field that a drag began in has the pointer, and stays while folders open under it.
      key={origin ?? current.id}
      items={items}
      onTag={props.onTag}
      collection={current.virtual}
      mode={mode}
      sort={sort}
      onSortChange={setSort}
      selection={selected?.id ?? null}
      onSelectionChange={choose}
      onExpand={props.onExpand}
      onFileKeyDown={onKey}
      selected={props.selected}
      onSelectedChange={props.onSelectedChange}
      renaming={props.renaming}
      unnamed={props.unnamed}
      groundRef={props.groundRef}
      onRename={props.onRename}
      onDropItems={props.onDropItems}
      onDragOut={props.onDragOut}
      onFilesDrop={props.onFilesDrop}
      onDragChange={(active) => {
        if (active) {
          targets.current.clear();
          left.current = current.id;
        }
        setOrigin(active ? current.id : null);
        props.onDragChange?.(active);
      }}
      sprung={origin === null || origin === current.id ? null : current.id}
      onSpring={
        mode === 'icons' || mode === 'list'
          ? (id) => {
              const to = id ?? left.current;
              // A place that only takes things does not open.
              if (locations?.some(({ drop }) => drop?.id === to)) return;
              if (to !== null && to !== current.id) navigate(to);
            }
          : undefined
      }
      dropAt={dropAt}
      foldersFirst={props.foldersFirst}
      endings={props.endings}
      groupBy={props.groupBy}
      iconSize={props.iconSize}
      showItemInfo={props.showItemInfo}
      onMenuChange={props.onMenuChange}
      onOpen={open}
      menu={actions}
      preview={preview}
      empty={
        query ? (
          <Box paddingPx={24}>
            <Text tone="secondary">{t('No matching files')}</Text>
          </Box>
        ) : (
          props.empty
        )
      }
    />
  );
  if (retroExplorer) {
    const parent = path.length > 1 ? path[path.length - 2] : undefined;
    const retroProps: RetroExplorerProps = {
      root,
      path,
      current,
      items,
      selected,
      selection: selected?.id ?? null,
      locations,
      mode,
      sort,
      search,
      height,
      sidebarWidth: props.sidebarWidth,
      windowControls,
      style,
      banner,
      preview,
      empty: props.empty,
      onBack: travel('back'),
      onForward: travel('forward'),
      onUp: parent ? () => navigate(parent.id) : undefined,
      onNavigate: navigate,
      onOpen: open,
      onSelect: choose,
      onExpand: props.onExpand,
      onModeChange: (next) => {
        setMode(next);
        if (next === 'columns' && selected?.children) props.onExpand?.(selected);
      },
      onSortChange: setSort,
      onSearchChange: (value) => {
        setSearch(value);
        select(null);
      },
      onFileKeyDown: props.onFileKeyDown,
      onShare: props.onShare,
      onTag: props.onTag,
      menu: actions,
      rawMenu: menu?.(focus, current),
      viewContent,
    };
    if (retroExplorer === 'classic') return <ClassicFileExplorer {...retroProps} />;
    if (retroExplorer === 'luna') return <LunaFileExplorer {...retroProps} />;
    if (retroExplorer === 'aero') return <AeroFileExplorer {...retroProps} />;
    if (retroExplorer === 'metro') return <MetroFileExplorer {...retroProps} />;
    if (retroExplorer === 'acryl') return <AcrylFileExplorer {...retroProps} />;
    return <FluentFileExplorer {...retroProps} />;
  }
  const content = (
    <SidebarLayout
      height={framed ? undefined : height}
      style={
        framed
          ? {
              selectNone: true,
              corners: corners(0),
              border: { width: 0, color: transparentColor },
              layout: { minHeight: px(0), flexShrink: 1, flexGrow: 1 },
            }
          : { selectNone: true, ...style }
      }
      sidebar={
        locations
          ? {
              sections: locations,
              ariaLabel: t('File locations'),
              width: props.sidebarWidth,
              header: controls,
              selection: current.id,
              onSelectionChange: navigate,
              backdrop: props.backdrop,
              onMeasure: dragging ? measure : undefined,
            }
          : undefined
      }
      toolbar={(trigger) => (
        <FileToolbar
          // The sidebar has the buttons of the window, but a narrow window hides it.
          leading={
            locations
              ? trigger && (
                  <Row gapPx={8} align="center">
                    {inBar}
                    {trigger}
                  </Row>
                )
              : inBar
          }
          title={mode === 'columns' && selected?.children ? selected.name : current.name}
          chooserMode={props.chooserToolbar}
          locationIcon={(() => {
            const raw = locations
              ?.flatMap((section) => section.items)
              .find((item) => item.id === current.id)?.icon;
            return raw && !React.isValidElement(raw) ? raw : 'folder';
          })()}
          locationMenu={path
            .slice()
            .reverse()
            .map((dir) => ({
              label: dir.name,
              checked: dir.id === current.id,
              onSelect: () => navigate(dir.id),
            }))}
          mode={mode}
          onModeChange={(next) => {
            setMode(next);
            if (next === 'columns' && selected?.children) props.onExpand?.(selected);
          }}
          onBack={travel('back')}
          onForward={travel('forward')}
          sort={sort}
          onSortChange={setSort}
          search={search}
          onSearchChange={(value) => {
            setSearch(value);
            select(null);
          }}
          actions={menu?.(focus, current)}
          hasSelection={!!selected}
          onQuickView={
            props.onQuickView ? () => selected && props.onQuickView?.(selected) : undefined
          }
          onShare={props.onShare ? () => selected && props.onShare?.(selected) : undefined}
          onTag={props.onTag ? () => selected && props.onTag?.(selected) : undefined}
        />
      )}
    >
      {banner?.(current)}
      {viewContent}
      {props.pathBar !== false && (
        <FilePathBar
          items={[...parents, ...branch]}
          onOpen={open}
          status={[
            fileCount(items, props.selected ?? (selected ? [selected.id] : []), language),
            ...(props.note === undefined ? [] : [props.note]),
          ].join(', ')}
        >
          {mode === 'icons' && props.onIconSizeChange && (
            <Slider
              aria-label={t('Icon size')}
              size="sm"
              min={ICON_SIZES.least}
              max={ICON_SIZES.most}
              step={4}
              value={props.iconSize ?? ICON_SIZES.usual}
              onChange={props.onIconSizeChange}
              style={{ layout: { width: px(84), flexShrink: 0, margin: insets(0, 0, 0, 8) } }}
            />
          )}
        </FilePathBar>
      )}
    </SidebarLayout>
  );
  return framed ? (
    <Window height={height} controls={windowControls} title={current.name} style={style}>
      {content}
    </Window>
  ) : (
    content
  );
}
