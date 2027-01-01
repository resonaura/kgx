/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { fileDesign } from '../../programs/media/art/files.js';
import type { DeskWishes } from '../../system/desk.js';
import type { DesktopEntry } from './list.js';

const kinds = {
  image: 'Images',
  video: 'Movies',
  audio: 'Audio',
  pdf: 'PDF',
  web: 'Links',
  archive: 'Archives',
  font: 'Fonts',
  document: 'Documents',
  sheet: 'Spreadsheets',
  slides: 'Presentations',
  code: 'Code',
  other: 'Other',
};
export function stacked(
  entries: readonly DesktopEntry[],
  mode: DeskWishes['groupBy'],
  expand: string | undefined,
  t: (key: string) => string,
) {
  const result: DesktopEntry[] = [];
  const groups = new Map<string, DesktopEntry[]>();
  for (const item of entries) {
    if (item.kind !== 'file') {
      result.push(item);
      continue;
    }
    const date = mode === 'kind' || mode === 'tags' ? undefined : item.entry?.[mode];
    const key =
      mode === 'kind'
        ? t(kinds[fileDesign(item.name)])
        : mode === 'tags'
          ? (item.entry?.tags?.[0] ?? t('Untagged'))
          : date
            ? new Date(date).toLocaleDateString()
            : t('Other');
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  for (const [key, group] of groups) {
    const first = group[0];
    if (!first) continue;
    if (group.length === 1) {
      result.push(first);
      continue;
    }
    const id = 'stack:' + key;
    result.push({
      id,
      name: key + ' (' + group.length + ')',
      kind: 'stack',
      members: group,
      open: first.open,
    });
    if (id === expand) result.push(...group);
  }
  return result;
}
