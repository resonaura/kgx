/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

/**
 * A browser never makes a box in a row narrower than what is in it. The layout engine here has no
 * such rule: a box that may shrink goes on shrinking under a switch or a button that cannot. So
 * what keeps its width says so, and the box around it takes the sum as its smallest width.
 */
interface Room {
  report(key: object, width: number | undefined): void;
}

const RoomContext = createContext<Room | null>(null);

/** Reports the width of something that does not shrink. */
export function useKeepsWidth(width: number | undefined): void {
  const room = useContext(RoomContext);
  const key = useRef({}).current;
  useEffect(() => {
    if (!room || width === undefined) return;
    room.report(key, width);
    return () => room.report(key, undefined);
  }, [key, room, width]);
}

export interface RoomShape {
  /** This box may shrink, so it needs to know how far. */
  readonly shrinks: boolean;
  /** Its own width is fixed, or what is inside may be cut off: then the inside does not matter. */
  readonly closed: boolean;
  readonly row: boolean;
  readonly gap: number;
  /** Padding and border of both sides. */
  readonly around: number;
}

/** The smallest width of a box that shrinks, and the way for what is inside it to say so. */
export function useRoom({ shrinks, closed, row, gap, around }: RoomShape): {
  readonly minWidth: number | undefined;
  readonly room: Room | null;
} {
  const outer = useContext(RoomContext);
  const [minWidth, setMinWidth] = useState<number>();
  const key = useRef({}).current;
  const widths = useRef(new Map<object, number>()).current;
  const needed = !closed && (shrinks || outer !== null);
  const room = useMemo<Room | null>(() => {
    if (!needed) return null;
    return {
      report(child, width) {
        if (width === undefined) widths.delete(child);
        else widths.set(child, width);
        const all = [...widths.values()];
        const total =
          all.length === 0
            ? undefined
            : around +
              (row
                ? all.reduce((sum, each) => sum + each, 0) + gap * (all.length - 1)
                : Math.max(...all));
        if (shrinks) setMinWidth(total);
        outer?.report(key, total);
      },
    };
  }, [around, gap, key, needed, outer, row, shrinks, widths]);
  useEffect(() => () => outer?.report(key, undefined), [key, outer]);
  return { minWidth: needed && shrinks ? minWidth : undefined, room };
}

export function RoomScope({
  room,
  children,
}: {
  readonly room: Room | null;
  readonly children: ReactNode;
}): ReactNode {
  return <RoomContext.Provider value={room}>{children}</RoomContext.Provider>;
}
