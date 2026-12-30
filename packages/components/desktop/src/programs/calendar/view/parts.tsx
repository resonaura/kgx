/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon } from '@kgx/ui';
import type { CalendarLibrary, Color } from '../library/types.js';
import type { CalendarLook, CalendarSession } from '../session.js';

/** How the grid calls the first day of a week. */
export const WEEK_STARTS = { 1: 'mon', 6: 'sat', 7: 'sun' } as const;

export const useLook = ({ view }: CalendarSession): CalendarLook =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);
export const useCalendar = ({ store }: CalendarSession): CalendarLibrary =>
  React.useSyncExternalStore(store.subscribe, store.state, store.state);

/** The colour of a calendar, with a tick where its events are shown. */
export function Swatch({
  color,
  on = true,
  size = 16,
}: {
  readonly color: Color;
  readonly on?: boolean;
  readonly size?: number;
}) {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(size),
          height: px(size),
          flexShrink: 0,
        },
        corners: corners(size * 0.3, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken(color, on ? 1 : 0.2)),
      }}
    >
      {on && size > 12 && (
        <KgxIcon
          name="check"
          size={size - 5}
          strokeWidth={3}
          color={colorToken('accentForeground')}
        />
      )}
    </Box>
  );
}
