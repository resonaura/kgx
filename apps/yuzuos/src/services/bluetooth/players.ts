/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MediaControlPort } from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import { Service, text, texts } from '../bus.js';
import type { Players } from './wearer.js';

const PREFIX = 'org.mpris.MediaPlayer2.';
const PATH = '/org/mpris/MediaPlayer2';
const PLAYER = 'org.mpris.MediaPlayer2.Player';

async function mprisNames(bus: DBusConnection): Promise<readonly string[]> {
  const daemon = new Service(bus, 'org.freedesktop.DBus');
  const [names] = await daemon.call('/org/freedesktop/DBus', 'org.freedesktop.DBus.ListNames');
  return texts(names).filter((name) => name.startsWith(PREFIX));
}

async function sendTransport(
  bus: DBusConnection,
  method: 'PlayPause' | 'Next' | 'Previous',
): Promise<void> {
  const names = await mprisNames(bus);
  if (names.length === 0) return;
  const inspected = await Promise.all(
    names.map(async (name) => {
      try {
        const props = await new Service(bus, name).properties(PATH, PLAYER);
        const status = text(props.PlaybackStatus);
        const canControl = props.CanControl !== false;
        const rank = !canControl ? 0 : status === 'Playing' ? 3 : status === 'Paused' ? 2 : 1;
        return { name, status, rank };
      } catch {
        return { name, status: '', rank: -1 };
      }
    }),
  );
  inspected.sort((a, b) => b.rank - a.rank);
  const chosen = inspected[0];
  if (!chosen || chosen.rank < 0) return;
  const service = new Service(bus, chosen.name);
  try {
    await service.call(PATH, `${PLAYER}.${method}`);
  } catch (error) {
    if (method !== 'PlayPause') throw error;
    const fallback = chosen.status === 'Playing' ? 'Pause' : 'Play';
    await service.call(PATH, `${PLAYER}.${fallback}`);
  }
}

/** Routes hardware media keys (Play/Pause, Next, Previous) to the active MPRIS player. */
export const mediaControlOn = (
  bus: DBusConnection,
  report: (message: string) => void,
): MediaControlPort => {
  const run = (method: 'PlayPause' | 'Next' | 'Previous') => () => {
    void sendTransport(bus, method).catch((error: unknown) =>
      report(`Media ${method}: ${String(error)}`),
    );
  };
  return { playPause: run('PlayPause'), next: run('Next'), previous: run('Previous') };
};

/** The programs that play something and let others pause them. */
export const playersOn = (bus: DBusConnection): Players => ({
  pause: async () => {
    const names = await mprisNames(bus);
    const paused = await Promise.all(
      names.map(async (name): Promise<readonly string[]> => {
        const player = new Service(bus, name);
        try {
          const { PlaybackStatus } = await player.properties(PATH, PLAYER);
          if (text(PlaybackStatus) !== 'Playing') return [];
          await player.call(PATH, `${PLAYER}.Pause`);
          return [name];
        } catch {
          // One player that does not answer keeps no other from being paused.
          return [];
        }
      }),
    );
    return paused.flat();
  },
  play: async (names) => {
    await Promise.allSettled(
      names.map((name) => new Service(bus, name).call(PATH, `${PLAYER}.Play`)),
    );
  },
});
