/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FRAME } from '@kgx/shell';
import {
  closeWindow,
  describeWindow,
  enterFull,
  focusWindow,
  keepAbove,
  layInRow,
  LIMITS,
  minimizeWindow,
  openWindow,
  reportRect,
  type ClientWindowState,
  type DesktopState,
  type Limits,
  type Rect,
} from '@kgx/spaces';
import type { AppsPort, WindowsPort } from './ports.js';

/** After this time a size that a program has is its own wish, not an answer still on its way. */
const ANSWER_MS = 700;

interface Known {
  readonly client: ClientWindowState;
  /** What the shell has last asked for. */
  readonly asked: Rect | null;
  readonly at: number;
}

const titleOf = ({ wantsFrame }: ClientWindowState): number => (wantsFrame ? FRAME.title : 0);

/** The window with its title bar, around what the program draws. */
const framed = (client: ClientWindowState): Rect => ({
  x: client.x,
  y: client.y - titleOf(client),
  width: client.width,
  height: client.height + titleOf(client),
});

function limitsOf(client: ClientWindowState): Limits | undefined {
  const { minWidth, minHeight, maxWidth, maxHeight } = client;
  if (minWidth === undefined && minHeight === undefined && maxWidth === undefined) return undefined;
  const title = titleOf(client);
  return {
    minWidth: minWidth ?? LIMITS.minWidth,
    minHeight: (minHeight ?? LIMITS.minHeight) + title,
    ...(maxWidth === undefined ? {} : { maxWidth }),
    ...(maxHeight === undefined ? {} : { maxHeight: maxHeight + title }),
  };
}

/** Keeps the windows of the compositor and those of the model the same. */
export class WindowBridge {
  private readonly known = new Map<number, Known>();
  /** The last turn in which windows were laid in a row: how many had asked, and where all lay. */
  private laid: {
    readonly turn: number;
    readonly count: number;
    readonly before: DesktopState['windows'];
  } = { turn: 0, count: 0, before: {} };

  constructor(
    private readonly windows: WindowsPort,
    private readonly apps: AppsPort,
    private readonly now: () => number = Date.now,
  ) {}

  client(id: number): ClientWindowState | undefined {
    return this.known.get(id)?.client;
  }

  /** Takes in what programs have done with their windows. */
  pull(state: DesktopState): DesktopState {
    let next = state;
    const there = new Set<number>();
    for (const client of this.windows.state().windows) {
      there.add(client.id);
      const known = this.known.get(client.id);
      if (known?.client === client) continue;
      if (!known) {
        // A window counts from its first picture on: before it there is no size.
        if (client.width <= 0 || client.height <= 0) continue;
        const at = framed(client);
        this.known.set(client.id, { client, asked: null, at: 0 });
        next = openWindow(next, {
          id: client.id,
          app: this.apps.ownerOf(client),
          title: client.title,
          width: at.width,
          height: at.height,
          limits: limitsOf(client),
          ...(client.note ? { dialog: true } : {}),
          ...(client.above ? { above: true } : {}),
          ...(client.parent === undefined ? {} : { parent: client.parent, dialog: true }),
        });
        if (client.fullscreen) next = enterFull(next, client.id);
        continue;
      }
      const was = known.client;
      let nextKnown: Known = { ...known, client };
      next = describeWindow(next, client.id, {
        title: client.title ?? '',
        limits: limitsOf(client),
      });
      if (client.minimized && !was.minimized) next = minimizeWindow(next, client.id);
      if (client.fullscreen && !was.fullscreen) next = enterFull(next, client.id);
      if (client.above !== was.above) next = keepAbove(next, client.id, client.above === true);
      // The program asks to be in front, such as after a press on a notification of its own.
      if (client.focused && !was.focused && next.focused !== client.id) {
        next = focusWindow(next, client.id);
      }
      // A dialog is as large as what is in it, and nobody else gives it a size.
      const late = client.parent !== undefined || this.now() - known.at > ANSWER_MS;
      const posMoved = client.x !== was.x || client.y !== was.y;
      const sizeMoved = client.width !== was.width || client.height !== was.height;
      // Window position is compositor-owned (no async client configure round-trip), so a
      // position change to coordinates other than `asked` is a live compositor drag
      // (`xdg_toplevel::move`) and must be accepted immediately without a 700ms stall.
      // A compositor that leaves holds to the shell never moves a window of Wayland by itself:
      // what it tells then is an echo, and to take an old one would throw the window back.
      const own = this.windows.wishes !== undefined && client.kind === 'wayland';
      const compositorDrag =
        this.windows.wishes === undefined &&
        posMoved &&
        !sizeMoved &&
        (known.asked === null || client.x !== known.asked.x || client.y !== known.asked.y);
      if ((sizeMoved && late) || (posMoved && !own && (late || compositorDrag))) {
        // Clear any stale `asked` rect so `push()` does not echo `place()` back and re-arm
        // `ANSWER_MS` during a continuous compositor drag.
        nextKnown = { client, asked: null, at: 0 };
        next = reportRect(next, client.id, framed(client));
      }
      this.known.set(client.id, nextKnown);
    }
    next = this.lay(next);
    for (const id of this.known.keys()) {
      if (there.has(id)) continue;
      this.known.delete(id);
      next = closeWindow(next, id);
    }
    return next;
  }

  /** Lays those in a row that ask for it. They ask one after the other, and each time all are laid. */
  private lay(state: DesktopState): DesktopState {
    const clients = this.windows.state().windows.filter(({ row }) => row !== undefined);
    const turn = Math.max(this.laid.turn, ...clients.map(({ row }) => row?.turn ?? 0));
    const mine = clients.filter(({ row }) => row?.turn === turn);
    if (turn === this.laid.turn && mine.length <= this.laid.count) return state;
    const before = turn === this.laid.turn ? this.laid.before : state.windows;
    this.laid = { turn, count: mine.length, before };
    const asking = mine.toSorted((one, other) => {
      const [a, b] = [before[one.id]?.rect, before[other.id]?.rect];
      // At the same place they keep the order that they lie in: down, and then to the right.
      const lie = a && b ? Math.round((a.x - b.x) / 80) || a.y - b.y : 0;
      return (one.row?.at ?? 0) - (other.row?.at ?? 0) || lie;
    });
    return layInRow(
      state,
      asking.map(({ id }) => id),
    );
  }

  /** Tells the compositor what the model has decided. */
  push(before: DesktopState, state: DesktopState): void {
    const sameSpaces = before.spaces === state.spaces;
    for (const [id, known] of this.known) {
      const window = state.windows[id];
      if (!window) continue;
      const prevWindow = before.windows[id];
      if (sameSpaces && window === prevWindow) continue;
      const full = state.spaces.some(
        ({ id: space, kind }) => space === window.space && kind === 'full',
      );
      const title = full ? 0 : titleOf(known.client);
      const { asked } = known;
      const want = {
        x: Math.round(window.rect.x),
        y: Math.round(window.rect.y + title),
        width: Math.max(1, Math.round(window.rect.width)),
        height: Math.max(1, Math.round(window.rect.height - title)),
      };
      const last = asked ?? known.client;
      const placed = last.x === want.x && last.y === want.y;
      const sized = last.width === want.width && last.height === want.height;
      if (!placed || !sized) {
        this.known.set(id, { ...known, asked: want, at: this.now() });
        if (!placed) this.windows.place(id, want.x, want.y);
        if (!sized) this.windows.resize(id, want.width, want.height);
      }
      if (window.minimized && prevWindow?.minimized === false) this.windows.minimize(id);
    }
    if (state.focused === before.focused) return;
    if (state.focused !== null) this.windows.focus(state.focused);
    else if (before.focused !== null) this.windows.blur(before.focused);
  }
}
