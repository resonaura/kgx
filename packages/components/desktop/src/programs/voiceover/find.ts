/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/messages.js';
import { PAGE_NAMES } from './names.js';
import { PAGES, type Page } from './session.js';

/** What a page is about besides its name, in the words that stand on it. */
const WORDS: Readonly<Record<Page, readonly Message[]>> = {
  general: ['Greeting', 'Portable Preferences', 'Import…', 'Export…', 'VoiceOver preferences'],
  verbosity: ['Punctuation', 'Announcements', 'Hints', 'Text verbosity', 'Speech verbosity'],
  speech: [
    'Voice',
    'System Voice',
    'Try this voice',
    'Rate',
    'Pitch',
    'Volume',
    'Intonation',
    'Mute Speech',
    'Pronunciations',
  ],
  navigation: ['Grouping behavior', 'Keyboard', 'Mouse', 'Mouse pointer'],
  web: ['Navigation rotor', 'Announce live regions'],
  sound: ['Output Device'],
  visuals: [
    'VoiceOver cursor',
    'Caption Panel',
    'Font size',
    'Transparency',
    'Braille Panel',
    'Screen Curtain',
  ],
  commanders: ['Commands', 'Keyboard'],
  braille: ['Braille Panel', 'Six dot', 'Eight dot'],
  activities: [],
};

const plain = (text: string): string =>
  text.toLocaleLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');

/** The pages that have all the words, also when only their beginnings are written. */
export function pagesFor(query: string, t: (message: Message) => string): readonly Page[] {
  const parts = plain(query).split(/\s+/).filter(Boolean);
  if (parts.length === 0) return PAGES;
  return PAGES.filter((page) => {
    const words = plain([PAGE_NAMES[page], ...WORDS[page]].map(t).join(' ')).split(
      /[^\p{L}\p{N}]+/u,
    );
    return parts.every((part) => words.some((word) => word.startsWith(part)));
  });
}
