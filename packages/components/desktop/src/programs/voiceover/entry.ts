/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Program } from '../catalogue.js';

/** The program in the list of all. */
export const VOICEOVER: Program = {
  id: 'voiceover',
  categories: ['Utility'],
  name: 'VoiceOver Utility',
  title: 'VoiceOver Utility',
  keywords: [
    'accessibility',
    'screen reader',
    'speech',
    'voice',
    'braille',
    'caption',
    'универсальный доступ',
    'озвучивание',
    'голос',
    'брайль',
    'озвучення',
  ],
  width: 760,
  height: 600,
  ownTitle: 52,
  limits: { minWidth: 420, minHeight: 380 },
};
