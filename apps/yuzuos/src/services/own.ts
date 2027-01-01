/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  APPLE,
  createValue,
  speaksWithApple,
  type CastPort,
  type ContinuityPort,
  type FocusPort,
  type NearbyPort,
  type PrivacyPort,
  type SettingsPort,
  type SoundPort,
} from '@kgx/desktop';
import type { PrivacyApps } from '@kgx/desktop/programs';
import type { IpcService } from '@kgx/yuzu-host';
import { offerAudio } from './cast/shared.js';
import { offerContinuity } from './continuity/shared.js';
import { offerNearby } from './nearby/shared.js';
import { offerPrivacy } from './privacy/shared.js';

export interface Lent {
  readonly ipc: IpcService;
  readonly cast?: CastPort | undefined;
  readonly sound: SoundPort;
  readonly nearby?: NearbyPort | undefined;
  readonly privacy?: PrivacyPort | undefined;
  readonly focus?: FocusPort | undefined;
  readonly continuity?: ContinuityPort | undefined;
  readonly apps: PrivacyApps;
  readonly report: (message: string) => void;
}

/** What the shell has and its own programs show and change. */
export function lend({
  ipc,
  cast,
  sound,
  nearby,
  privacy,
  focus,
  continuity,
  apps,
  report,
}: Lent): () => void {
  const stops = [
    cast && offerAudio(ipc, cast, sound, report),
    nearby && offerNearby(ipc, nearby, report),
    privacy && offerPrivacy(ipc, privacy, apps, report),
    focus && continuity && offerContinuity(ipc, focus, continuity, report),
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
