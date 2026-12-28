/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { px } from '@kgx/ir';
import type { DockBox } from './geometry.js';

/** The layout of something that has its place in the dock. */
export const layoutOf = ({ left, top, width, height }: DockBox) => ({
  position: 'absolute' as const,
  inset: { left: px(left), top: px(top) },
  width: px(width),
  height: px(height),
});
