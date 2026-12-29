/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, insets, pct, px } from '@kgx/ir';
import { Box, ContextMenu, KgxIcon, Pressable, Row, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { Strip } from '../../media/strip.js';
import { GAP, rowsOf, type GridRow } from '../library/rows.js';
import { groupsBy, placeOf, type PhotoGroup, type Span } from '../library/times.js';
import type { LibraryPhoto } from '../library/types.js';
import { KEPT_FOR, type PhotosSession, type PhotosViewState } from '../session.js';
import { photoMenu } from './actions.js';
import { Glass } from './glass.js';
import { groupName } from './names.js';
import { PhotoTile } from './tile.js';

const SIDE = 14;

export interface GridProps {
  readonly session: PhotosSession;
  readonly state: PhotosViewState;
  readonly photos: readonly LibraryPhoto[];
  /** What stands together under one heading. Without it there are no headings. */
  readonly span?: Span;
  /** Where it is opened: the newest are at the end of the library. */
  readonly from?: 'start' | 'end';
  /** The photo that is to be in sight. */
  readonly look?: string | null;
  /** Follows the pointer that took photos and has not let them go. */
  readonly onTake: (ids: readonly string[], event: HostSurfacePointerEvent) => void;
  /** The rows as they are, for the arrow keys. */
  readonly rowsRef: React.RefObject<readonly GridRow[]>;
}

function Heading({ group, span, all }: { group: PhotoGroup; span: Span; all: () => void }) {
  const t = useTranslation();
  const [name, more] = groupName(useSystemTimeLocale(), group, span);
  return (
    <Row
      align="center"
      justify="between"
      style={{ layout: { height: pct(100), padding: insets(10, 2, 0, 2) } }}
    >
      <Row align="center" gapPx={8}>
        <Text size={15} weight={700}>
          {name}
        </Text>
        {more !== '' && (
          <Text size={13} tone="secondary">
            {more}
          </Text>
        )}
      </Row>
      <Pressable
        ariaLabel={t('Select All')}
        onActivate={all}
        style={{ layout: { padding: insets(4, 6) } }}
      >
        <KgxIcon name="check" size={14} color={colorToken('textMuted')} />
      </Pressable>
    </Row>
  );
}

/** Photos in rows, of which only those in sight are there. */
export function PhotoGrid({
  session,
  state,
  photos,
  span,
  from = 'start',
  look,
  onTake,
  rowsRef,
}: GridProps): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  // A guess that the first layout corrects, so that the first frame is not empty.
  const [room, setRoom] = React.useState(780);
  const [top, setTop] = React.useState(0);
  const { tile, square, chosen, collection } = state;
  const rows = React.useMemo(() => {
    const groups = span ? groupsBy(photos, span) : [{ id: 'all', at: 0, photos, place: null }];
    return room > 0
      ? rowsOf(groups, room - SIDE * 2, tile, { square, heads: span !== undefined })
      : [];
  }, [photos, span, room, tile, square]);
  rowsRef.current = rows;
  const heights = React.useMemo(() => rows.map(({ height }) => height), [rows]);

  const last = React.useRef<{ id: string; at: number } | null>(null);
  const anchor = React.useRef<string | null>(null);
  const down = (photo: LibraryPhoto, event: HostSurfacePointerEvent): void => {
    const { id } = photo;
    // Another button asks what can be done with what is chosen, or with this one.
    if (event.button !== 0 || (event.ctrlKey === true && event.metaKey !== true)) {
      if (!chosen.has(id)) session.set({ chosen: new Set([id]) });
      return;
    }
    const now = performance.now();
    const twice = last.current?.id === id && now - last.current.at < 420;
    last.current = twice ? null : { id, at: now };
    if (twice && collection !== 'deleted') return session.open(id);
    if (event.metaKey === true) {
      const next = new Set(chosen);
      if (!next.delete(id)) next.add(id);
      anchor.current = id;
      return session.set({ chosen: next });
    }
    if (event.shiftKey === true && anchor.current !== null) {
      const start = photos.findIndex((one) => one.id === anchor.current);
      const end = photos.findIndex((one) => one.id === id);
      const range = photos.slice(Math.min(start, end), Math.max(start, end) + 1);
      return session.set({ chosen: new Set(range.map((one) => one.id)) });
    }
    anchor.current = id;
    const held = chosen.has(id) ? [...chosen] : [id];
    if (!chosen.has(id)) session.set({ chosen: new Set([id]) });
    onTake(held, event);
  };

  const lookAt = look
    ? rows.findIndex(
        (row) => row.kind === 'photos' && row.of.some(({ photo }) => photo.id === look),
      )
    : -1;
  const shown = lookAt >= 0 ? lookAt : from === 'end' ? rows.length - 1 : undefined;

  const seen = rows[top];
  const [first] = seen?.kind === 'photos' ? seen.of : [];
  const title =
    !span && first && from === 'end'
      ? groupName(
          system,
          {
            id: '',
            at: first.photo.takenAt,
            photos: [],
            place: placeOf(seen?.kind === 'photos' ? seen.of.map(({ photo }) => photo) : []),
          },
          'day',
        )
      : null;
  const picked = photos.filter(({ id }) => chosen.has(id));

  return (
    <ContextMenu
      aria-label={t('Photos')}
      items={photoMenu(session, picked, t)}
      style={{
        layout: {
          display: 'flex',
          flexGrow: 1,
          minHeight: px(0),
          width: pct(100),
          position: 'relative',
        },
      }}
    >
      <Box
        role="listbox"
        ariaLabel={t('Photo Grid')}
        onLayout={({ width }) => {
          if (width > 0 && Math.abs(width - room) > 1) setRoom(width);
        }}
        style={{
          layout: {
            display: 'flex',
            flexGrow: 1,
            minHeight: px(0),
            width: pct(100),
            height: pct(100),
          },
        }}
      >
        {room > 0 && (
          <Strip
            key={collection}
            heights={heights}
            padding={SIDE}
            foot={from === 'end' ? 64 : SIDE}
            onTop={setTop}
            {...(shown === undefined ? {} : { shown })}
          >
            {(index) => {
              const row = rows[index];
              if (!row) return null;
              if (row.kind === 'head')
                return (
                  <Box style={{ layout: { padding: insets(0, SIDE), height: pct(100) } }}>
                    <Heading
                      group={row.group}
                      span={span ?? 'day'}
                      all={() =>
                        session.set({ chosen: new Set(row.group.photos.map(({ id }) => id)) })
                      }
                    />
                  </Box>
                );
              return (
                <Row gapPx={GAP} align="start" style={{ layout: { padding: insets(0, SIDE) } }}>
                  {row.of.map(({ photo, width }) => (
                    <PhotoTile
                      key={photo.id}
                      session={session}
                      photo={photo}
                      width={width}
                      height={row.height - GAP}
                      chosen={chosen.has(photo.id)}
                      onDown={down}
                      {...(photo.deletedAt === null
                        ? {}
                        : {
                            note: t('Days left: {count}', {
                              count: Math.max(
                                1,
                                Math.ceil((photo.deletedAt + KEPT_FOR - Date.now()) / 86_400_000),
                              ),
                            }),
                          })}
                    />
                  ))}
                </Row>
              );
            }}
          </Strip>
        )}
      </Box>
      {title && (
        <Glass
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(SIDE + 4), top: px(8) },
              padding: insets(5, 11),
              display: 'flex',
              direction: 'row',
              gap: px(6),
            },
            pointerEvents: 'none',
          }}
        >
          <Text size={12} weight={700}>
            {title[0]}
          </Text>
          {title[1] !== '' && (
            <Text size={12} tone="secondary">
              {title[1]}
            </Text>
          )}
        </Glass>
      )}
    </ContextMenu>
  );
}
