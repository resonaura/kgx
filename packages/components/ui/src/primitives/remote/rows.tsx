/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { Box } from '../elements.js';
import { useViewingUnit } from './item.js';
import { RemoteText } from './text.js';

/** Room around cards for the outline and the shadow of the one with the focus. */
const LIFT = 10;

export interface RemoteSectionProps {
  readonly title?: string;
  /** Cards beside one another in a row that moves, or in as many rows as they need. */
  readonly layout?: 'row' | 'grid';
  readonly children: React.ReactNode;
}

/** Cards under a title. A row follows the focus sideways, and a grid goes on downwards. */
export function RemoteSection({
  title,
  layout = 'grid',
  children,
}: RemoteSectionProps): React.ReactElement {
  const unit = useViewingUnit();
  const row = layout === 'row';
  return (
    <Box
      role="group"
      ariaLabel={title}
      style={{ layout: { display: 'flex', direction: 'column', flexShrink: 0, minWidth: px(0) } }}
    >
      {title && (
        <RemoteText size={16} weight={600} heading>
          {title}
        </RemoteText>
      )}
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            wrap: row ? 'nowrap' : 'wrap',
            gap: px(13 * unit),
            // Out by as much as it goes in: cards line up with the title, and nothing is cut off.
            margin: insets(0, -LIFT * unit),
            padding: insets(LIFT * unit),
            ...(row
              ? { overflowX: 'auto', overflowY: 'hidden', scrollbarVisibility: 'hidden' }
              : {}),
          },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
