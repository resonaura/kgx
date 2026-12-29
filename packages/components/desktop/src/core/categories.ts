/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../locale/messages.js';

/** The main categories of desktop entries, and what a person calls such programs. */
const NAMES: Readonly<Record<string, Message>> = {
  Game: 'Games',
  Education: 'Learning',
  Science: 'Science',
  Development: 'Developer Tools',
  Graphics: 'Pictures',
  AudioVideo: 'Music and Video',
  Audio: 'Music',
  Video: 'Video',
  Network: 'Internet',
  Office: 'Office',
  Settings: 'Settings',
  System: 'System',
  Utility: 'Utilities',
};

/** A name for a folder of programs: what all of them are for, or else what the first one is for. */
export function folderName(categories: readonly (readonly string[])[]): Message {
  const [first = []] = categories;
  const known = Object.keys(NAMES);
  const all = known.find((name) => categories.every((list) => list.includes(name)));
  const one = all ?? known.find((name) => first.includes(name));
  return (one !== undefined ? NAMES[one] : undefined) ?? 'Folder';
}
