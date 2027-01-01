/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import { beside, type GridRow } from './library/rows.js';
import { printPhotos, rotate } from './view/actions.js';
import type { PhotosSession } from './session.js';

/** The keys of Photos. Tells whether one meant something. */
export function handlePhotosKeys(
  session: PhotosSession,
  rows: readonly GridRow[],
  event: HostKeyEvent,
): boolean {
  const state = session.state.state();
  const { openId, chosen, editing, slideshow, collection } = state;
  const mod = event.metaKey === true || event.ctrlKey === true;
  const key = event.key.toLowerCase();
  const { desk } = session;
  if (slideshow) {
    if (event.key !== 'Escape') return false;
    session.set({ slideshow: null });
    return true;
  }
  if (editing) {
    if (mod && key === 'z') {
      if (event.shiftKey === true) desk.redo();
      else desk.undo();
      return true;
    }
    if (event.key === 'Escape' || event.key === 'Enter') {
      session.finish(event.key === 'Enter');
      return true;
    }
    if ((event.key === 'Backspace' || event.key === 'Delete') && desk.state().selectedMarkupId) {
      desk.deleteMarkup(desk.state().selectedMarkupId ?? '');
      return true;
    }
    if (key === 'm' && !mod) {
      if (event.repeat !== true) desk.set({ original: !desk.state().original });
      return true;
    }
    return false;
  }
  const ids = openId === null ? [...chosen] : [openId];
  if (mod && key === 'i') {
    session.set({ info: !state.info });
    return true;
  }
  if (mod && key === 'a' && openId === null) {
    session.set({ chosen: new Set(session.shown().map(({ id }) => id)) });
    return true;
  }
  if (mod && key === 'p' && ids.length > 0 && collection !== 'hidden' && session.media?.print) {
    printPhotos(
      session,
      state.photos.filter(({ id, hidden }) => ids.includes(id) && !hidden),
    );
    return true;
  }
  if (mod && key === 'r' && ids.length > 0) {
    rotate(session, ids);
    return true;
  }
  if (mod && (key === '=' || key === '+' || key === '-')) {
    const by = key === '-' ? -1 : 1;
    if (openId === null) session.zoomTiles(by);
    else desk.stepZoom(by);
    return true;
  }
  if (key === '.' && ids.length > 0) {
    session.toggleFavorite(...ids);
    return true;
  }
  if ((event.key === 'Backspace' || event.key === 'Delete') && ids.length > 0) {
    if (collection === 'deleted') session.set({ erasing: ids });
    else session.remove(ids);
    return true;
  }
  if (openId !== null) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      session.step(event.key === 'ArrowLeft' ? -1 : 1);
      return true;
    }
    if (event.key === ' ' && desk.state().kind === 'video') {
      desk.set({ playing: !desk.state().playing });
      return true;
    }
    if (event.key === 'Escape' || event.key === ' ') {
      session.open(null);
      return true;
    }
    if (event.key === 'Enter') return session.startEditing();
    return false;
  }
  const last = [...chosen].at(-1);
  if (
    (event.key === ' ' || event.key === 'Enter') &&
    last !== undefined &&
    collection !== 'deleted'
  ) {
    session.open(last);
    return true;
  }
  if (event.key === 'Escape' && chosen.size > 0) {
    session.set({ chosen: new Set() });
    return true;
  }
  const flat = rows.flatMap((row) =>
    row.kind === 'photos' ? row.of.map(({ photo }) => photo.id) : [],
  );
  const at = last === undefined ? -1 : flat.indexOf(last);
  const next =
    event.key === 'ArrowRight'
      ? flat[at + 1]
      : event.key === 'ArrowLeft'
        ? flat[at < 0 ? flat.length - 1 : at - 1]
        : event.key === 'ArrowUp' || event.key === 'ArrowDown'
          ? last === undefined
            ? flat[0]
            : (beside(rows, last, event.key === 'ArrowUp' ? 'up' : 'down') ?? undefined)
          : undefined;
  if (next === undefined) return false;
  session.set({ chosen: event.shiftKey === true ? new Set([...chosen, next]) : new Set([next]) });
  return true;
}
