/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  ActionMenu,
  Box,
  ContextMenu,
  KgxIcon,
  Pressable,
  Row,
  Stack,
  Text,
  type KgxIconProps,
} from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { PHOTO_ICONS } from '../icons.js';
import { photosIn } from '../library/photos.js';
import { KINDS, type Album, type Collection, type PhotoKind } from '../library/types.js';
import type { PhotosSession, PhotosViewState } from '../session.js';
import { KIND_NAMES } from './names.js';

type Icon = NonNullable<KgxIconProps['icon']>;
type Line = readonly [collection: Collection, name: Message, icon: Icon];

const LIBRARY: readonly Line[] = [
  ['library', 'Library', PHOTO_ICONS.library],
  ['favorites', 'Favorites', PHOTO_ICONS.heart],
  ['days', 'Days', 'calendar'],
  ['memories', 'Memories', PHOTO_ICONS.memories],
  ['trips', 'Trips', PHOTO_ICONS.trips],
  ['people', 'People & Pets', 'users'],
  ['featured', 'Featured Photos', 'sparkles'],
];
const UTILITIES: readonly Line[] = [
  ['imports', 'Imports', 'download'],
  ['duplicates', 'Duplicates', 'copy'],
  ['hidden', 'Hidden', 'eye-off'],
  ['deleted', 'Recently Deleted', 'trash'],
  ['map', 'Map', 'compass'],
];
const KIND_ICONS: Readonly<Record<PhotoKind, Icon>> = {
  video: 'film',
  selfie: PHOTO_ICONS.selfie,
  live: PHOTO_ICONS.live,
  portrait: PHOTO_ICONS.portrait,
  panorama: PHOTO_ICONS.panorama,
  screenshot: PHOTO_ICONS.screenshot,
  recording: PHOTO_ICONS.recording,
};

export function Item({
  label,
  icon,
  count,
  on,
  over,
  onPress,
}: {
  readonly label: string;
  readonly icon: Icon;
  readonly count?: number;
  readonly on: boolean;
  /** Photos are held over it. */
  readonly over?: boolean;
  readonly onPress: () => void;
}): React.ReactElement {
  const marked = over === true;
  return (
    <Pressable
      ariaLabel={label}
      ariaSelected={on}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(8),
          width: pct(100),
          height: px(28),
          padding: insets(0, 10),
          flexShrink: 0,
        },
        corners: corners(8, 'superellipse', 1.4),
        material: new SolidMaterial(
          marked
            ? colorToken('accent', 0.32)
            : on
              ? colorToken('selectionHighlight')
              : transparentColor,
        ),
        states:
          marked || on
            ? {}
            : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
      }}
    >
      <KgxIcon icon={icon} size={16} color={colorToken('accent')} />
      <Text
        size={13}
        weight={500}
        style={{ layout: { flexGrow: 1, minWidth: px(0) }, typography: { truncate: true } }}
      >
        {label}
      </Text>
      {count !== undefined && count > 0 && (
        <Text size={11} tone="muted" style={{ typography: { tabularNums: true } }}>
          {String(count)}
        </Text>
      )}
    </Pressable>
  );
}

function Head({
  children,
  open,
  onToggle,
  action,
}: {
  readonly children: string;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly action?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      align="center"
      justify="between"
      style={{ layout: { padding: insets(12, 6, 3, 10), flexShrink: 0 } }}
    >
      <Pressable
        ariaLabel={children}
        ariaExpanded={open}
        onActivate={onToggle}
        style={{
          layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(4) },
          material: new SolidMaterial(transparentColor),
        }}
      >
        <Text size={11} weight={600} tone="muted">
          {children}
        </Text>
        <KgxIcon
          name={open ? 'chevron-down' : 'chevron-right'}
          size={10}
          color={colorToken('textMuted')}
        />
      </Pressable>
      {action}
    </Row>
  );
}

/** What is done with an album from its menu. */
function albumMenu(session: PhotosSession, album: Album, t: ReturnType<typeof useTranslation>) {
  const smart = album.rules !== undefined;
  return [
    {
      label: smart ? t('Edit Smart Album…') : t('Rename Album…'),
      onSelect: () => session.set({ albumSheet: { id: album.id, smart } }),
    },
    'separator' as const,
    {
      label: t('Delete Album'),
      onSelect: () => {
        session.setAlbums((albums) => albums.filter(({ id }) => id !== album.id));
        if (session.state.state().collection === `album:${album.id}`) session.go('library');
      },
    },
  ];
}

export function PhotosSidebar({
  session,
  state,
  held,
  onDrop,
}: {
  readonly session: PhotosSession;
  readonly state: PhotosViewState;
  /** Photos are pulled about now. */
  readonly held: boolean;
  readonly onDrop: (album: Album) => void;
}): React.ReactElement {
  const t = useTranslation();
  const [closed, setClosed] = React.useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = React.useState(false);
  const [over, setOver] = React.useState<string | null>(null);
  const { photos, albums, folders, twins, collection, immich, icloud } = state;
  const counts = React.useMemo(() => {
    const of = (one: Collection): number => photosIn(photos, one, albums).length;
    return {
      ...Object.fromEntries(
        ([...LIBRARY.slice(0, 2), UTILITIES[3], UTILITIES[4]] as const).flatMap((line) =>
          line ? [[line[0], of(line[0])]] : [],
        ),
      ),
      ...Object.fromEntries(KINDS.map((kind) => [`kind:${kind}`, of(`kind:${kind}`)])),
      ...Object.fromEntries(albums.map(({ id }) => [`album:${id}`, of(`album:${id}`)])),
      duplicates: twins.length,
    } as Readonly<Record<string, number>>;
  }, [photos, albums, twins]);

  const head = (id: string, name: string, action?: React.ReactNode): React.ReactElement => (
    <Head
      open={!closed.has(id)}
      onToggle={() => {
        const next = new Set(closed);
        if (!next.delete(id)) next.add(id);
        setClosed(next);
      }}
      action={action}
    >
      {name}
    </Head>
  );
  const item = (one: Collection, name: string, icon: Icon): React.ReactElement => {
    // Hidden photos are not even counted before they are unlocked.
    const count = state.hydrating
      ? one === 'library'
        ? session.previousCount
        : undefined
      : counts[one];
    return (
      <Item
        key={one}
        label={name}
        icon={icon}
        on={collection === one}
        {...(count === undefined ? {} : { count })}
        onPress={() => session.go(one)}
      />
    );
  };

  return (
    <Box ariaLabel={t('Photo Library')} style={{ layout: { width: pct(100), flexShrink: 0 } }}>
      <Stack gapPx={1} style={{ layout: { padding: insets(4, 0, 16, 0), width: pct(100) } }}>
        {LIBRARY.map(([one, name, icon]) => item(one, t(name), icon))}

        {head('utilities', t('Utilities'))}
        {!closed.has('utilities') && UTILITIES.map(([one, name, icon]) => item(one, t(name), icon))}

        {head('kinds', t('Media Types'))}
        {!closed.has('kinds') &&
          KINDS.map((kind) => item(`kind:${kind}`, t(KIND_NAMES[kind]), KIND_ICONS[kind]))}

        {head(
          'albums',
          t('My Albums'),
          <ActionMenu
            open={adding}
            onOpenChange={setAdding}
            aria-label={t('New Album')}
            items={[
              {
                label: t('New Album…'),
                onSelect: () => session.set({ albumSheet: { id: null, smart: false } }),
              },
              {
                label: t('New Smart Album…'),
                onSelect: () => session.set({ albumSheet: { id: null, smart: true } }),
              },
            ]}
            trigger={
              <Pressable
                ariaLabel={t('New Album')}
                title={t('New Album')}
                onActivate={() => setAdding(!adding)}
                style={{
                  layout: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: px(22),
                    height: px(20),
                  },
                  corners: corners(6, 'round'),
                  material: new SolidMaterial(transparentColor),
                  states: {
                    hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) },
                  },
                }}
              >
                <KgxIcon name="plus" size={13} color={colorToken('textSecondary')} />
              </Pressable>
            }
          />,
        )}
        {!closed.has('albums') &&
          albums.map((album) => {
            const takes = held && album.rules === undefined;
            const id: Collection = `album:${album.id}`;
            return (
              <Box
                key={album.id}
                onPointerMoveEvent={() => {
                  if (takes && over !== album.id) setOver(album.id);
                }}
                onPointerLeave={() => setOver(null)}
                onPointerUpEvent={() => {
                  if (takes) onDrop(album);
                  setOver(null);
                }}
                style={{ layout: { width: pct(100) } }}
              >
                <ContextMenu
                  aria-label={album.name}
                  items={albumMenu(session, album, t)}
                  style={{ layout: { width: pct(100) } }}
                >
                  <Item
                    label={album.name}
                    icon={album.rules ? PHOTO_ICONS.smart : PHOTO_ICONS.album}
                    count={counts[id] ?? 0}
                    on={collection === id}
                    over={takes && over === album.id}
                    onPress={() => session.go(id)}
                  />
                </ContextMenu>
              </Box>
            );
          })}
        {!closed.has('albums') &&
          folders.map((folder) => item(`folder:${folder}`, folder, 'folder'))}

        {head('sources', t('Sources'))}
        {!closed.has('sources') && (
          <>
            {item('source:local', t('On This Computer'), 'monitor')}
            <Item
              label={immich.connected ? 'Immich' : t('Connect Immich…')}
              icon="cloud"
              count={state.hydrating ? 0 : immich.assetCount}
              on={collection === 'source:immich'}
              onPress={() =>
                immich.connected ? session.go('source:immich') : session.set({ accountsOpen: true })
              }
            />
            <Item
              label={icloud.connected ? t('iCloud Photos') : t('Connect iCloud…')}
              icon="cloud"
              count={state.hydrating ? 0 : icloud.assetCount}
              on={collection === 'source:icloud'}
              onPress={() =>
                icloud.connected ? session.go('source:icloud') : session.set({ accountsOpen: true })
              }
            />
          </>
        )}
      </Stack>
    </Box>
  );
}
