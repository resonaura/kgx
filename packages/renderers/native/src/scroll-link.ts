/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StyleDesc } from '@kgx/react';
import type { HostBoxProps } from '@kgx/host';

/** Names a scroller for the engine, and ties a box to one: it moves in the frame that scrolls. */
export function linkScroll(style: StyleDesc, { scrollId, follows }: HostBoxProps): StyleDesc {
  if (!scrollId && !follows) return style;
  return {
    ...style,
    ...(scrollId ? { scrollId } : {}),
    ...(follows
      ? {
          scrollBind: {
            sourceId: follows.scrollId,
            metric: follows.axis === 'vertical' ? 'progressY' : 'progressX',
            property: follows.axis === 'vertical' ? 'translateY' : 'translateX',
            inputRange: [0, 1],
            outputRange: [0, follows.travelPx],
          },
        }
      : {}),
  };
}
