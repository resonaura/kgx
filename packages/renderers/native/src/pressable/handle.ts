/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PublicInstance, useKazumiGX } from '@kgx/react';

type Renderer = ReturnType<typeof useKazumiGX>['renderer'];

/**
 * What others get to hold of a button: the engine's own handle, which can also be measured and
 * given the focus the way an element of a page can.
 */
export function pressableHandle(node: PublicInstance | null, renderer: Renderer): unknown {
  if (!node) return null;
  const more = {
    focus: () => renderer?.focusElement?.(node.id),
    getBoundingClientRect: () => {
      const box = renderer?.getElementBounds?.(node.id);
      return { x: 0, y: 0, width: 0, height: 0, ...box };
    },
  };
  return Object.assign(Object.create(node) as PublicInstance, more);
}
