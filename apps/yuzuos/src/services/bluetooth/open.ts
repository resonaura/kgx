/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { access, constants } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { SoundPort } from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import type { Service } from '../bus.js';
import { createHeadsets, type Headsets } from './headsets.js';
import { linesBy, type OpenLine } from './line.js';
import { openBluetooth } from './manager.js';
import { mediaControlOn, playersOn } from './players.js';
export { mediaControlOn };
import { offerHeadsets } from './shared.js';
import { createWearer } from './wearer.js';

const LINE = fileURLToPath(new URL('../../../dist/radio/line', import.meta.url));

export interface OpenHeadsetsOptions {
  /** The program that opens lines to devices, `radio/line.c`. */
  readonly program?: string;
  readonly session: DBusConnection | null;
  readonly sound: SoundPort | null;
  readonly report: (message: string) => void;
  readonly openLine?: OpenLine;
  /** Tells whether AirPods are spoken with, now and whenever that changes. */
  readonly airPods?: (use: (on: boolean) => void) => () => void;
}

/** Headphones as the shell has them: with the sound and the players, and for other programs. */
export async function openHeadsets({
  program = LINE,
  session,
  sound,
  report,
  openLine,
  airPods,
}: OpenHeadsetsOptions): Promise<Headsets | undefined> {
  if (!openLine) {
    try {
      await access(program, constants.X_OK);
    } catch {
      report('Headphones: the program that opens lines to them is not built');
      return undefined;
    }
  }
  const headsets = createHeadsets({ openLine: openLine ?? linesBy(program), report });
  let ids: readonly string[] = [];
  const stops: (() => void)[] = [];
  if (airPods && headsets.useAirPods) stops.push(airPods(headsets.useAirPods));
  if (session) {
    try {
      stops.push(await offerHeadsets(session, headsets, () => ids));
    } catch (error) {
      report(`Headphones: ${String(error)}`);
    }
    if (sound) {
      const { notice } = createWearer({ sound, players: playersOn(session), report });
      // One person wears one pair: the first that notices its wearer is the one.
      stops.push(
        headsets.subscribe(() => {
          const states = ids.map(headsets.stateOf);
          notice(states.find((state) => state?.worn !== undefined || state?.talk !== undefined));
        }),
      );
    }
  }
  return {
    ...headsets,
    follow: (devices) => {
      ids = devices.map(({ id }) => id);
      headsets.follow(devices);
    },
    stop: () => {
      for (const stop of stops) stop();
      headsets.stop();
    },
  };
}

/** Bluetooth as the shell has it. */
export async function openRadio(service: Service, options: OpenHeadsetsOptions) {
  const headsets = await openHeadsets(options);
  return openBluetooth(service, options.report, headsets ? { headsets } : {});
}
