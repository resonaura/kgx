/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/messages.js';

/** The groups that programs are shown in, by the main categories of desktop entries. */
const GROUPS = [
  ['work', 'Productivity & Finance', ['Office']],
  ['develop', 'Developer Tools', ['Development']],
  ['social', 'Social', ['InstantMessaging', 'Chat', 'Email', 'Network']],
  ['create', 'Creativity', ['Graphics', 'AudioVideo', 'Audio', 'Video']],
  ['play', 'Entertainment', ['Game']],
  ['learn', 'Learning', ['Education', 'Science']],
  ['tools', 'Utilities', ['Utility', 'System', 'Settings']],
] as const satisfies readonly (readonly [string, Message, readonly string[]])[];

export type GroupId = (typeof GROUPS)[number][0] | 'other';

export interface AppGroup {
  readonly id: GroupId;
  readonly name: Message;
}

const OTHER: AppGroup = { id: 'other', name: 'Other' };

/** The group of a program: a utility that also draws is a utility. */
export function groupOf(categories: readonly string[] = []): AppGroup {
  const tool = categories.includes('Utility') && !categories.includes('Development');
  const found = tool
    ? GROUPS.find(([id]) => id === 'tools')
    : GROUPS.find(([, , names]) => names.some((name) => categories.includes(name)));
  return found ? { id: found[0], name: found[1] } : OTHER;
}

/** The groups that have programs, in their order. */
export function groupsOf(
  apps: readonly { readonly categories?: readonly string[] }[],
): readonly AppGroup[] {
  const there = new Map(
    apps.map(({ categories }) => groupOf(categories)).map((one) => [one.id, one]),
  );
  const order: readonly GroupId[] = [...GROUPS.map(([id]) => id), 'other'];
  return order.flatMap((id) => there.get(id) ?? []);
}
