/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/messages.js';
import type { Grouping, Level, MouseWay, Punctuation } from '../../voiceover/settings.js';
import type { Page } from './session.js';

export const PAGE_NAMES: Readonly<Record<Page, Message>> = {
  general: 'General',
  verbosity: 'Verbosity',
  speech: 'Speech',
  navigation: 'Navigation',
  web: 'Web',
  sound: 'Sound',
  visuals: 'Visuals',
  commanders: 'Commanders',
  braille: 'Braille',
  activities: 'voActivities',
};
export const LEVEL_NAMES: Readonly<Record<Level, Message>> = {
  low: 'levelLow',
  medium: 'levelMedium',
  high: 'levelHigh',
};
export const PUNCTUATION_NAMES: Readonly<Record<Punctuation, Message>> = {
  none: 'None',
  some: 'Some',
  most: 'Most',
  all: 'All',
};
export const GROUPING_NAMES: Readonly<Record<Grouping, Message>> = {
  ignore: 'Ignore groups',
  speak: 'Announce groups',
  enter: 'Enter groups one by one',
};
export const MOUSE_NAMES: Readonly<Record<MouseWay, Message>> = {
  ignore: 'Ignores VoiceOver cursor',
  leads: 'Moves VoiceOver cursor',
};
