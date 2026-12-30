/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Voice } from '../port.js';
import { TONGUES, tongueOf, type Tongue } from './text.js';

/** The people of the pack by names of ours. */
const PEOPLE = {
  F1: 'Yuzu',
  F2: 'Clementine',
  F3: 'Satsuma',
  F4: 'Limetta',
  F5: 'Mandarin',
  M1: 'Kabosu',
  M2: 'Bergamot',
  M3: 'Sudachi',
  M4: 'Pomelo',
  M5: 'Citron',
} as const;
export type StyleName = keyof typeof PEOPLE;
const STYLES: readonly StyleName[] = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'];
const MARK = 'yuzu:';

export const NEURAL_VOICES: readonly Voice[] = TONGUES.flatMap((language) =>
  STYLES.map((style) => ({
    id: `${MARK}${style}:${language}`,
    name: PEOPLE[style],
    language,
    local: true,
    natural: true,
  })),
);

/**
 * Who of the pack speaks. Undefined when somebody else is meant, or nobody of the pack knows the
 * language.
 */
export function speakerOf(
  voice: string | undefined,
  language: string | undefined,
): { readonly style: StyleName; readonly tongue: Tongue } | undefined {
  if (voice?.startsWith(MARK)) {
    const [name, language = ''] = voice.slice(MARK.length).split(':');
    const style = STYLES.find((one) => one === name);
    const tongue = tongueOf(language);
    return style && tongue ? { style, tongue } : undefined;
  }
  const tongue = voice === undefined ? tongueOf(language ?? 'en') : undefined;
  return tongue ? { style: 'F1', tongue } : undefined;
}
