/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { HostBounds, HostSurfacePointerEvent } from '@kgx/host';
import { Box, KgxIcon, Text } from '@kgx/ui';
import type { useTranslation } from '../../../locale/i18n.js';
import type { TimeLocale } from '../../../locale/state.js';
import { say } from '../../calendar/library/words.js';
import { DAY, dayOf, readWall } from '../../calendar/time/zone.js';
import { LIST_SIGNS, SIGNS } from '../icons.js';
import { isDay } from '../library/due.js';
import { shelfName } from '../library/groceries.js';
import type { ReminderList, RemindersLibrary, Section } from '../library/types.js';
import type { RemindersLook, RemindersSession } from '../session.js';

export type Translate = ReturnType<typeof useTranslation>;

export const useLook = ({ view }: RemindersSession): RemindersLook =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);
export const useReminders = ({ store }: RemindersSession): RemindersLibrary =>
  React.useSyncExternalStore(store.subscribe, store.state, store.state);

/** The time on the wall, which goes on while the window is looked at. */
export function useWall(session: RemindersSession): number {
  const [wall, setWall] = React.useState(() => session.wall());
  React.useEffect(() => {
    const timer = setInterval(() => setWall(session.wall()), 20_000);
    return () => clearInterval(timer);
  }, [session]);
  return wall;
}

/** The name of a day as one says it. */
export function dayWords(wall: number, now: number, t: Translate, system: TimeLocale): string {
  const days = Math.round((dayOf(wall) - dayOf(now)) / DAY);
  if (days === 0) return t('Today');
  if (days === 1) return t('Tomorrow');
  if (days === -1) return t('Yesterday');
  const near = days > 1 && days < 7;
  return say(
    wall,
    near ? { weekday: 'long' } : { day: 'numeric', month: 'long', ...yearOf(wall, now) },
    system,
  );
}
const yearOf = (wall: number, now: number): Intl.DateTimeFormatOptions =>
  new Date(wall).getUTCFullYear() === new Date(now).getUTCFullYear() ? {} : { year: 'numeric' };

export function dueWords(due: string, now: number, t: Translate, system: TimeLocale): string {
  const wall = readWall(due) ?? 0;
  const day = dayWords(wall, now, t, system);
  return isDay(due) ? day : `${day}, ${say(wall, { timeStyle: 'short' }, system)}`;
}

export const sectionName = ({ id, name }: Section, t: Translate): string => {
  const shelf = shelfName(id);
  return name !== '' || shelf === null ? name : t(shelf);
};

/** The sign of a list on its colour. */
export function ListSign({
  list,
  size = 24,
}: {
  readonly list: Pick<ReminderList, 'color' | 'icon' | 'rules'>;
  readonly size?: number;
}): React.ReactElement {
  const sign = LIST_SIGNS[list.icon] ?? (list.rules && list.icon === 'smart' ? SIGNS.smart : null);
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
        corners: corners(99, 'round'),
        material: new SolidMaterial(colorToken(list.color)),
      }}
    >
      {sign ? (
        <KgxIcon icon={sign} size={size * 0.62} color={colorToken('accentForeground')} />
      ) : (
        <Text size={size * 0.54}>{list.icon}</Text>
      )}
    </Box>
  );
}

/** What is pulled, and what it is held over. */
export interface Pull {
  readonly ids: readonly string[];
  readonly over: string | null;
  readonly take: (ids: readonly string[], event: HostSurfacePointerEvent) => void;
  /** The places on the screen, told while something is pulled. */
  readonly places: Map<string, DropPlace>;
}
export interface DropPlace {
  readonly bounds: HostBounds;
  readonly drop: (ids: readonly string[]) => void;
}
/** The innermost place under the pointer. */
export function placeAt(
  places: ReadonlyMap<string, DropPlace>,
  x: number,
  y: number,
): string | null {
  let found: string | null = null;
  let least = Infinity;
  for (const [id, { bounds }] of places) {
    const inside =
      x >= bounds.x && x < bounds.x + bounds.width && y >= bounds.y && y < bounds.y + bounds.height;
    const area = bounds.width * bounds.height;
    if (inside && area < least) [found, least] = [id, area];
  }
  return found;
}
export const PullContext = React.createContext<Pull>({
  ids: [],
  over: null,
  take: () => undefined,
  places: new Map(),
});

/** A place that takes what is pulled over it. */
export function Drop({
  id,
  onDrop,
  children,
  mark = 'whole',
}: {
  readonly id: string;
  readonly onDrop: (ids: readonly string[]) => void;
  readonly children: React.ReactNode;
  /** A line above it, or all of it. */
  readonly mark?: 'above' | 'whole';
}): React.ReactElement {
  const { ids, over, places } = React.useContext(PullContext);
  const pulled = ids.length > 0;
  const on = pulled && over === id;
  const drop = React.useRef(onDrop);
  drop.current = onDrop;
  React.useEffect(() => {
    if (!pulled) return;
    return () => void places.delete(id);
  }, [places, id, pulled]);
  return (
    <Box
      {...(pulled
        ? {
            onBoundsChange: (bounds) =>
              places.set(id, { bounds, drop: (some) => drop.current(some) }),
          }
        : {})}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          alignItems: 'stretch',
          alignSelf: 'stretch',
        },
        corners: corners(mark === 'whole' ? 10 : 0, 'round'),
        material: new SolidMaterial(
          on && mark === 'whole' ? colorToken('accent', 0.16) : transparentColor,
        ),
      }}
    >
      {on && mark === 'above' && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(8), right: px(8), top: px(-1) },
              height: px(2),
              zIndex: 2,
            },
            corners: corners(1),
            material: new SolidMaterial(colorToken('accent')),
            pointerEvents: 'none',
          }}
        />
      )}
      {children}
    </Box>
  );
}

export function Heading({
  children,
  color,
  trailing,
}: {
  readonly children: string;
  readonly color?: ReminderList['color'];
  readonly trailing?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(8),
          padding: insets(14, 12, 5, 12),
        },
      }}
    >
      <Text
        size={14}
        weight={700}
        role="heading"
        style={{
          layout: { flexGrow: 1, minWidth: px(0) },
          typography: { truncate: true, color: colorToken(color ?? 'textPrimary') },
        }}
      >
        {children}
      </Text>
      {trailing}
    </Box>
  );
}
