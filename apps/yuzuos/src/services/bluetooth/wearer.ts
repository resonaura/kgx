/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SoundPort } from '@kgx/desktop';
import type { HeadsetState } from './headset.js';

export interface Players {
  /** Pauses all that plays, and says what it was. */
  readonly pause: () => Promise<readonly string[]>;
  readonly play: (players: readonly string[]) => Promise<void>;
}

export interface WearerOptions {
  readonly sound: Pick<SoundPort, 'state' | 'setVolume'>;
  readonly players: Players;
  readonly report: (message: string) => void;
}

/**
 * What the computer does by what headphones notice: it pauses while one of them is out of the ear,
 * and lowers the sound while the person speaks. The headphones only tell of both.
 */
export function createWearer({ sound, players, report }: WearerOptions): {
  readonly notice: (state: HeadsetState | undefined) => void;
} {
  let worn: boolean | undefined;
  let paused: Promise<readonly string[]> | undefined;
  /** The volume before the person began to speak, and all that it was set to since then. */
  let talking: { readonly before: number; readonly set: number[] } | 'left' | undefined;
  const tell = (error: unknown): void => report(`Headphones: ${String(error)}`);

  const speak = (share: number): void => {
    const { volume } = sound.state();
    if (share >= 1) {
      if (talking !== undefined && talking !== 'left') sound.setVolume(talking.before);
      talking = undefined;
      return;
    }
    if (talking === 'left') return;
    talking ??= { before: volume, set: [volume] };
    // The person has turned the sound up or down in the meantime, and it stays as they want it.
    if (!talking.set.some((one) => Math.abs(one - volume) <= 1)) {
      talking = 'left';
      return;
    }
    const next = Math.round(talking.before * share);
    if (talking.set.at(-1) === next) return;
    talking.set.push(next);
    sound.setVolume(next);
  };

  return {
    notice: (state) => {
      const detects = state?.settings.some(({ id, value }) => id === 'earDetection' && value);
      const now = detects ? state?.worn : undefined;
      if (worn === true && now === false) paused = players.pause().catch(() => []);
      else if (worn === false && now === true) {
        paused?.then((names) => players.play(names)).catch(tell);
        paused = undefined;
      }
      if (now === undefined) paused = undefined;
      worn = now;
      speak(state?.talk ?? 1);
    },
  };
}
