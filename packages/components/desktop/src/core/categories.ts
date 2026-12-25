/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The main categories of desktop entries, and what a person calls such programs. */
const NAMES: Readonly<Record<string, string>> = {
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
export function folderName(categories: readonly (readonly string[])[]): string {
  const [first = []] = categories;
  const known = Object.keys(NAMES);
  const all = known.find((name) => categories.every((list) => list.includes(name)));
  const one = all ?? known.find((name) => first.includes(name));
  return (one !== undefined ? NAMES[one] : undefined) ?? 'Folder';
}
