/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Input, KgxIcon, ScrollView, SidebarLayout, Text } from '@kgx/ui';
import { BARE } from '../files.js';
import type { ProgramWindow } from '../host.js';
import type { PhotoSourceKind } from '../sync/index.js';
import { PhotosAccountsDialog } from './accounts-dialog.js';
import { PhotoLightbox } from './lightbox.js';
import { PHOTOS_CLEAR, PhotoTile, SidebarItem } from './parts.js';
import { PhotosSession, type PhotosFilter } from './session.js';
import { useTranslation } from '../../locale/i18n.js';

const SIDEBAR_W = 216;

export interface PhotosAppProps {
  readonly window?: ProgramWindow;
  readonly session?: PhotosSession;
}

/**
 * Full YuzuOS `Photos` application uniting Local `/Pictures`, Immich, and iCloud Photos with
 * live cross-provider deduplication, album browsing, lightbox inspection, and account setup.
 */
export function PhotosApp({ session: given }: PhotosAppProps): React.ReactElement {
  const t = useTranslation();
  const [fallbackSession] = React.useState(() => new PhotosSession());
  const session = given ?? fallbackSession;
  React.useEffect(() => {
    void session.ensureLocalLoaded();
  }, [session]);
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  const visible = session.filteredPhotos();
  const selected = state.selectedId
    ? (state.photos.find((p) => p.id === state.selectedId) ?? null)
    : null;

  const countBySource = (src: PhotoSourceKind): number =>
    state.photos.filter((p) => p.sources.includes(src)).length;
  const favoritesCount = state.photos.filter((p) => p.favorite).length;
  const videosCount = state.photos.filter((p) => p.mediaType === 'video').length;
  const dedupCount = state.photos.filter(
    (p) => p.sources.length > 1 || p.matchReasons.length > 0,
  ).length;

  const setFilter = (filter: PhotosFilter): void => session.set({ filter, selectedId: null });

  const sidebarBody = (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(2),
          padding: insets(4, 0, 12, 0),
          width: pct(100),
        },
      }}
    >
      <Text
        size={11}
        weight={600}
        tone="muted"
        style={{ layout: { padding: insets(8, 10, 4, 10) } }}
      >
        {t('Library')}
      </Text>
      <SidebarItem
        label={t('All Photos')}
        icon="image"
        count={state.photos.length}
        active={state.filter === 'all'}
        onClick={() => setFilter('all')}
      />
      <SidebarItem
        label={t('Favorites')}
        icon="star"
        count={favoritesCount}
        active={state.filter === 'favorites'}
        onClick={() => setFilter('favorites')}
      />
      <SidebarItem
        label={t('Videos')}
        icon="film"
        count={videosCount}
        active={state.filter === 'videos'}
        onClick={() => setFilter('videos')}
      />
      <SidebarItem
        label={t('Deduplicated')}
        icon="sparkles"
        count={dedupCount}
        active={state.filter === 'deduplicated'}
        onClick={() => setFilter('deduplicated')}
      />

      <Text
        size={11}
        weight={600}
        tone="muted"
        style={{ layout: { padding: insets(14, 10, 4, 10) } }}
      >
        {t('Sources')}
      </Text>
      <SidebarItem
        label={t('On This Computer')}
        icon="monitor"
        count={countBySource('local')}
        active={state.filter === 'local'}
        dotColor="hueGreen"
        onClick={() => setFilter('local')}
      />
      <SidebarItem
        label={state.immich.connected ? 'Immich' : t('Connect Immich…')}
        icon="cloud"
        count={countBySource('immich')}
        active={state.filter === 'immich'}
        {...(state.immich.connected ? { dotColor: 'hueBlue' as const } : {})}
        onClick={() =>
          state.immich.connected ? setFilter('immich') : session.set({ accountsOpen: true })
        }
      />
      <SidebarItem
        label={state.icloud.connected ? t('iCloud Photos') : t('Connect iCloud…')}
        icon="cloud"
        count={countBySource('icloud')}
        active={state.filter === 'icloud'}
        {...(state.icloud.connected ? { dotColor: 'hueViolet' as const } : {})}
        onClick={() =>
          state.icloud.connected ? setFilter('icloud') : session.set({ accountsOpen: true })
        }
      />

      {state.albums.length > 0 && (
        <>
          <Text
            size={11}
            weight={600}
            tone="muted"
            style={{ layout: { padding: insets(14, 10, 4, 10) } }}
          >
            {t('Albums')}
          </Text>
          {state.albums.map((album) => (
            <SidebarItem
              key={album}
              label={album}
              icon="folder"
              active={state.filter === `album:${album}`}
              onClick={() => setFilter(`album:${album}`)}
            />
          ))}
        </>
      )}
    </Box>
  );

  const main = (
    <Box
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          flexGrow: 1,
          minHeight: px(0),
          width: pct(100),
          height: pct(100),
        },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(10),
            height: px(52),
            padding: insets(0, 14),
            flexShrink: 0,
          },
          border: {
            width: 0,
            style: 'solid',
            color: PHOTOS_CLEAR,
            sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(8) },
          }}
        >
          <Text size={14} weight={600} tone="primary">
            {t('Photos')}
          </Text>
          {state.stats.duplicatesRemoved > 0 && (
            <Box
              dataKind="photos-dedup-pill"
              style={{
                layout: { padding: insets(2, 8) },
                corners: corners(6, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('accent', 0.14)),
              }}
            >
              <Text size={11} weight={600} tone="accent">
                {t('Duplicates merged: {count}', {
                  count: state.stats.duplicatesRemoved,
                })}
              </Text>
            </Box>
          )}
        </Box>

        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(6) },
          }}
        >
          <Input
            clearable
            aria-label={t('Search photos')}
            placeholder={t('Search photos, camera, location…')}
            icon={<KgxIcon name="search" size={13} />}
            value={state.query}
            onChange={(query) => session.set({ query })}
            style={{ layout: { width: px(200) } }}
          />
          <Button size="sm" disabled={state.syncing} onClick={() => void session.refreshAll()}>
            {state.syncing ? t('Syncing…') : t('Sync')}
          </Button>
          <Button size="sm" variant="primary" onClick={() => session.set({ accountsOpen: true })}>
            {t('Accounts')}
          </Button>
        </Box>
      </Box>

      <ScrollView
        ariaLabel={t('Photo Grid')}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        {visible.length === 0 ? (
          <Box
            motion={{
              initial: { opacity: 0 },
              animate: { opacity: 1 },
              durationMs: 180,
              ease: 'easeOut',
            }}
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: px(10),
                padding: insets(64, 24),
                width: pct(100),
              },
            }}
          >
            <KgxIcon name="image" size={34} color={colorToken('textMuted')} />
            <Text size={14} weight={600} tone="primary">
              {t('No Photos Here Yet')}
            </Text>
            <Text size={12} tone="secondary">
              {t('Connect Immich or iCloud Photos, or add images to your Pictures folder.')}
            </Text>
            <Button variant="primary" onClick={() => session.set({ accountsOpen: true })}>
              {t('Connect Immich / iCloud')}
            </Button>
          </Box>
        ) : (
          <Box
            key={state.filter}
            motion={{
              initial: { opacity: 0.88, y: 4 },
              animate: { opacity: 1, y: 0 },
              durationMs: 170,
              ease: 'easeOut',
            }}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                wrap: 'wrap',
                alignItems: 'start',
                gap: px(12),
                padding: insets(16),
                width: pct(100),
              },
            }}
          >
            {visible.map((photo, index) => (
              <PhotoTile
                key={photo.id}
                photo={photo}
                size={state.tileSize}
                fallbackIndex={index}
                resolveThumb={
                  !photo.localPath && photo.sources.includes('immich')
                    ? () => session.resolveImmichThumbnail(photo)
                    : undefined
                }
                onOpen={() => session.set({ selectedId: photo.id })}
                onToggleFavorite={() => session.toggleFavorite(photo.id)}
              />
            ))}
          </Box>
        )}
      </ScrollView>

      {selected && (
        <PhotoLightbox
          session={session}
          photos={visible}
          photo={selected}
          onClose={() => session.set({ selectedId: null })}
        />
      )}

      {state.accountsOpen && (
        <PhotosAccountsDialog
          session={session}
          state={state}
          onClose={() => session.set({ accountsOpen: false })}
        />
      )}
    </Box>
  );

  return (
    <Box dataKind="photos-app" style={{ layout: { width: pct(100), height: pct(100) } }}>
      <SidebarLayout
        style={BARE}
        sidebar={{
          width: SIDEBAR_W,
          ariaLabel: t('Photo Library'),
          children: sidebarBody,
        }}
      >
        {main}
      </SidebarLayout>
    </Box>
  );
}
