/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import {
  createValue,
  cutPicture,
  type ScreenPicture,
  type ScreenPoint,
  type ScreenPort,
  type ScreenState,
} from '@kgx/desktop';
import { pickPortalColor } from '@kgx/platform-desktop';
import type { IpcService } from '@kgx/yuzu-host';
import { fields } from '../bus.js';
import { cutPpm, readPpm, type Ppm } from './ppm.js';
import { SCREEN_METER_TOPIC } from './shell.js';

/** A whole screen of 8K is a hundred megabytes. */
const MOST = 256 * 1024 * 1024;
const WAIT_MS = 5000;
/** Enough to see how many pixels a point has, also where that is not a whole number. */
const PROBE = 100;
const SHELL = 'shell';
const IPC_TIMEOUT_MS = 2000;
const POINTER_POLL_MS = 50;

/** A picture of the screen, or of a part of it in its points. */
export type Shot = (area?: string) => Promise<Uint8Array>;
/** `grim` reads the screen of every compositor that lets programs copy it. */
const grim: Shot = (area) =>
  new Promise((resolve, reject) => {
    const args = ['-t', 'ppm', ...(area === undefined ? [] : ['-g', area]), '-'];
    const options = { encoding: 'buffer', timeout: WAIT_MS, maxBuffer: MOST } as const;
    execFile('grim', args, options, (error, stdout) => {
      if (error) reject(error);
      else resolve(new Uint8Array(stdout));
    });
  });

export interface ScreenHome {
  readonly shot: Shot;
  readonly pick: NonNullable<ScreenPort['pick']>;
  readonly report: (error: unknown) => void;
}

/**
 * The screen of a Wayland desktop. No program knows there where the pointer is, so that the place
 * is moved by keys, or the person chooses a colour by the means of the desktop.
 */
export function openScreen({ shot, pick, report }: ScreenHome): ScreenPort {
  const value = createValue<ScreenState>({
    access: 'closed',
    width: 0,
    height: 0,
    scale: 1,
    space: 'srgb',
  });
  let looking = false;
  const look = async (): Promise<void> => {
    if (looking) return;
    looking = true;
    try {
      const [whole, part] = [readPpm(await shot()), readPpm(await shot(`0,0 ${PROBE}x${PROBE}`))];
      const { width, height } = whole;
      value.set((was) => ({ ...was, access: 'open', width, height, scale: part.width / PROBE }));
    } catch (error) {
      // A compositor may keep the screen for itself: a colour can be chosen all the same.
      report(error);
    }
  };
  const read: ScreenPort['read'] = async (area, size) => {
    const { width, height, scale } = value.state();
    const floor = (one: number, most: number): number =>
      Math.floor(Math.min(most, Math.max(0, one)) / scale);
    const ceil = (one: number, most: number): number =>
      Math.ceil(Math.min(most, Math.max(0, one)) / scale);
    const [left, top] = [floor(area.x, width), floor(area.y, height)];
    const right = ceil(area.x + area.width, width);
    const bottom = ceil(area.y + area.height, height);
    const none: Ppm = { width: 0, height: 0, bytes: new Uint8Array() };
    const seen =
      right > left && bottom > top
        ? readPpm(await shot(`${left},${top} ${right - left}x${bottom - top}`))
        : none;
    const picture = cutPpm(seen, Math.round(left * scale), Math.round(top * scale), area);
    return size ? cutPicture(picture, { ...area, x: 0, y: 0 }, size.width, size.height) : picture;
  };
  void look();
  return { state: value.state, subscribe: value.subscribe, read, release: () => undefined, pick };
}

/**
 * Connects Digital Color Meter directly to the YuzuOS DRM shell over IPC for live cursor tracking
 * and fast raw pixel patch sampling, falling back to `grim` when running outside YuzuOS DRM.
 */
function openShellScreen(
  ipc: Pick<IpcService, 'on' | 'send'>,
  report: (error: unknown) => void,
): ScreenPort {
  const value = createValue<ScreenState>({
    access: 'closed',
    width: 0,
    height: 0,
    scale: 1,
    space: 'srgb',
  });
  let callSeq = 1;
  let released = false;
  let lastPointer: ScreenPoint | null = null;
  let pointerTimer: ReturnType<typeof setInterval> | undefined;
  let pointerBusy = false;
  let fallback: ScreenPort | null = null;
  let fallbackUnsub: (() => void) | undefined;

  const pending = new Map<
    number,
    {
      readonly resolve: (data: ReturnType<typeof fields>) => void;
      readonly timer: ReturnType<typeof setTimeout>;
    }
  >();

  const unsub = ipc.on(SCREEN_METER_TOPIC, ({ from, data }) => {
    if (from !== SHELL) return;
    const told = fields(data);
    const call = typeof told.call === 'number' ? told.call : 0;
    const slot = pending.get(call);
    if (!slot) return;
    pending.delete(call);
    clearTimeout(slot.timer);
    slot.resolve(told);
  });

  const ask = (payload: Record<string, unknown>): Promise<ReturnType<typeof fields> | null> =>
    new Promise((resolve) => {
      if (released) return resolve(null);
      const call = callSeq++;
      const timer = setTimeout(() => {
        pending.delete(call);
        resolve(null);
      }, IPC_TIMEOUT_MS);
      pending.set(call, { resolve, timer });
      void ipc
        .send(SHELL, SCREEN_METER_TOPIC, { ...payload, call } as never)
        .then((delivered) => {
          if (!delivered) {
            const slot = pending.get(call);
            if (slot) {
              pending.delete(call);
              clearTimeout(slot.timer);
              resolve(null);
            }
          }
        })
        .catch(() => {
          const slot = pending.get(call);
          if (slot) {
            pending.delete(call);
            clearTimeout(slot.timer);
            resolve(null);
          }
        });
    });

  const ingest = (told: ReturnType<typeof fields>): void => {
    if (typeof told.pointerX === 'number' && typeof told.pointerY === 'number') {
      lastPointer = { x: told.pointerX, y: told.pointerY };
    }
    const width = typeof told.width === 'number' ? told.width : 0;
    const height = typeof told.height === 'number' ? told.height : 0;
    const scale = typeof told.scale === 'number' && told.scale > 0 ? told.scale : 1;
    if (width > 0 && height > 0) {
      const cur = value.state();
      if (
        cur.access !== 'open' ||
        cur.width !== width ||
        cur.height !== height ||
        cur.scale !== scale
      ) {
        value.set((was) => ({ ...was, access: 'open', width, height, scale }));
      }
    }
  };

  const activateFallback = (): void => {
    if (released || fallback) return;
    fallback = openScreen({ shot: grim, pick: () => pickPortalColor(), report });
    value.set(() => fallback!.state());
    fallbackUnsub = fallback.subscribe(() => value.set(() => fallback!.state()));
  };

  const startPollingPointer = (): void => {
    if (pointerTimer || released) return;
    pointerTimer = setInterval(() => {
      if (released || pointerBusy) return;
      pointerBusy = true;
      void ask({ type: 'pointer' })
        .then((told) => {
          if (told && told.ok === true) ingest(told);
        })
        .finally(() => {
          pointerBusy = false;
        });
    }, POINTER_POLL_MS);
  };

  void ask({ type: 'start' }).then((told) => {
    if (released) return;
    if (told && told.ok === true) {
      ingest(told);
      startPollingPointer();
    } else {
      activateFallback();
    }
  });

  const read: ScreenPort['read'] = async (area, size): Promise<ScreenPicture | null> => {
    if (fallback) return fallback.read(area, size);
    const told = await ask({
      type: 'sample',
      x: Math.round(area.x),
      y: Math.round(area.y),
      width: Math.max(1, Math.round(area.width)),
      height: Math.max(1, Math.round(area.height)),
    });
    if (!told || told.ok !== true || typeof told.rgbaBase64 !== 'string') return null;
    ingest(told);
    const patchW = typeof told.patchW === 'number' ? told.patchW : Math.round(area.width);
    const patchH = typeof told.patchH === 'number' ? told.patchH : Math.round(area.height);
    const buf = Buffer.from(told.rgbaBase64, 'base64');
    const pixels = new Uint8ClampedArray(buf.buffer, buf.byteOffset, buf.byteLength);
    const picture: ScreenPicture = { width: patchW, height: patchH, pixels };
    return size ? cutPicture(picture, { x: 0, y: 0, width: patchW, height: patchH }, size.width, size.height) : picture;
  };

  const pick: NonNullable<ScreenPort['pick']> = async () => {
    if (fallback?.pick) return fallback.pick();
    const at = lastPointer;
    if (at) {
      const pic = await read({ x: at.x, y: at.y, width: 1, height: 1 });
      if (pic && pic.pixels.length >= 3) {
        return [(pic.pixels[0] ?? 0) / 255, (pic.pixels[1] ?? 0) / 255, (pic.pixels[2] ?? 0) / 255];
      }
    }
    return pickPortalColor();
  };

  return {
    state: value.state,
    subscribe: value.subscribe,
    pointer: () => lastPointer,
    read,
    pick,
    release: () => {
      if (released) return;
      released = true;
      clearInterval(pointerTimer);
      pointerTimer = undefined;
      for (const slot of pending.values()) {
        clearTimeout(slot.timer);
        slot.resolve({});
      }
      pending.clear();
      unsub();
      fallbackUnsub?.();
      fallback?.release();
      void ipc.send(SHELL, SCREEN_METER_TOPIC, { type: 'stop' } as never).catch(() => undefined);
    },
  };
}

export const startScreen = (
  report: (error: unknown) => void,
  ipc?: Pick<IpcService, 'on' | 'send'>,
): ScreenPort =>
  ipc
    ? openShellScreen(ipc, report)
    : openScreen({ shot: grim, pick: () => pickPortalColor(), report });
