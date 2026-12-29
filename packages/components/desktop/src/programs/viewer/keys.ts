/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import type { ViewerSession, ViewerState } from './session.js';

export function handleViewerKeys(
  session: ViewerSession,
  state: ViewerState,
  event: HostKeyEvent,
): boolean {
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  if (mod && key === 'z') {
    if (event.shiftKey) session.redo();
    else session.undo();
    return true;
  }
  if (mod && key === 's') {
    void session.save();
    return true;
  }
  if (mod && key === 'o') {
    void session.importLocalFiles();
    return true;
  }
  if (mod && key === 'f' && state.kind === 'pdf') {
    session.set({ pdfSearchOpen: !state.pdfSearchOpen });
    return true;
  }
  if (mod && key === 'i') {
    session.set({ inspector: !state.inspector, inspectorTab: 'info' });
    return true;
  }
  if (mod && (key === '=' || key === '+')) {
    session.stepZoom(1);
    return true;
  }
  if (mod && key === '-') {
    session.stepZoom(-1);
    return true;
  }
  if (mod && key === '0') {
    session.stepZoom(0);
    return true;
  }
  if (mod && key === '9') {
    session.stepZoom('fit');
    return true;
  }
  if (mod && key === 'l') {
    session.rotate(-90);
    return true;
  }
  if (mod && key === 'r') {
    session.rotate(90);
    return true;
  }
  // A Mac writes another letter while Option is held.
  if (mod && event.altKey && (key === 'c' || key === 'ç') && state.kind === 'image') {
    session.set({ colorHud: !state.colorHud });
    return true;
  }
  const picked = state.pick !== null && !state.pick.loose;
  if (mod && key === 'a' && state.markupOpen && state.kind === 'image') {
    session.pickAll();
    return true;
  }
  if (mod && key === 'c' && picked) {
    void session.copyPick();
    return true;
  }
  if (mod && key === 'k' && state.kind === 'image') {
    if (picked) session.cropToPick();
    else if (state.cropping) session.applyCrop();
    else session.crop(true);
    return true;
  }
  if ((event.key === 'Backspace' || event.key === 'Delete') && picked) {
    session.erasePick();
    return true;
  }
  if ((event.key === 'Backspace' || event.key === 'Delete') && state.selectedMarkupId) {
    session.deleteMarkup(state.selectedMarkupId);
    return true;
  }
  if (event.key === ' ' && state.kind === 'video') {
    session.set({ playing: !state.playing });
    return true;
  }
  if (event.key === 'ArrowLeft' && !mod) {
    if (state.kind === 'pdf') session.goPage(state.pageIndex - 1);
    else session.stepSibling(-1);
    return true;
  }
  if (event.key === 'ArrowRight' && !mod) {
    if (state.kind === 'pdf') session.goPage(state.pageIndex + 1);
    else session.stepSibling(1);
    return true;
  }
  if (event.key === 'Escape') {
    if (state.pdfSearchOpen)
      session.set({ pdfSearchOpen: false, pdfSearchQuery: '', pdfMatches: [] });
    else if (state.cropping) session.set({ cropping: false });
    else if (state.pick) session.setPick(null);
    else if (state.selectedMarkupId) session.set({ selectedMarkupId: null });
    else return false;
    return true;
  }
  return false;
}
