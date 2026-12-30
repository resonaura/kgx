/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  APPLE,
  createValue,
  speaksWithApple,
  type CastPort,
  type PrivacyPort,
  type SettingsPort,
  type SoundPort,
} from '@kgx/desktop';
import type { PrivacyApps } from '@kgx/desktop/programs';
import type { IpcService } from '@kgx/yuzu-host';
import { offerAudio } from './cast/shared.js';
import { offerPrivacy } from './privacy/shared.js';

export interface Lent {
  readonly ipc: IpcService;
  readonly cast?: CastPort | undefined;
  readonly sound: SoundPort;
  readonly privacy?: PrivacyPort | undefined;
  readonly apps: PrivacyApps;
  readonly report: (message: string) => void;
}

/** What the shell has and its own programs show and change. */
export function lend({ ipc, cast, sound, privacy, apps, report }: Lent): () => void {
  const stops = [
    cast && offerAudio(ipc, cast, sound, report),
    privacy && offerPrivacy(ipc, privacy, apps, report),
  ];
  return () => stops.forEach((stop) => stop?.());
}

/** The parts of the system that speak with devices of Apple, and what the person wants of them. */
export function appleParts() {
  const wishes = createValue(APPLE);
  const when = (part: 'airplay' | 'headphones') => (use: (on: boolean) => void) => {
    const tell = (): void => use(speaksWithApple(wishes.state(), part));
    tell();
    return wishes.subscribe(tell);
  };
  return {
    airPods: when('headphones'),
    /** The wishes come with the shell, later than the parts. */
    begin: (settings: SettingsPort, cast: CastPort | undefined): (() => void) => {
      const read = (): void => {
        const { apple } = settings.state().wishes;
        if (apple !== wishes.state()) wishes.set(() => apple);
      };
      read();
      const stops = [settings.subscribe(read), when('airplay')((on) => cast?.useAirPlay?.(on))];
      return () => stops.forEach((stop) => stop());
    },
  };
}
