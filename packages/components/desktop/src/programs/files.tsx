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
  type FileSystemAdapter,
  type MenuEntry,
} from '@kgx/ui';
import { corners, insets, pct, rgba, type UiStyleSpec } from '@kgx/ir';
import type { Volume } from '../core/ports.js';
import { shareEntry, pathOf, titleOf, type FilesTab, type FilesProps } from './explorer/props.js';
import { NEARBY_PLACE, NearbyPage, NearbySendModal, withNearbyPlace } from '../nearby/view.js';
import { FilesSettings, useFilesWishes } from './explorer/dialogs.js';
import { icloudItemMenu, useICloudSync, withICloudSyncBadge } from './explorer/icloud.js';
import { withNames } from './explorer/names.js';
import { PLACES, CLOSED, KEEP, localizePlaces, sectionsOf } from './explorer/places.js';
import { ConnectDialog, UnlockDialog } from './explorer/servers.js';
import {
  FilesSession,
  type FilesDialog,
  type FilesFront,
  type TabAct,
} from './explorer/session.js';
import { quickMenu } from './explorer/quick.js';
import type { ProgramWindow } from './host.js';
import { ShareDialog } from './media/share.js';
import { QuickView } from './media/quickview.js';
import { withThumbnails } from './media/shown.js';
import type { MediaBridge } from './media/types.js';
import { TabButton } from './tabs.js';
import { useTranslation, useLocalize } from '../locale/i18n.js';

const SIDEBAR = 210;
/** The place of the disks in a network. */
const NETWORK = 'Network';
/** So far the glass goes on below what lies beside it: an edge between two pixels is not blurred. */
const UNDER = 2;
/** Asks for glass behind the sidebar. */
export function useBackdrop({ backdrop, height }: ProgramWindow, width: number): void {
  React.useLayoutEffect(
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

export type { DragOut } from './explorer/props.js';

/** The file manager of the kit as a program: its own title bar has the buttons of the window. */
export function FilesApp(props: FilesProps): React.ReactElement {
  const {
    window,
    disk: whole,
    media: rawMedia,
    places = PLACES,
    first = 'Applications',
    at,
    chosen,
    volumes,
    icloudSync,
    nearby,
    session: shared,
    onTerminal,
    onCopy,
    onDragOut,
    ownDrag,
    onNewWindow,
    quick,
  } = props;
  const t = useTranslation();
  const localize = useLocalize();
  useBackdrop(window, SIDEBAR);
  const [sharing, share] = React.useState<FileEntry>();
  const media = React.useMemo<MediaBridge | undefined>(
    () =>
      rawMedia && {
        ...rawMedia,
        sharing: {
          ...rawMedia.sharing,
          ...(nearby ? { nearby } : {}),
          ...(onCopy ? { copyName: onCopy } : {}),
        },
      },
    [rawMedia, nearby, onCopy],
  );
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
  const [sending, setSending] = React.useState<readonly string[] | null>(null);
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
  const asks =
    dialog !== null || locked !== null || !!sharing || looked !== null || sending !== null;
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
  const sync = useICloudSync(icloudSync);
  const placesWithNearby = React.useMemo(
    () => withNearbyPlace(places, nearby !== undefined),
    [nearby, places],
  );
  const tags = wishes.tags && disk.tagOf ? (disk.tags ?? []) : [];
  const sections = withICloudSyncBadge(
    localizePlaces(
      sectionsOf(placesWithNearby, wishes, disks, tags, {
        label: ({ name }) => t('Eject {name}', { name }),
        act: eject,
      }),
      localize,
    ),
    sync,
  );
  const sendChosen = (entries: readonly FileEntry[]): void => {
    if (entries.length === 1 && entries[0] && media) return share(entries[0]);
    const paths = entries.flatMap((entry) => pathOf(disk, entry) ?? []);
    if (
      nearby &&
      paths.length > 0 &&
      paths.length === entries.length &&
      !media?.sharing?.settings?.state().wishes.desk.disabledShares.includes('nearby')
    )
      setSending(paths);
    else fail(localize('Unavailable'));
  };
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
        ...(media || (nearby && path !== undefined)
          ? [
              {
                label: localize('Share…'),
                onSelect: () => {
                  const chosen = managers.current.get(active)?.chosen() ?? [];
                  if (chosen.some((e) => e.id === item.id)) sendChosen(chosen);
                  else sendChosen([shareEntry(item, location)]);
                },
              },
            ]
          : []),
        ...icloudItemMenu(item, disk, t, attempt),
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
        if (looked || sharing) return;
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
            {...(nearby && one.location === NEARBY_PLACE
              ? { page: <NearbyPage nearby={nearby} onOpenFolder={(folder) => go(folder)} /> }
              : {})}
            {...(nearby || media ? { onSend: sendChosen } : {})}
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
      {sharing && media && (
        <ShareDialog entry={sharing} media={media} close={() => share(undefined)} />
      )}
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
      {sending && nearby && (
        <NearbySendModal nearby={nearby} paths={sending} onClose={() => setSending(null)} />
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
