/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupItem, MarkupStyle } from '../types.js';

/** A mark in another style. The same one comes back where nothing of it changes. */
export function restyled(item: MarkupItem, patch: Partial<MarkupStyle>): MarkupItem {
  const { color, strokeWidth, opacity, fill, fontSize, font, bold, italic, align } = patch;
  let next = item;
  if (color !== undefined && item.kind !== 'redact' && item.kind !== 'note')
    next = { ...next, color };
  if (strokeWidth !== undefined) next = { ...next, strokeWidth };
  if (opacity !== undefined && item.kind !== 'redact') next = { ...next, opacity };
  if (
    fill !== undefined &&
    (next.kind === 'rect' || next.kind === 'ellipse' || next.kind === 'callout')
  )
    next = { ...next, fill: fill ?? undefined };
  if (next.kind !== 'text') return next;
  if (fill !== undefined) next = { ...next, background: fill ?? undefined };
  if (fontSize !== undefined) next = { ...next, fontSize };
  if (font !== undefined) next = { ...next, font };
  if (bold !== undefined) next = { ...next, bold };
  if (italic !== undefined) next = { ...next, italic };
  if (align !== undefined) next = { ...next, align };
  return next;
}
