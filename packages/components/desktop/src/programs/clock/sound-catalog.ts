/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  ClockChimeSoundId,
  ClockClassicSoundId,
  ClockMelodySoundId,
  ClockSoundId,
  ClockSoundOption,
} from './types.js';

export const MELODY_SOUNDS: readonly (ClockSoundOption & {
  readonly id: ClockMelodySoundId;
  readonly asset: string;
  readonly durationSec: number;
})[] = [
  {
    id: 'sunrise',
    label: 'Sunrise',
    category: 'melody',
    subtitle: '0:49',
    asset: 'sunrise.m4a',
    durationSec: 49.4,
  },
  {
    id: 'komorebi',
    label: 'Komorebi',
    category: 'melody',
    subtitle: '1:14',
    asset: 'komorebi.m4a',
    durationSec: 73.9,
  },
  {
    id: 'faded-down',
    label: 'Faded Down',
    category: 'melody',
    subtitle: '1:34',
    asset: 'faded-down.m4a',
    durationSec: 94.3,
  },
  {
    id: 'wind',
    label: 'Wind',
    category: 'melody',
    subtitle: '0:52',
    asset: 'wind.m4a',
    durationSec: 51.5,
  },
  {
    id: 'party',
    label: 'Party',
    category: 'melody',
    subtitle: '0:28',
    asset: 'party.m4a',
    durationSec: 28.5,
  },
  {
    id: '808',
    label: '808',
    category: 'melody',
    subtitle: '0:43',
    asset: '808.m4a',
    durationSec: 43.2,
  },
  {
    id: 'trailer-riff',
    label: 'Trailer Riff',
    category: 'melody',
    subtitle: '0:31',
    asset: 'trailer-riff.m4a',
    durationSec: 30.9,
  },
  {
    id: 'trailer-riff-harder',
    label: 'Trailer Riff Hits Harder',
    category: 'melody',
    subtitle: '0:32',
    asset: 'trailer-riff-harder.m4a',
    durationSec: 31.8,
  },
  {
    id: 'over-the-rain',
    label: 'Over the Rain',
    category: 'melody',
    subtitle: '0:39',
    asset: 'over-the-rain.m4a',
    durationSec: 38.9,
  },
  {
    id: 'time',
    label: 'Time',
    category: 'melody',
    subtitle: '1:06',
    asset: 'time.m4a',
    durationSec: 66.2,
  },
  {
    id: 'busy-morning',
    label: 'Busy Morning',
    category: 'melody',
    subtitle: '1:05',
    asset: 'busy-morning.m4a',
    durationSec: 65.3,
  },
];

export const CHIME_SOUNDS: readonly (ClockSoundOption & { readonly id: ClockChimeSoundId })[] = [
  { id: 'citrus', label: 'Citrus', category: 'chime', subtitle: 'Glassy Marimba · Spring' },
  { id: 'siren', label: 'Siren', category: 'chime', subtitle: 'Analog Pulse · Spring Tank' },
  { id: 'lantern', label: 'Lantern', category: 'chime', subtitle: 'Warm Bell · Deep Spring' },
  { id: 'furin', label: 'Furin', category: 'chime', subtitle: 'Wind Bells · Plate Shimmer' },
  { id: 'spark', label: 'Spark', category: 'chime', subtitle: 'Modular FM · Spring Echo' },
  {
    id: 'stardust',
    label: 'Stardust',
    category: 'chime',
    subtitle: 'Celestial Harp · Stereo Delay',
  },
  { id: 'dewdrop', label: 'Dewdrop', category: 'chime', subtitle: 'Warm Kalimba · Spring Glow' },
  { id: 'velvet', label: 'Velvet', category: 'chime', subtitle: 'Analog Pad · Velvet Hall' },
];

export const CLASSIC_SOUNDS: readonly (ClockSoundOption & { readonly id: ClockClassicSoundId })[] =
  [
    {
      id: 'classic-bell',
      label: 'Classic Bell',
      category: 'classic',
      subtitle: 'Twin Hammer · Dry',
    },
    {
      id: 'digital-beep',
      label: 'Digital Beep',
      category: 'classic',
      subtitle: '80s Bedside LCD · Dry',
    },
    { id: 'quartz', label: 'Quartz', category: 'classic', subtitle: 'Travel Clock · Dry' },
    {
      id: 'retro-watch',
      label: 'Retro Watch',
      category: 'classic',
      subtitle: 'Digital Watch · Dry',
    },
    { id: 'buzzer', label: 'Buzzer', category: 'classic', subtitle: 'Vintage Electric · Dry' },
    { id: 'desk-tone', label: 'Desk Tone', category: 'classic', subtitle: 'Dual-Tone Alert · Dry' },
  ];

export const CLOCK_SOUNDS: readonly ClockSoundOption[] = [
  ...MELODY_SOUNDS,
  ...CHIME_SOUNDS,
  ...CLASSIC_SOUNDS,
  {
    id: 'stop-playing',
    label: 'Stop Playing',
    category: 'action',
    subtitle: 'Pause active media playback',
    timerOnly: true,
  },
];

export const ALARM_SOUNDS = CLOCK_SOUNDS.filter(
  (sound): sound is ClockSoundOption & { readonly id: Exclude<ClockSoundId, 'stop-playing'> } =>
    !sound.timerOnly,
);

export function soundOptionOf(id: ClockSoundId): ClockSoundOption {
  return CLOCK_SOUNDS.find((s) => s.id === id) ?? MELODY_SOUNDS[0]!;
}

export function soundLabelOf(id: ClockSoundId): string {
  return soundOptionOf(id).label;
}

export function isMelodySound(
  sound: ClockSoundOption,
): sound is ClockSoundOption & { readonly id: ClockMelodySoundId; readonly asset: string } {
  return sound.category === 'melody' && typeof sound.asset === 'string';
}
