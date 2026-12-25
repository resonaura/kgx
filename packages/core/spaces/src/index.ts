/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export * from './types.js';
export type * from './port.js';
export {
  areaOf,
  carryRect,
  contains,
  detach,
  fitSlot,
  moveRect,
  overlap,
  resizeRect,
  stick,
  zoneAt,
  zoneRect,
} from './geometry.js';
export {
  besideOf,
  insertBeside,
  isSplit,
  removeTile,
  resizeTile,
  splitTile,
  swapTiles,
  tileRects,
  tileTarget,
  tileWindows,
} from './tiles.js';
export {
  createDesktop,
  inView,
  isShown,
  LIMITS,
  mainScreen,
  rowOf,
  screenById,
  screenOf,
  SETTINGS,
  spaceById,
  spaceOn,
  spacesOf,
  updateSpace,
  windowsOf,
  windowsOn,
} from './state.js';
export * from './windows.js';
export * from './snap.js';
export * from './spaces.js';
export * from './full.js';
export * from './screens.js';
export { loadDesktop, saveDesktop, savedApps } from './save.js';
export { spreadWindows, type Spread } from './overview.js';
export { runCommand } from './commands.js';
