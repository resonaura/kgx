/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/i18n.js';
import { phrase, type Said } from '../../locale/phrase.js';

/** What a report has, in the order in which it is read. */
export const GROUPS = {
  hardware: [
    'overview',
    'audio',
    'bluetooth',
    'camera',
    'diagnostics',
    'graphics',
    'memory',
    'storage',
    'pci',
    'power',
    'printers',
    'thunderbolt',
    'usb',
  ],
  network: ['network', 'firewall', 'locations', 'volumes', 'wifi'],
  software: [
    'software',
    'accessibility',
    'applications',
    'developer',
    'extensions',
    'fonts',
    'frameworks',
    'installations',
    'logs',
    'panes',
    'startup',
  ],
} as const;
export type GroupId = keyof typeof GROUPS;
export type SectionId = (typeof GROUPS)[GroupId][number];
export const GROUP_IDS = ['hardware', 'network', 'software'] as const satisfies readonly GroupId[];
export const SECTIONS: readonly SectionId[] = GROUP_IDS.flatMap((group) => [...GROUPS[group]]);

/** Words, an amount of memory, or a moment: each language writes the latter two in its own way. */
export type Value = Said | { readonly bytes: number } | { readonly date: number };

/** Something that is known, or several things that belong together under one name. */
export interface Fact {
  /** A plain text is what a device calls it itself. */
  readonly label: Said;
  readonly value?: Value;
  readonly facts?: readonly Fact[];
}

export interface Column {
  readonly id: string;
  readonly label: Message;
  readonly width: number;
}

export interface InfoItem {
  readonly id: string;
  readonly name: Said;
  readonly cells?: Readonly<Record<string, Value>>;
  /** How deep it stands under the one before it, as a device behind a hub. */
  readonly depth?: number;
  readonly facts: readonly Fact[];
}

export interface InfoTable {
  /** Beside the name, which is always there. */
  readonly columns?: readonly Column[];
  readonly items: readonly InfoItem[];
  /** Why there is nothing, or not all. */
  readonly note?: Said;
}

export interface SystemInfoPort {
  readonly read: (section: SectionId) => Promise<InfoTable>;
}

type Told = Value | number | boolean | null | undefined;
/** As the thing is called in every language. Nothing for what is not known: a report does not guess. */
export function own(label: Said, value: Told): Fact[] {
  if (value === null || value === undefined || value === '') return [];
  const told =
    typeof value === 'boolean'
      ? phrase(value ? 'Yes' : 'No')
      : typeof value === 'number'
        ? String(value)
        : value;
  return [{ label, value: told }];
}
export const fact = (label: Message, value: Told): Fact[] => own(phrase(label), value);
export const group = (label: Said, facts: readonly Fact[]): Fact[] =>
  facts.length > 0 ? [{ label, facts }] : [];
export const bytes = (value: number | null | undefined): Value | undefined =>
  value === null || value === undefined || !Number.isFinite(value) ? undefined : { bytes: value };
export const date = (value: number | null | undefined): Value | undefined =>
  value === null || value === undefined || !(value > 0) ? undefined : { date: value };

/** A section that is one thing and no list. */
export const single = (name: Said, facts: readonly Fact[]): InfoTable => ({
  items: facts.length > 0 ? [{ id: 'all', name, facts }] : [],
});
export const NOT_TOLD: InfoTable = {
  items: [],
  note: phrase('A browser does not tell this to a page.'),
};
export const NOTHING_FOUND: InfoTable = {
  items: [],
  note: phrase('No information was found.'),
};

export const isSection = (id: string): id is SectionId => SECTIONS.some((one) => one === id);

/** What this system calls its own version. */
export const SYSTEM_VERSION = '0.1.0-alpha.0';
