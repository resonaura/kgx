/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { PhoneMirrorApp } from './app.js';
export { PHONE_MIRROR } from './entry.js';
export { phoneMirrorIcon } from './icon.js';
export { phoneMirrorMenus } from './menus.js';
export { createMockMirrorProvider, createWebMirrorProvider } from './mock.js';
export {
  LANDSCAPE_WINDOW,
  mapViewportToDevice,
  PhoneMirrorSession,
  PORTRAIT_WINDOW,
  type MirrorUiState,
} from './session.js';
export {
  INITIAL_MIRROR_STATE,
  MIRROR_TRANSPORTS,
  TRANSPORT_LABELS,
  type MirrorDevice,
  type MirrorFrame,
  type MirrorHardwareButton,
  type MirrorHost,
  type MirrorInputEvent,
  type MirrorOrientation,
  type MirrorPhase,
  type MirrorProvider,
  type MirrorState,
  type MirrorTransportMode,
} from './types.js';
