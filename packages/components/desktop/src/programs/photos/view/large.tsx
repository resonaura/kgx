/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Progressive } from './progressive.js';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Row } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { StageBrush } from '../../viewer/stage/brush.js';
import { ViewerStage } from '../../viewer/stage/stage.js';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession } from '../session.js';
import { photoName } from './names.js';
import { PhotoPicture } from './picture.js';

const FILM = 46;
const CELL = 36;

/** All the photos of the place in a line. The open one is in the middle, and a pull goes through them. */
const Filmstrip = React.memo(function Filmstrip({
  session,
  photos,
  openId,
}: {
  readonly session: PhotosSession;
  readonly photos: readonly LibraryPhoto[];
  readonly openId: string;
}): React.ReactElement {
  const t = useTranslation();
  const [room, setRoom] = React.useState(0);
  const at = Math.max(
    0,
    photos.findIndex(({ id }) => id === openId),
  );
  const held = React.useRef<{ x: number; at: number; moved: boolean } | null>(null);
  const reach = Math.ceil(room / CELL / 2) + 2;
  const from = Math.max(0, at - reach);
  const to = (place: number): void => {
    const photo = photos[Math.max(0, Math.min(photos.length - 1, place))];
    if (photo && photo.id !== openId) session.open(photo.id);
  };
  return (
    <Box
      role="listbox"
      ariaLabel={t('Filmstrip')}
      onLayout={({ width }) => setRoom(width)}
      onPointerDownEvent={(event: HostSurfacePointerEvent) => {
        event.setPointerCapture();
        held.current = { x: event.clientX, at, moved: false };
      }}
      onPointerMoveEvent={(event: HostSurfacePointerEvent) => {
        const { current } = held;
        if (!current) return;
        const by = Math.round((current.x - event.clientX) / CELL);
        if (by !== 0) current.moved = true;
        if (current.moved) to(current.at + by);
      }}
      onPointerUpEvent={(event: HostSurfacePointerEvent) => {
        const { current } = held;
        held.current = null;
        if (current && !current.moved)
          to(at + Math.round((event.clientX - event.rect.left - room / 2) / CELL));
      }}
      style={{
        layout: {
          position: 'relative',
          width: pct(100),
          height: px(FILM + 12),
          flexShrink: 0,
          overflow: 'hidden',
        },
        border: {
          width: 0,
          style: 'solid',
          color: colorToken('separator'),
          sides: { top: { width: 0.5, color: colorToken('separator') } },
        },
      }}
    >
      {room > 0 &&
        photos.slice(from, at + reach + 1).map((photo, index) => {
          const place = from + index;
          const open = place === at;
          const width = open ? CELL + 10 : CELL - 2;
          const x = room / 2 + (place - at) * CELL + Math.sign(place - at) * 7 - width / 2;
          return (
            <Box
              key={photo.id}
              role="option"
              ariaLabel={photoName(photo)}
              ariaSelected={open}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: px(x), top: px(open ? 5 : 9) },
                  width: px(width),
                  height: px(open ? FILM + 2 : FILM - 6),
                  overflow: 'hidden',
                },
                corners: corners(open ? 6 : 3, 'round'),
              }}
            >
              <PhotoPicture session={session} photo={photo} />
            </Box>
          );
        })}
    </Box>
  );
});

/** One photo over all of the window, with the others in a line under it. */
export function LargePhoto({
  session,
  photos,
  photo,
  film,
  brush,
}: {
  readonly session: PhotosSession;
  readonly photos: readonly LibraryPhoto[];
  readonly photo: LibraryPhoto;
  readonly film: boolean;
  readonly brush?: StageBrush;
}): React.ReactElement {
  const { desk } = session;
  const desked = React.useSyncExternalStore(desk.view.subscribe, desk.view.state, desk.view.state);
  const last = React.useRef({ at: 0, x: 0, y: 0 });
  const swipeRef = React.useRef({ sum: 0, at: 0 });
  /** Two presses zoom to 2x (or actual pixels if larger), and two more return to fit. */
  const press = (event: HostSurfacePointerEvent): void => {
    if (brush || event.button !== 0 || desked.cropping || desked.markupOpen) return;
    const now = performance.now();
    const { at, x, y } = last.current;
    const twice = now - at < 420 && Math.hypot(event.clientX - x, event.clientY - y) < 6;
    last.current = { at: twice ? 0 : now, x: event.clientX, y: event.clientY };
    if (twice && photo.mediaType === 'image') {
      if (desked.zoom === 0) desk.set({ zoom: 1.5 });
      else desk.stepZoom('fit');
    }
  };
  /** Horizontal two-finger trackpad swipe navigates photos when not zoomed in. */
  const onSwipeWheel = (event: import('@kgx/host').HostSurfaceWheelEvent): void => {
    if (event.zooms || desked.zoom !== 0 || photos.length <= 1) return;
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) * 1.4) return;
    const now = performance.now();
    if (now - swipeRef.current.at < 360) return;
    const dx = event.deltaMode === 0 ? event.deltaX : event.deltaX * 16;
    swipeRef.current.sum =
      Math.sign(dx) === Math.sign(swipeRef.current.sum) ? swipeRef.current.sum + dx : dx;
    if (Math.abs(swipeRef.current.sum) < 75) return;
    const step = Math.sign(swipeRef.current.sum);
    swipeRef.current = { sum: 0, at: now };
    const idx = photos.findIndex((p) => p.id === photo.id);
    const next = photos[idx + step];
    if (next) {
      event.preventDefault();
      session.open(next.id);
    }
  };
  return (
    <Box
      dataKind="photos-large"
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          flexGrow: 1,
          minWidth: px(0),
          minHeight: px(0),
          height: pct(100),
        },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Row
        align="stretch"
        gapPx={0}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100), padding: insets(0) } }}
      >
        <Box
          onPointerDownEvent={press}
          onWheelEvent={onSwipeWheel}
          style={{
            layout: { display: 'flex', flexGrow: 1, minWidth: px(0), minHeight: px(0) },
          }}
        >
          <ViewerStage
            session={desk}
            state={desked}
            {...(brush ? { brush } : {})}
            preview={{
              content: <Progressive key={photo.id} session={session} photo={photo} />,
              ...(photo.width && photo.height ? { width: photo.width, height: photo.height } : {}),
            }}
          />
        </Box>
      </Row>
      {film && photos.length > 1 && (
        <Filmstrip session={session} photos={photos} openId={photo.id} />
      )}
    </Box>
  );
}
