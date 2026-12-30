/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  Box,
  Button,
  FileManager,
  Row,
  Text,
  useKeyStyle,
  type FileEntry,
  type FileItem,
  type FileManagerHandle,
  type FileSidebarSection,
  type FileSystemAdapter,
  type MenuEntry,
} from '@kgx/ui';
import { corners, insets, pct, rgba, type UiStyleSpec } from '@kgx/ir';
import type { Volume, VolumesPort } from '../core/ports.js';
import { FilesSettings, useFilesWishes } from './explorer/dialogs.js';
import { withNames } from './explorer/names.js';
import { CLOSED, KEEP, localizePlaces, sectionsOf } from './explorer/places.js';
import { ConnectDialog, UnlockDialog } from './explorer/servers.js';
import {
  FilesSession,
  type FilesDialog,
  type FilesFront,
  type TabAct,
} from './explorer/session.js';
import { quickMenu, type QuickActions } from './explorer/quick.js';
import type { ProgramWindow } from './host.js';
import { QuickView } from './media/quickview.js';
import { withThumbnails } from './media/shown.js';
import type { MediaBridge } from './media/types.js';
import { TabButton } from './tabs.js';
import { useTranslation, useLocalize } from '../locale/i18n.js';

const PLACES: readonly FileSidebarSection[] = [
  {
    title: 'Favourites',
    items: [
      { id: 'Applications', label: 'Applications', icon: 'app-window' },
      { id: 'Desktop', label: 'Desktop', icon: 'monitor' },
      { id: 'Documents', label: 'Documents', icon: 'file' },
      { id: 'Downloads', label: 'Downloads', icon: 'download' },
      { id: 'Music', label: 'Music', icon: 'music' },
      { id: 'Pictures', label: 'Pictures', icon: 'image' },
    ],
  },
  { title: 'Locations', muted: true, items: [{ id: 'Trash', label: 'Trash', icon: 'trash' }] },
];

const SIDEBAR = 210;
/** The place of the disks in a network. */
const NETWORK = 'Network';
/** So far the glass goes on below what lies beside it: an edge between two pixels is not blurred. */
const UNDER = 2;
/** Asks for glass behind the sidebar. */
export function useBackdrop({ backdrop, height }: ProgramWindow, width: number): void {
  React.useEffect(
    () => backdrop?.(width > 0 ? [{ x: 0, y: 0, width: width + UNDER, height }] : []),
    [backdrop, width, height],
  );
}

/** The shell draws the edge of the window. */
export const BARE: UiStyleSpec = {
  corners: corners(0),
  border: { width: 0, style: 'none', color: rgba(0, 0, 0, 0) },
};

const NO_VOLUMES: readonly Volume[] = [];
const none = (): readonly Volume[] => NO_VOLUMES;
const never = () => () => undefined;

/** Where a tab is; its number stays the same while it goes from folder to folder. */
interface FilesTab {
  readonly id: number;
  readonly location: string;
}

/** Where an entry is on the disk; a program from the list is where its parts are. */
const pathOf = (
  disk: FileSystemAdapter,
  item: Pick<FileItem, 'id' | 'kind'>,
): string | undefined => (item.id.startsWith('/') ? item.id : disk.contentsOf?.(item));

/** What a tab is called: the word at the side, or the last part of its path. */
function titleOf(
  location: string,
  sections: readonly FileSidebarSection[],
  { tagOf }: FileSystemAdapter,
): string {
  const place = sections.flatMap(({ items }) => items).find(({ id }) => id === location);
  return place?.label ?? tagOf?.(location) ?? (location.split('/').at(-1) || location);
}

/** Files are at this point of the page; true where something takes them, as in `FileManager`. */
export type DragOut = (
  paths: readonly string[],
  at: { readonly x: number; readonly y: number } | null,
  dropped: boolean,
) => boolean | 'away';

/** The file manager of the kit as a program: its own title bar has the buttons of the window. */
export function FilesApp({
  window,
  disk: whole,
  media,
  places = PLACES,
  first = 'Applications',
  at,
  chosen,
  volumes,
  session: shared,
  onTerminal,
  onCopy,
  onDragOut,
  ownDrag,
  onNewWindow,
  quick,
}: {
  readonly window: ProgramWindow;
  readonly disk: FileSystemAdapter;
  /** What is in the files: small pictures of them, and a look inside without a program. */
  readonly media?: MediaBridge;
  readonly places?: readonly FileSidebarSection[];
  /** The place it opens at. */
  readonly first?: string;
  /** The folder that this window was asked for. */
  readonly at?: string;
  /** What is chosen there. */
  readonly chosen?: readonly string[];
  readonly volumes?: VolumesPort;
  /** What the windows of the program share; one of its own where it is left out. */
  readonly session?: FilesSession;
  /** Opens a shell in a folder. Left out where there is no terminal. */
  readonly onTerminal?: (folder: string) => void;
  /** Puts a text on the clipboard. Left out where there is none. */
  readonly onCopy?: (text: string) => void;
  /** Tells where files are dragged to, as `FileManager` does. */
  readonly onDragOut?: DragOut;
  /** Takes files of other programs. True for those that come from a window of this one. */
  readonly ownDrag?: (paths: readonly string[]) => boolean;
  readonly onNewWindow?: () => void;
  readonly quick?: QuickActions;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  useBackdrop(window, SIDEBAR);
  const [own] = React.useState(() => shared ?? new FilesSession());
  const session = shared ?? own;
  const disk = React.useMemo<FileSystemAdapter>(
    () => ({
      ...withThumbnails(withNames(whole, localize), media),
      dropped: (entries, place) => {
        if (place !== KEEP) return false;
        for (const { id, type } of entries)
          if (type === 'directory' && id.startsWith('/')) session.keep(id, true);
        return true;
      },
    }),
    [whole, media, session, localize],
  );
  const wishes = useFilesWishes(session);
  const command = useKeyStyle() === 'command';
  const disks = React.useSyncExternalStore(
    volumes?.subscribe ?? never,
    volumes?.state ?? none,
    volumes?.state ?? none,
  );
  const [{ tabs, active }, setTabs] = React.useState<{
    readonly tabs: readonly FilesTab[];
    readonly active: number;
  }>(() => ({
    tabs: [{ id: 1, location: at ?? session.wanted?.folder ?? wishes.first ?? first }],
    active: 1,
  }));
  const count = React.useRef(1);
  const location = tabs.find(({ id }) => id === active)?.location ?? first;
  const go = (to: string, tab = active): void =>
    setTabs((was) => ({
      ...was,
      tabs: was.tabs.map((one) => (one.id === tab ? { ...one, location: to } : one)),
    }));
  const [dialog, show] = React.useState<FilesDialog | null>(null);
  const [locked, unlock] = React.useState<Volume | null>(null);
  const [failure, fail] = React.useState<string>();
  const [looked, look] = React.useState<{
    readonly entry: FileEntry;
    readonly beside: readonly FileEntry[];
  } | null>(null);
  const managers = React.useRef(new Map<number, FileManagerHandle>());
  const add = (to: string): void => {
    count.current += 1;
    const id = count.current;
    setTabs((was) => {
      const index = was.tabs.findIndex((one) => one.id === was.active);
      return { tabs: was.tabs.toSpliced(index + 1, 0, { id, location: to }), active: id };
    });
  };
  const close = (id: number): void =>
    setTabs((was) => {
      const index = was.tabs.findIndex((one) => one.id === id);
      if (index < 0 || was.tabs.length === 1) return was;
      const rest = was.tabs.toSpliced(index, 1);
      const next = rest[Math.min(index, rest.length - 1)]?.id ?? was.active;
      return { tabs: rest, active: was.active === id ? next : was.active };
    });
  const step = (by: number): void =>
    setTabs((was) => {
      const index = was.tabs.findIndex((one) => one.id === was.active);
      const next = was.tabs[(index + by + was.tabs.length) % was.tabs.length];
      return next ? { ...was, active: next.id } : was;
    });
  const tab = (act: TabAct): void => {
    if (act === 'new') add(wishes.first ?? first);
    else if (act === 'close') close(active);
    else step(act === 'next' ? 1 : -1);
  };
  // The menus of the bar speak to the tab that is shown now.
  const latest = React.useRef({ active, tab });
  latest.current = { active, tab };
  /** Chosen once, when the window opens. */
  const begun = React.useRef(chosen);
  const live = React.useRef(false);
  live.current = window.controls?.active === true;
  const [front] = React.useState<FilesFront>(() => ({
    manager: () => managers.current.get(latest.current.active) ?? null,
    show,
    tab: (act) => latest.current.tab(act),
  }));
  React.useEffect(() => {
    session.front = front;
    const wanted = begun.current ?? session.wanted?.chosen;
    if (wanted) managers.current.get(latest.current.active)?.choose(wanted);
    begun.current = undefined;
    // A window that has just come takes the keys, as it is the one in use.
    if (live.current) managers.current.get(latest.current.active)?.focus();
    session.wanted = undefined;
    return () => {
      if (session.front === front) session.front = null;
    };
  }, [session, front]);
  // The keys go to the files again after a dialog, and to those of another tab.
  const asks = dialog !== null || locked !== null || looked !== null;
  const before = React.useRef({ asks, active });
  React.useEffect(() => {
    const was = before.current;
    before.current = { asks, active };
    if (!asks && (was.asks || was.active !== active)) managers.current.get(active)?.focus();
  }, [asks, active]);
  const attempt = (work: Promise<unknown>): void => {
    fail(undefined);
    work.catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
  };
  const eject = (volume: Volume): void => {
    const { path } = volume;
    if (path !== undefined)
      for (const one of tabs)
        if (one.location === path || one.location.startsWith(`${path}/`)) go(first, one.id);
    if (volumes) attempt(volumes.eject(volume.id));
  };
  const navigate = (id: string): void => {
    if (!volumes || !id.startsWith(CLOSED)) return go(id);
    const volume = disks.find((one) => one.id === id.slice(CLOSED.length));
    if (volume?.locked === true) unlock(volume);
    else if (volume) attempt(volumes.mount(volume.id).then((path) => go(path)));
  };
  const tags = wishes.tags && disk.tagOf ? (disk.tags ?? []) : [];
  const sections = localizePlaces(
    sectionsOf(places, wishes, disks, tags, {
      label: ({ name }) => t('Eject {name}', { name }),
      act: eject,
    }),
    localize,
  );
  const copyPaths = (): void => {
    const chosen = managers.current.get(active)?.chosen() ?? [];
    const paths = chosen.flatMap((entry) => pathOf(disk, entry) ?? []);
    if (paths.length > 0) onCopy?.(paths.join('\n'));
  };
  const menu = (item: FileItem | null): readonly MenuEntry[] => {
    const terminal = (folder: string): MenuEntry[] =>
      onTerminal && folder.startsWith('/')
        ? [{ label: t('Open in Terminal'), onSelect: () => onTerminal(folder) }]
        : [];
    if (item) {
      const inside = disk.contentsOf?.(item);
      const path = pathOf(disk, item);
      const own = wishes.own.includes(item.id);
      return [
        ...(item.children === undefined
          ? quickMenu(t('Quick Actions'), quick, pathOf(disk, item), () =>
              (managers.current.get(active)?.chosen() ?? []).flatMap(
                (one) => pathOf(disk, one) ?? [],
              ),
            )
          : [{ label: t('Open in New Tab'), onSelect: () => add(item.id) }, ...terminal(item.id)]),
        ...(inside === undefined
          ? []
          : [{ label: t('Show Package Contents'), onSelect: () => go(inside) }]),
        ...(onCopy && path !== undefined
          ? [{ label: t('Copy Path'), shortcut: '⌥⌘C', onSelect: copyPaths }]
          : []),
        ...(item.children !== undefined && item.id.startsWith('/')
          ? [
              {
                label: own ? t('Remove from Sidebar') : t('Add to Sidebar'),
                onSelect: () => session.keep(item.id, !own),
              },
            ]
          : []),
      ];
    }
    return [
      'separator',
      ...terminal(location),
      ...(volumes
        ? [{ label: t('Connect to Server…'), shortcut: '⌘K', onSelect: () => show('connect') }]
        : []),
      { label: t('Files Settings…'), shortcut: '⌘,', onSelect: () => show('settings') },
    ];
  };
  const banner = (
    <>
      {tabs.length > 1 && (
        <Row
          role="tablist"
          gapPx={4}
          style={{ layout: { padding: insets(2, 8, 6, 8), flexShrink: 0 } }}
        >
          {tabs.map((one) => (
            <TabButton
              key={one.id}
              active={one.id === active}
              onChoose={() => setTabs((was) => ({ ...was, active: one.id }))}
              onClose={() => close(one.id)}
            >
              <Text size={12.5} style={{ typography: { truncate: true } }}>
                {titleOf(one.location, sections, disk)}
              </Text>
            </TabButton>
          ))}
        </Row>
      )}
      {failure !== undefined && (
        <Row justify="between" paddingPx={6} role="alert">
          <Text size={12}>{failure}</Text>
          <Button size="sm" onPress={() => fail(undefined)}>
            {t('Dismiss')}
          </Button>
        </Row>
      )}
      {location === NETWORK && volumes && (
        <Row justify="between" style={{ layout: { padding: insets(8) } }}>
          <Text tone="secondary" size={12}>
            {t('Servers you are connected to')}
          </Text>
          <Button size="sm" onPress={() => show('connect')}>
            {t('Connect to Server…')}
          </Button>
        </Row>
      )}
    </>
  );
  return (
    <Box
      onPointerDownEvent={() => {
        session.front = front;
      }}
      onKeyDown={(event) => {
        // What is over the files has the keys.
        if (looked) return;
        if (!event.metaKey && !event.ctrlKey) return;
        const key = event.key.toLowerCase();
        if (key === ',') show('settings');
        else if ((key === '=' || key === '+') && wishes.mode === 'icons') session.scale(1);
        else if (key === '-' && wishes.mode === 'icons') session.scale(-1);
        else if ((key === 'c' || key === 'ç') && event.altKey) copyPaths();
        else if (key === 'k' && volumes) show('connect');
        else if (key === 't') tab('new');
        else if (key === 'n' && !event.shiftKey && !event.altKey && onNewWindow) onNewWindow();
        // The last tab goes with its window, which is for the shell to close.
        else if (key === 'w' && tabs.length > 1) tab('close');
        else if (key === 'tab' && event.ctrlKey) tab(event.shiftKey ? 'previous' : 'next');
        else if ((key === '.' || key === '>') && event.shiftKey)
          session.change({ hidden: !wishes.hidden });
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{ layout: { width: pct(100), height: pct(100), position: 'relative' } }}
    >
      {tabs.map((one) => (
        <Box
          key={one.id}
          style={{
            layout: {
              width: pct(100),
              height: pct(100),
              ...(one.id === active ? {} : { display: 'none' }),
            },
          }}
        >
          <FileManager
            handle={(manager) => {
              if (manager) managers.current.set(one.id, manager);
              else managers.current.delete(one.id);
            }}
            fileSystem={disk}
            locations={sections}
            location={one.location}
            onLocationChange={navigate}
            {...(media ? { onQuickView: (entry, beside) => look({ entry, beside }) } : {})}
            {...(ownDrag ? { ownDrag } : {})}
            onDragOut={
              onDragOut &&
              ((entries, at, dropped) =>
                onDragOut(
                  entries.flatMap((entry) => pathOf(disk, entry) ?? []),
                  at,
                  dropped,
                ))
            }
            mode={wishes.mode}
            onModeChange={(mode) => session.change({ mode })}
            {...(wishes.sort ? { sort: wishes.sort } : {})}
            onSortChange={(sort) => session.change({ sort })}
            groupBy={wishes.groupBy}
            onGroupByChange={(groupBy) => session.change({ groupBy })}
            iconSize={wishes.iconSize}
            onIconSizeChange={(iconSize) => session.change({ iconSize })}
            endings={wishes.endings}
            foldersFirst={wishes.foldersFirst}
            pathBar={wishes.pathBar}
            confirmEmpty={wishes.confirmEmpty}
            returnKey={wishes.returnKey ?? (command ? 'rename' : 'open')}
            menu={menu}
            banner={() => banner}
            height={window.height}
            sidebarWidth={SIDEBAR}
            backdrop={window.backdrop !== undefined}
            windowControls={window.controls}
            style={BARE}
          />
        </Box>
      ))}
      {looked && media && (
        <QuickView
          {...looked}
          media={media}
          disk={disk}
          onSelect={(entry) => {
            look({ ...looked, entry });
            managers.current.get(active)?.choose([entry.id]);
          }}
          onClose={() => {
            look(null);
            managers.current.get(active)?.focus();
          }}
          onOpen={(entry) => {
            look(null);
            if (entry.type === 'directory') go(entry.id);
            else if (disk.open) attempt(disk.open(entry, new AbortController().signal));
          }}
        />
      )}
      {dialog === 'settings' && (
        <FilesSettings session={session} places={places} first={first} onClose={() => show(null)} />
      )}
      {dialog === 'connect' && volumes && (
        <ConnectDialog
          volumes={volumes}
          onDone={(path) => {
            show(null);
            if (path !== null) go(path);
          }}
        />
      )}
      {locked && volumes && (
        <UnlockDialog
          volume={locked}
          volumes={volumes}
          onDone={(path) => {
            unlock(null);
            if (path !== null) go(path);
          }}
        />
      )}
    </Box>
  );
}
