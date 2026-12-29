/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DBusConnection } from '@kgx/platform-desktop';
import { Service, text, texts } from '../bus.js';
import type { Players } from './wearer.js';

const PREFIX = 'org.mpris.MediaPlayer2.';
const PATH = '/org/mpris/MediaPlayer2';
const PLAYER = 'org.mpris.MediaPlayer2.Player';

/** The programs that play something and let others pause them. */
export const playersOn = (bus: DBusConnection): Players => ({
  pause: async () => {
    const daemon = new Service(bus, 'org.freedesktop.DBus');
    const [names] = await daemon.call('/org/freedesktop/DBus', 'org.freedesktop.DBus.ListNames');
    const paused = await Promise.all(
      texts(names)
        .filter((name) => name.startsWith(PREFIX))
        .map(async (name): Promise<readonly string[]> => {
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
