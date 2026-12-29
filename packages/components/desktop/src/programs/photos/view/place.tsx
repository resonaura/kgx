/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { insets, px } from '@kgx/ir';
import { Button, Row, SegmentedControl } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { Duplicates, LockedAway, Memories, People, Periods } from '../collections/collections.js';
import { PhotoMap } from '../collections/map.js';
import type { GridRow } from '../library/rows.js';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession, PhotosViewState } from '../session.js';
import { Nothing } from './cards.js';
import { Glass } from './glass.js';
import { PhotoGrid } from './grid.js';

type Scale = PhotosViewState['scale'];

/** Whether a place shows photos in rows. */
export const isGrid = ({ collection, scale, unlocked }: PhotosViewState): boolean =>
  collection === 'library'
    ? scale === 'all'
    : !['memories', 'trips', 'people', 'duplicates', 'map'].includes(collection) &&
      (collection !== 'hidden' || unlocked);

function Empty({ session, state }: { session: PhotosSession; state: PhotosViewState }) {
  const t = useTranslation();
  const { collection, query, loaded, albums } = state;
  if (!loaded) return <Nothing icon="image" title={t('Opening the Library…')} />;
  if (query.trim() !== '')
    return <Nothing icon="search" title={t('No Results for “{query}”', { query })} />;
  if (collection === 'deleted')
    return (
      <Nothing icon="trash" title={t('No Deleted Photos')}>
        {t('What you delete stays here for 30 days and can be taken back.')}
      </Nothing>
    );
  const album = albums.find(({ id }) => collection === `album:${id}`);
  if (album)
    return (
      <Nothing icon="image" title={t('This Album Is Empty')}>
        {album.rules
          ? t('No photo fits the rules of this album yet.')
          : t('Drag photos to the album in the sidebar.')}
      </Nothing>
    );
  if (collection !== 'library') return <Nothing icon="image" title={t('No Photos Here Yet')} />;
  return (
    <Nothing
      icon="image"
      title={t('No Photos Here Yet')}
      action={
        <Button variant="primary" onClick={() => session.set({ accountsOpen: true })}>
          {t('Connect Immich / iCloud')}
        </Button>
      }
    >
      {t('Connect Immich or iCloud Photos, or add images to your Pictures folder.')}
    </Nothing>
  );
}

/** What is in the open place, however that is shown. */
export function Place({
  session,
  state,
  photos,
  onTake,
  rowsRef,
}: {
  readonly session: PhotosSession;
  readonly state: PhotosViewState;
  readonly photos: readonly LibraryPhoto[];
  readonly onTake: (ids: readonly string[], event: HostSurfacePointerEvent) => void;
  readonly rowsRef: React.RefObject<readonly GridRow[]>;
}): React.ReactElement {
  const t = useTranslation();
  const { collection, scale, unlocked, chosen } = state;
  const near = React.useCallback(
    (id: string) =>
      session.set({
        scale: session.state.state().scale === 'years' ? 'months' : 'all',
        chosen: new Set([id]),
      }),
    [session],
  );
  const part = (): React.ReactElement => {
    if (collection === 'hidden' && !unlocked) return <LockedAway session={session} />;
    if (collection === 'memories') return <Memories session={session} of="all" />;
    if (collection === 'trips') return <Memories session={session} of="trips" />;
    if (collection === 'people') return <People session={session} state={state} />;
    if (collection === 'duplicates') return <Duplicates session={session} state={state} />;
    if (collection === 'map') return <PhotoMap session={session} photos={photos} />;
    if (photos.length === 0) return <Empty session={session} state={state} />;
    if (collection === 'library' && scale !== 'all')
      return (
        <Periods
          key={scale}
          session={session}
          photos={photos}
          span={scale === 'years' ? 'year' : 'month'}
          onOpen={near}
        />
      );
    return (
      <PhotoGrid
        key={collection}
        session={session}
        state={state}
        photos={photos}
        {...(collection === 'days' || collection.startsWith('memory:')
          ? { span: 'day' as const }
          : {})}
        from={collection === 'library' ? 'end' : 'start'}
        look={[...chosen].at(-1) ?? null}
        onTake={onTake}
        rowsRef={rowsRef}
      />
    );
  };
  return (
    <>
      {part()}
      {collection === 'library' && photos.length > 0 && (
        <Row
          justify="center"
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(0), right: px(0), bottom: px(14) },
            },
          }}
        >
          <Glass style={{ layout: { padding: insets(3), width: px(300) } }}>
            <SegmentedControl<Scale>
              even
              size="sm"
              aria-label={t('Period')}
              items={[
                { value: 'years', label: t('Years') },
                { value: 'months', label: t('Months') },
                { value: 'all', label: t('All Photos') },
              ]}
              value={scale}
              onChange={(next) => session.set({ scale: next })}
            />
          </Glass>
        </Row>
      )}
    </>
  );
}
