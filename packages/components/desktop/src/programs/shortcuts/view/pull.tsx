/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { pct, px } from '@kgx/ir';
import { Box } from '@kgx/ui';
import { placeAt, PullContext, type DropPlace, type Pull } from '../../reminders/view/parts.js';

export { Drop } from '../../reminders/view/parts.js';

/** So far a hand may tremble before it pulls. */
const PULLED = 5;
interface Held {
  readonly ids: readonly string[];
  readonly x: number;
  readonly y: number;
}

/** A ground on which things are pulled from one place to another. */
export function PullGround({
  ghost,
  children,
}: {
  /** What hangs at the pointer. */
  readonly ghost: (id: string) => React.ReactNode;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const taken = React.useRef<Held | null>(null);
  const [held, setHeld] = React.useState<Held | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const [places] = React.useState(() => new Map<string, DropPlace>());
  const letGo = (): void => {
    taken.current = null;
    setHeld(null);
    setOver(null);
  };
  const move = (event: HostSurfacePointerEvent): void => {
    const { current } = taken;
    if (!current) return;
    // The button was let go somewhere else.
    if (event.buttons === 0) return letGo();
    const { clientX, clientY, rect } = event;
    if (!held && Math.hypot(clientX - current.x, clientY - current.y) < PULLED) return;
    setHeld({ ids: current.ids, x: clientX - rect.left, y: clientY - rect.top });
    setOver(placeAt(places, clientX, clientY));
  };
  const drop = ({ clientX, clientY }: HostSurfacePointerEvent): void => {
    const id = held && placeAt(places, clientX, clientY);
    if (held && id) places.get(id)?.drop(held.ids);
    letGo();
  };
  // A press keeps the handlers it began with, and they have to see what is held now.
  const hand = React.useRef({ move, drop, letGo });
  hand.current = { move, drop, letGo };
  const ids = held?.ids;
  const pull = React.useMemo<Pull>(
    () => ({
      ids: ids ?? [],
      over,
      take: (some, { clientX: x, clientY: y }) => {
        taken.current = { ids: some, x, y };
      },
      places,
    }),
    [ids, over, places],
  );
  return (
    <PullContext.Provider value={pull}>
      <Box
        // Only what has heard the press is told of the moves that follow.
        onPointerDownEvent={() => undefined}
        onPointerMoveEvent={(event) => hand.current.move(event)}
        onPointerUpEvent={(event) => hand.current.drop(event)}
        onPointerCancel={() => hand.current.letGo()}
        style={{
          layout: {
            position: 'relative',
            display: 'flex',
            direction: 'row',
            width: pct(100),
            flexGrow: 1,
            minHeight: px(0),
          },
        }}
      >
        {children}
        {held && (
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(held.x + 12), top: px(held.y + 8) },
                zIndex: 50,
              },
              pointerEvents: 'none',
              opacity: 0.9,
            }}
          >
            {held.ids.map((id) => (
              <React.Fragment key={id}>{ghost(id)}</React.Fragment>
            ))}
          </Box>
        )}
      </Box>
    </PullContext.Provider>
  );
}

/** Makes what is in it something to pull. */
export function Pulled({
  id,
  whole,
  children,
}: {
  readonly id: string;
  /** Also by the buttons in it. */
  readonly whole?: boolean;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const { take, ids } = React.useContext(PullContext);
  return (
    <Box
      onPointerDownEvent={(event) => {
        if (event.button === 0 && (whole || !event.fromControl)) take([id], event);
      }}
      style={{ layout: { width: pct(100) }, cursor: 'grab', opacity: ids.includes(id) ? 0.4 : 1 }}
    >
      {children}
    </Box>
  );
}
