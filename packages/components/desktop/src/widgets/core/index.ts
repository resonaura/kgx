/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export {
  WIDGET_CELL_SIZE,
  WIDGET_GRID_STEP,
  WIDGET_OUTER_MARGIN,
  clampGridSlot,
  findNearestFreeSlot,
  fitsInGrid,
  gridSpecForScreen,
  packNotificationCenterRows,
  placementsOverlap,
  resolveMagneticDrop,
  spanOfFamily,
  widgetRectOnGrid,
} from './grid.js';
export type {
  DesktopGridSpec,
  GridPlacement,
  NotificationCenterRow,
  SnapDropResult,
} from './grid.js';
export { WidgetManager } from './store.js';
export type {
  DesktopWidgetInstance,
  NotificationWidgetInstance,
  WidgetInstance,
  WidgetManagerOptions,
  WidgetRuntimeEntry,
  WidgetsPort,
  WidgetsState,
} from './store.js';
export { WIDGET_WISHES, readWidgetWishes } from './wishes.js';
export type { WidgetWishes } from './wishes.js';
