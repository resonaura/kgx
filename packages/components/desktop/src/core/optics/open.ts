/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { phrase, type Said } from '../../locale/phrase.js';
import type { PixelArea, ScreenPicture, ScreenPort } from '../screen/port.js';
import { cutPicture, deskOf } from '../screen/scale.js';
import { createValue } from '../value.js';
import type { OpticPort, OpticSource, OpticState } from './port.js';

/** A camera that is on. */
export interface CameraFeed {
  readonly width: number;
  readonly height: number;
  /** A part of the newest picture in this size. */
  readonly look: (area: PixelArea, width: number, height: number) => ScreenPicture | null;
  readonly stop: () => void;
  /** Left out where the camera has no lamp. */
  readonly light?: (on: boolean) => Promise<void>;
}
/** The cameras of a computer. */
export interface Cameras {
  readonly list: () => Promise<readonly OpticSource[]>;
  /** Tells when one was plugged in or out. */
  readonly watch?: (changed: () => void) => void;
  /** Null when the person does not allow it. `gone` when it ends by itself. */
  readonly start: (id: string, gone: () => void) => Promise<CameraFeed | null>;
}

const SCREEN = 'screen';
const DESK = 'desk:';
const said = (error: unknown): Said => (error instanceof Error ? error.message : String(error));

/**
 * One thing at a time to look through. Where no camera looks down on the desk, the picture of the
 * first one is set upright instead.
 */
export function openOptics(
  screen: ScreenPort,
  cameras: Cameras,
  told: (error: unknown) => Said = said,
): OpticPort & { readonly refresh: () => Promise<void> } {
  const shutState = (sources: readonly OpticSource[], open: string | null): OpticState => ({
    sources,
    open,
    phase: 'shut',
    width: 0,
    height: 0,
    lamp: null,
  });
  const value = createValue(shutState([{ id: SCREEN, kind: 'screen' }], null));
  const set = (patch: Partial<OpticState>): void => value.set((was) => ({ ...was, ...patch }));
  const shut = (trouble?: Said): void =>
    value.set(({ sources, open }) => ({
      ...shutState(sources, open),
      ...(trouble === undefined ? {} : { trouble }),
    }));
  let desk = false;
  /** Counts what was opened, so that one which comes too late is closed again. */
  let turn = 0;
  let feed: CameraFeed | null = null;
  let stop: (() => void) | undefined;

  const refresh = async (): Promise<void> => {
    const found = await cameras.list();
    const [first] = found;
    const own = found.some(({ kind }) => kind === 'desk');
    const upright: readonly OpticSource[] =
      own || !first ? [] : [{ id: DESK + first.id, kind: 'desk' }];
    set({ sources: [...found, ...upright, { id: SCREEN, kind: 'screen' }] });
  };
  const look = (): void => void refresh().catch((error: unknown) => set({ trouble: told(error) }));
  cameras.watch?.(look);
  look();

  const close = (): void => {
    turn += 1;
    stop?.();
    stop = undefined;
    feed = null;
    desk = false;
    shut();
  };
  const followScreen = (): void => {
    const { access, width, height, trouble } = screen.state();
    const why =
      trouble ??
      (access === 'closed' ? phrase('The pixels of the screen cannot be read here.') : undefined);
    value.set(({ sources, open }) => ({
      ...shutState(sources, open),
      phase: access === 'open' ? 'live' : access === 'ask' ? 'ask' : 'shut',
      width,
      height,
      ...(why === undefined ? {} : { trouble: why }),
    }));
  };
  const openScreen = async (asked: boolean): Promise<void> => {
    const end = screen.subscribe(followScreen);
    stop = () => {
      end();
      screen.release();
    };
    followScreen();
    if (asked && screen.state().access === 'ask') await screen.allow?.();
  };
  const openCamera = async (id: string): Promise<void> => {
    const mine = turn;
    desk = id.startsWith(DESK);
    set({ phase: 'opening' });
    try {
      const found = await cameras.start(desk ? id.slice(DESK.length) : id, () => {
        if (mine === turn) close();
      });
      if (mine !== turn) return found?.stop();
      if (!found) return shut(phrase('The camera is not allowed here.'));
      feed = found;
      stop = found.stop;
      const { width, height } = found;
      set({ phase: 'live', width, height, lamp: found.light ? false : null });
      // A camera tells its name only once it was allowed.
      await refresh();
    } catch (error) {
      if (mine === turn) shut(told(error));
    }
  };
  return {
    state: value.state,
    subscribe: value.subscribe,
    refresh,
    open: async (id, asked) => {
      close();
      set({ open: id });
      await (id === SCREEN ? openScreen(asked) : openCamera(id));
    },
    close,
    look: async (area, width, height) => {
      if (value.state().open === SCREEN) return screen.read(area, { width, height });
      if (!feed) return null;
      if (!desk) return feed.look(area, width, height);
      const { width: w, height: h } = feed;
      const whole = feed.look({ x: 0, y: 0, width: w, height: h }, w, h);
      return whole && cutPicture(deskOf(whole), area, width, height);
    },
    light: async (on) => {
      if (!feed?.light) return;
      await feed.light(on);
      set({ lamp: on });
    },
    pointer: () => (value.state().open === SCREEN ? (screen.pointer?.() ?? null) : null),
  };
}
