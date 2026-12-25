/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export type { ScrollbarStyleSpec, ScrollbarVisibility } from '@kgx/ir';
export { KgxScrollbar, Scrollbar, type ScrollbarProps } from './scrollbar.js';
export { computeThumbGeometry } from './thumb.js';
export {
  CustomScrollFrame,
  renderScrollableBox,
  type CustomScrollFrameProps,
} from './scroll-container.js';
export {
  resolveScrollbarConfig,
  resolveScrollableAxes,
  splitScrollContainerStyles,
  type ScrollAxisMetrics,
  type ScrollMetrics,
} from './style-split.js';
