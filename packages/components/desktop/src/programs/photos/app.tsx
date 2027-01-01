/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Row, SidebarLayout, Text, WindowControls } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { ViewerPill, ViewerTool } from '../viewer/tool.js';
import { PhotosAccountsDialog } from './accounts-dialog.js';
import { EditRoom } from './edit/room.js';
import { handlePhotosKeys } from './keys.js';
import type { GridRow } from './library/rows.js';
import { PhotosSession } from './session.js';
import { putInto } from './view/actions.js';
import { PhotoInfo } from './view/info.js';
import { LargePhoto } from './view/large.js';
import { collectionName } from './view/names.js';
import { isGrid, Place } from './view/place.js';
import { PhotosSidebar } from './view/sidebar.js';
import { AlbumSheet, EraseSheet } from './view/sheets.js';
import { Slideshow } from './view/slideshow.js';
import { HEADER, PhotosToolbar } from './view/toolbar.js';

const SIDEBAR = 208;
const NARROW = 620;
/** So far the pointer goes with photos before they are pulled, and not only pressed. */
const PULLED = 6;
const FALLBACK: ProgramWindow = { width: 1040, height: 680 };

export interface PhotosAppProps {
  readonly window?: ProgramWindow;
  readonly session?: PhotosSession;
}

interface Held {
  readonly ids: readonly string[];
  readonly x: number;
  readonly y: number;
}

/** Places that show groups, or a part of the photos: the number of all of them says nothing there. */
const GROUPED: ReadonlySet<string> = new Set(['trips', 'people', 'duplicates']);

/** Photos of YuzuOS: one library of this computer, Immich and iCloud, with a dark room in it. */
export function PhotosApp({
  window = FALLBACK,
  session: given,
}: PhotosAppProps): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const [own] = React.useState(() => given ?? new PhotosSession());
  const session = given ?? own;
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  React.useEffect(() => {
    void session.ensureLocalLoaded();
  }, [session]);

  const [wanted, setWanted] = React.useState(true);
  const { openId, editing, chosen, info } = state;
  const ground = useWindowKeys(window, `${openId ?? ''} ${String(editing)}`);
  const photos = React.useMemo(
    () => session.shown(),
    [session, state.photos, state.collection, state.albums, state.query, state.unlocked],
  );
  const open = session.photo(openId);
  const aside = wanted && !open && window.width >= NARROW;
  useBackdrop(window, aside ? SIDEBAR : 0);
  const rowsRef = React.useRef<readonly GridRow[]>([]);
  const drmProtected = state.collection === 'hidden' || Boolean(open?.hidden);
  const setProtected = window.setContentProtected;
  React.useEffect(() => {
    setProtected?.(drmProtected);
    return () => setProtected?.(false);
  }, [setProtected, drmProtected]);
  const windowActive = window.controls?.active;
  React.useEffect(() => {
    if (windowActive === false && state.unlocked) session.lockHidden();
  }, [windowActive, state.unlocked, session]);

  const taken = React.useRef<Held | null>(null);
  const [held, setHeld] = React.useState<Held | null>(null);
  const move = (event: HostSurfacePointerEvent): void => {
    const { current } = taken;
    if (!current) return;
    // The button was let go somewhere else.
    if (event.buttons === 0) return letGo();
    const { clientX, clientY, rect } = event;
    if (!held && Math.hypot(clientX - current.x, clientY - current.y) < PULLED) return;
    setHeld({ ids: current.ids, x: clientX - rect.left, y: clientY - rect.top });
  };
  const letGo = (): void => {
    // A press on one of many that did not pull them chooses this one.
    if (taken.current && !held && taken.current.ids.length > 1) {
      const last = taken.current.ids.at(-1);
      if (last !== undefined) session.set({ chosen: new Set([last]) });
    }
    taken.current = null;
    setHeld(null);
  };

  const { controls } = window;
  const buttons = controls && <WindowControls {...controls} />;
  const picked = open ? [open] : photos.filter(({ id }) => chosen.has(id));
  const [about] = picked;

  return (
    <Box
      boxRef={ground}
      dataKind="photos-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (!handlePhotosKeys(session, rowsRef.current, event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerMoveEvent={move}
      onPointerUpEvent={letGo}
      style={{
        layout: { position: 'relative', width: pct(100), height: pct(100), overflow: 'hidden' },
      }}
    >
      {open && editing ? (
        <EditRoom session={session} photo={open} window={window} buttons={buttons} />
      ) : (
        <SidebarLayout
          collapses={false}
          style={BARE}
          height={window.height}
          {...(aside
            ? {
                sidebar: {
                  width: SIDEBAR,
                  ariaLabel: t('Photo Library'),
                  backdrop: window.backdrop !== undefined,
                  header: (
                    <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                      {buttons}
                      <ViewerPill>
                        <ViewerTool
                          label={t('Hide Sidebar')}
                          icon="panel-left"
                          on
                          onPress={() => setWanted(false)}
                        />
                      </ViewerPill>
                    </Row>
                  ),
                  children: (
                    <PhotosSidebar
                      session={session}
                      state={state}
                      held={held !== null}
                      onDrop={(album) => held && putInto(session, album, held.ids)}
                    />
                  ),
                },
              }
            : {})}
        >
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                flexGrow: 1,
                minWidth: px(0),
                minHeight: px(0),
                height: pct(100),
              },
            }}
          >
            <PhotosToolbar
              session={session}
              state={state}
              title={collectionName(state, session.memories(), system, t)}
              count={
                GROUPED.has(state.collection)
                  ? 0
                  : state.hydrating
                    ? state.collection === 'library' && !state.query
                      ? (session.previousCount ?? 0)
                      : 0
                    : photos.length
              }
              open={open}
              picked={picked}
              grid={!open && isGrid(state)}
              buttons={buttons}
              aside={aside}
              width={window.width - (aside ? SIDEBAR : 78)}
              onAside={() => (open ? session.open(null) : setWanted(true))}
            />
            <Row
              align="stretch"
              gapPx={0}
              style={{
                layout: { position: 'relative', flexGrow: 1, minHeight: px(0), width: pct(100) },
              }}
            >
              {open ? (
                <LargePhoto session={session} photos={photos} photo={open} film />
              ) : (
                <Box
                  style={{
                    layout: {
                      position: 'relative',
                      display: 'flex',
                      direction: 'column',
                      flexGrow: 1,
                      minWidth: px(0),
                      minHeight: px(0),
                      height: pct(100),
                    },
                  }}
                >
                  <Place
                    session={session}
                    state={state}
                    photos={photos}
                    onTake={(ids, { clientX: x, clientY: y }) => {
                      if (state.collection === 'hidden') return;
                      taken.current = { ids, x, y };
                    }}
                    rowsRef={rowsRef}
                  />
                </Box>
              )}
              {info && about && <PhotoInfo session={session} photo={about} />}
            </Row>
          </Box>
        </SidebarLayout>
      )}

      {held && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(held.x + 12), top: px(held.y + 10) },
              padding: insets(4, 11),
              zIndex: 50,
            },
            corners: corners(99, 'round'),
            material: new SolidMaterial(colorToken('accent')),
            shadows: [{ offsetX: 0, offsetY: 5, blurRadius: 16, color: rgba(0, 0, 0, 0.28) }],
            pointerEvents: 'none',
          }}
        >
          <Text
            size={12}
            weight={600}
            style={{ typography: { color: colorToken('accentForeground') } }}
          >
            {t('Photos: {count}', { count: held.ids.length })}
          </Text>
        </Box>
      )}
      {state.notice && (
        <Row
          justify="center"
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(0), right: px(0), top: px(HEADER + 12) },
              zIndex: 40,
            },
            pointerEvents: 'none',
          }}
        >
          <Box
            role="status"
            style={{
              layout: { padding: insets(6, 14) },
              corners: corners(99, 'round'),
              material: new SolidMaterial(colorToken('surfaceElevated')),
              border: { width: 1, style: 'solid', color: colorToken('separator') },
              shadows: [{ offsetX: 0, offsetY: 6, blurRadius: 18, color: rgba(0, 0, 0, 0.28) }],
            }}
          >
            <Text size={12} weight={600}>
              {phraseWords(state.notice, t)}
            </Text>
          </Box>
        </Row>
      )}
      {state.slideshow && <Slideshow session={session} ids={state.slideshow} />}
      {state.albumSheet && <AlbumSheet session={session} state={state} sheet={state.albumSheet} />}
      {state.erasing && <EraseSheet session={session} ids={state.erasing} />}
      {state.accountsOpen && (
        <PhotosAccountsDialog
          session={session}
          state={state}
          onClose={() => session.set({ accountsOpen: false })}
        />
      )}
    </Box>
  );
}
