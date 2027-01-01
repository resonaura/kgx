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
  /** Last position the shell asked the compositor to place the window at. */
  readonly askedPlace: { readonly x: number; readonly y: number } | null;
  readonly placedAt: number;
  /** Last size the shell asked the compositor to resize the window to. */
  readonly askedSize: { readonly width: number; readonly height: number } | null;
  readonly sizedAt: number;
}

const titleOf = ({ wantsFrame }: ClientWindowState): number => (wantsFrame ? FRAME.title : 0);

/** The window with its title bar, around what the program draws. */
const framed = (client: ClientWindowState): Rect => ({
  x: client.x,
  y: client.y - titleOf(client),
  width: client.width,
  height: client.height + titleOf(client),
});

export const isShapedWindowApp = (app: string): boolean =>
  app === 'phone-mirror' || app.endsWith('.phone-mirror');

function limitsOf(client: ClientWindowState, app: string): Limits | undefined {
  const { minWidth, minHeight, maxWidth, maxHeight } = client;
  const aspectLock = isShapedWindowApp(app) && client.width > 0 && client.height > 0;
  if (minWidth === undefined && minHeight === undefined && maxWidth === undefined && !aspectLock) {
    return undefined;
  }
  const title = titleOf(client);
  return {
    minWidth: minWidth ?? LIMITS.minWidth,
    minHeight: (minHeight ?? LIMITS.minHeight) + title,
    ...(maxWidth === undefined ? {} : { maxWidth }),
    ...(maxHeight === undefined ? {} : { maxHeight: maxHeight + title }),
    ...(aspectLock ? { aspectRatio: client.width / Math.max(1, client.height + title) } : {}),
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
        this.known.set(client.id, {
          client,
          askedPlace: null,
          placedAt: 0,
          askedSize: null,
          sizedAt: 0,
        });
        const ownerApp = this.apps.ownerOf(client);
        next = openWindow(next, {
          id: client.id,
          app: ownerApp,
          title: client.title,
          width: at.width,
          height: at.height,
          limits: limitsOf(client, ownerApp),
          ...(isShapedWindowApp(ownerApp) ? { floating: true } : {}),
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
        limits: limitsOf(client, this.apps.ownerOf(client)),
      });
      if (client.minimized && !was.minimized) next = minimizeWindow(next, client.id);
      if (client.fullscreen && !was.fullscreen) next = enterFull(next, client.id);
      if (client.above !== was.above) next = keepAbove(next, client.id, client.above === true);
      // The program asks to be in front, such as after a press on a notification of its own.
      if (client.focused && !was.focused && next.focused !== client.id) {
        next = focusWindow(next, client.id);
      }
      const now = this.now();
      // Track placement and resizing independently so placing a freshly opened window never
      // suppresses its initial content-driven self-resize within `ANSWER_MS`.
      const sizeMatchesAsked =
        known.askedSize !== null &&
        client.width === known.askedSize.width &&
        client.height === known.askedSize.height;
      if (sizeMatchesAsked) {
        nextKnown = { ...nextKnown, askedSize: null, sizedAt: 0 };
      }
      const posMatchesAsked =
        known.askedPlace !== null &&
        client.x === known.askedPlace.x &&
        client.y === known.askedPlace.y;
      if (posMatchesAsked) {
        nextKnown = { ...nextKnown, askedPlace: null, placedAt: 0 };
      }
      const sizeLate = known.askedSize === null || now - known.sizedAt > ANSWER_MS;
      const posLate =
        (client.parent !== undefined && known.askedPlace === null) ||
        known.askedPlace === null ||
        now - known.placedAt > ANSWER_MS;
      const posMoved = client.x !== was.x || client.y !== was.y;
      const sizeMoved = client.width !== was.width || client.height !== was.height;
      // Window position is compositor-owned (no async client configure round-trip), so a
      // position change to coordinates other than `askedPlace` is a live compositor drag
      // (`xdg_toplevel::move`) and must be accepted immediately without a 700ms stall.
      // A compositor that leaves holds to the shell never moves a window of Wayland by itself:
      // what it tells then is an echo, and to take an old one would throw the window back.
      const own = this.windows.wishes !== undefined && client.kind === 'wayland';
      const compositorDrag =
        this.windows.wishes === undefined &&
        posMoved &&
        !sizeMoved &&
        (known.askedPlace === null ||
          client.x !== known.askedPlace.x ||
          client.y !== known.askedPlace.y);
      const acceptSize = sizeMoved && sizeLate && !sizeMatchesAsked;
      const acceptPos = posMoved && !own && (posLate || compositorDrag) && !posMatchesAsked;
      if (acceptSize || acceptPos) {
        const at = framed(client);
        const existing = next.windows[client.id]?.rect;
        const reported: Rect = {
          x: acceptPos || !existing ? at.x : existing.x,
          y: acceptPos || !existing ? at.y : existing.y,
          width: acceptSize || !existing ? at.width : existing.width,
          height: acceptSize || !existing ? at.height : existing.height,
        };
        nextKnown = {
          client,
          askedPlace: acceptPos ? null : nextKnown.askedPlace,
          placedAt: acceptPos ? 0 : nextKnown.placedAt,
          askedSize: acceptSize ? null : nextKnown.askedSize,
          sizedAt: acceptSize ? 0 : nextKnown.sizedAt,
        };
        next = reportRect(next, client.id, reported);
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
      const { askedPlace, askedSize } = known;
      const want = {
        x: Math.round(window.rect.x),
        y: Math.round(window.rect.y + title),
        width: Math.max(1, Math.round(window.rect.width)),
        height: Math.max(1, Math.round(window.rect.height - title)),
      };
      const lastPlace = askedPlace ?? known.client;
      const lastSize = askedSize ?? known.client;
      const placed = lastPlace.x === want.x && lastPlace.y === want.y;
      const sized = lastSize.width === want.width && lastSize.height === want.height;
      if (!placed || !sized) {
        const at = this.now();
        this.known.set(id, {
          ...known,
          askedPlace: placed ? known.askedPlace : { x: want.x, y: want.y },
          placedAt: placed ? known.placedAt : at,
          askedSize: sized ? known.askedSize : { width: want.width, height: want.height },
          sizedAt: sized ? known.sizedAt : at,
        });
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
