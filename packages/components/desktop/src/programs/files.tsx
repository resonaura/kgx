/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  Box,
  Button,
  FileManager,
  Row,
  Text,
  useKeyStyle,
  type FileManagerHandle,
  type FileSidebarSection,
  type FileSystemAdapter,
  type FileTag,
} from '@kgx/ui';
import { corners, insets, pct, rgba, type UiStyleSpec } from '@kgx/ir';
import type { Volume, VolumesPort } from '../core/ports.js';
import { ConnectDialog, FilesSettings, useFilesWishes } from './explorer/dialogs.js';
import { FilesSession, type FilesDialog, type FilesFront } from './explorer/session.js';
import type { ProgramWindow } from './host.js';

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

const EJECT = {
  width: 24,
  height: 24,
  body: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 5 5 14h14ZM5 19h14"/>',
} as const;
const SIDEBAR = 210;
/** The place of the disks in a network. */
const NETWORK = 'Network';
/** A disk that is not open has no path to go by. */
const CLOSED = 'volume:';

/** Asks for glass behind the sidebar. */
export function useBackdrop({ backdrop, height }: ProgramWindow, width: number): void {
  React.useEffect(() => backdrop?.([{ x: 0, y: 0, width, height }]), [backdrop, width, height]);
}

/** The shell draws the edge of the window. */
export const BARE: UiStyleSpec = {
  corners: corners(0),
  border: { width: 0, style: 'none', color: rgba(0, 0, 0, 0) },
};

/** The places at the side as the person wants them, with the disks and the tags there are. */
function sectionsOf(
  places: readonly FileSidebarSection[],
  without: readonly string[],
  volumes: readonly Volume[],
  tags: readonly FileTag[],
  eject: (volume: Volume) => void,
): readonly FileSidebarSection[] {
  const disks = volumes.map((volume) => ({
    id: volume.path ?? CLOSED + volume.id,
    label: volume.name,
    icon: volume.kind === 'network' ? ('globe' as const) : ('hard-drive' as const),
    ...(volume.ejectable && volume.path !== undefined
      ? {
          action: {
            label: `Eject ${volume.name}`,
            icon: EJECT,
            onActivate: () => eject(volume),
          },
        }
      : {}),
  }));
  const shown = places.map((section, index) => ({
    ...section,
    items: [
      ...section.items.filter(({ id }) => id === '/' && !without.includes(id)),
      ...(index === places.length - 1 ? disks : []),
      ...section.items.filter(({ id }) => id !== '/' && !without.includes(id)),
    ],
  }));
  return [
    ...shown.filter(({ items }) => items.length > 0),
    ...(tags.length > 0
      ? [
          {
            title: 'Tags',
            items: tags.map(({ name, color }) => ({ id: `tag:${name}`, label: name, color })),
          },
        ]
      : []),
  ];
}

const NO_VOLUMES: readonly Volume[] = [];
const none = (): readonly Volume[] => NO_VOLUMES;
const never = () => () => undefined;

/** The file manager of the kit as a program: its own title bar has the buttons of the window. */
export function FilesApp({
  window,
  disk,
  places = PLACES,
  first = 'Applications',
  at,
  volumes,
  session: shared,
  onTerminal,
}: {
  readonly window: ProgramWindow;
  readonly disk: FileSystemAdapter;
  readonly places?: readonly FileSidebarSection[];
  /** The place it opens at. */
  readonly first?: string;
  /** The folder that this window was asked for. */
  readonly at?: string;
  readonly volumes?: VolumesPort;
  /** What the windows of the program share; one of its own where it is left out. */
  readonly session?: FilesSession;
  /** Opens a shell in a folder. Left out where there is no terminal. */
  readonly onTerminal?: (folder: string) => void;
}): React.ReactElement {
  useBackdrop(window, SIDEBAR);
  const [own] = React.useState(() => shared ?? new FilesSession());
  const session = shared ?? own;
  const wishes = useFilesWishes(session);
  const command = useKeyStyle() === 'command';
  const disks = React.useSyncExternalStore(
    volumes?.subscribe ?? never,
    volumes?.state ?? none,
    volumes?.state ?? none,
  );
  const [location, go] = React.useState(at ?? wishes.first ?? first);
  const [dialog, show] = React.useState<FilesDialog | null>(null);
  const [failure, fail] = React.useState<string>();
  const manager = React.useRef<FileManagerHandle>(null);
  const [front] = React.useState<FilesFront>(() => ({ manager: () => manager.current, show }));
  React.useEffect(() => {
    session.front = front;
    return () => {
      if (session.front === front) session.front = null;
    };
  }, [session, front]);
  const asked = React.useRef(false);
  React.useEffect(() => {
    if (asked.current && dialog === null) manager.current?.focus();
    asked.current = dialog !== null;
  }, [dialog]);
  const attempt = (work: Promise<unknown>): void => {
    fail(undefined);
    work.catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
  };
  const eject = (volume: Volume): void => {
    if (volume.path !== undefined && location.startsWith(volume.path)) go(first);
    if (volumes) attempt(volumes.eject(volume.id));
  };
  const navigate = (id: string): void => {
    if (!volumes || !id.startsWith(CLOSED)) return go(id);
    attempt(volumes.mount(id.slice(CLOSED.length)).then(go));
  };
  const tags = wishes.tags && disk.tagOf ? (disk.tags ?? []) : [];
  return (
    <Box
      onPointerDownEvent={() => {
        session.front = front;
      }}
      onKeyDown={(event) => {
        if (!event.metaKey && !event.ctrlKey) return;
        const key = event.key.toLowerCase();
        if (key === ',') show('settings');
        else if (key === 'k' && volumes) show('connect');
        else if ((key === '.' || key === '>') && event.shiftKey)
          session.change({ hidden: !wishes.hidden });
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      <FileManager
        handle={manager}
        fileSystem={disk}
        locations={sectionsOf(places, wishes.without, disks, tags, eject)}
        location={location}
        onLocationChange={navigate}
        mode={wishes.mode}
        onModeChange={(mode) => session.change({ mode })}
        {...(wishes.sort ? { sort: wishes.sort } : {})}
        onSortChange={(sort) => session.change({ sort })}
        endings={wishes.endings}
        foldersFirst={wishes.foldersFirst}
        pathBar={wishes.pathBar}
        confirmEmpty={wishes.confirmEmpty}
        returnKey={wishes.returnKey ?? (command ? 'rename' : 'open')}
        menu={(item) =>
          item
            ? item.children !== undefined && onTerminal && item.id.startsWith('/')
              ? [{ label: 'Open in Terminal', onSelect: () => onTerminal(item.id) }]
              : []
            : [
                'separator',
                ...(onTerminal && location.startsWith('/')
                  ? [{ label: 'Open in Terminal', onSelect: () => onTerminal(location) }]
                  : []),
                ...(volumes
                  ? [
                      {
                        label: 'Connect to Server…',
                        shortcut: '⌘K',
                        onSelect: () => show('connect'),
                      },
                    ]
                  : []),
                { label: 'Files Settings…', shortcut: '⌘,', onSelect: () => show('settings') },
              ]
        }
        banner={() => (
          <>
            {failure !== undefined && (
              <Row justify="between" paddingPx={6} role="alert">
                <Text size={12}>{failure}</Text>
                <Button size="sm" onPress={() => fail(undefined)}>
                  Dismiss
                </Button>
              </Row>
            )}
            {location === NETWORK && volumes && (
              <Row justify="between" style={{ layout: { padding: insets(8) } }}>
                <Text tone="secondary" size={12}>
                  Servers you are connected to
                </Text>
                <Button size="sm" onPress={() => show('connect')}>
                  Connect to Server…
                </Button>
              </Row>
            )}
          </>
        )}
        height={window.height}
        sidebarWidth={SIDEBAR}
        backdrop={window.backdrop !== undefined}
        windowControls={window.controls}
        style={BARE}
      />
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
    </Box>
  );
}
