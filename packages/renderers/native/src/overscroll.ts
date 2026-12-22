/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StyleDesc } from '@kgx/react';
import { resolveOverscroll, type OverscrollSpec, type RenderContext } from '@kgx/host';

/** The engine's overscroll for a surface; no travel is how a style says it stops at the edge. */
export function overscrollStyle(
  own: OverscrollSpec | false | undefined,
  context: RenderContext,
  behavior?: 'auto' | 'contain' | 'none',
): NonNullable<StyleDesc['overscroll']> {
  const spec = resolveOverscroll(own, context.overscroll, {
    reducedMotion: context.viewport.reducedMotion,
    behavior,
  });
  return spec === false ? { maxTravel: 0 } : { ...spec };
}

/** The inherited overscroll of a plain box that scrolls, when it differs from the engine's own. */
export function boxOverscroll(style: StyleDesc, context: RenderContext): StyleDesc {
  const scrolls = style.overflowX === 'scroll' || style.overflowY === 'scroll';
  if (!scrolls || (context.overscroll === undefined && !context.viewport.reducedMotion)) return {};
  return { overscroll: overscrollStyle(undefined, context) };
}
