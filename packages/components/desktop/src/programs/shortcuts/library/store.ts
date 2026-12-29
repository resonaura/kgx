/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { keepText, type Kept } from '../../keep/kept.js';
import { isGlyph } from '../glyphs.js';
import {
  DAYS,
  HUES,
  MOST_RUNS,
  NOTHING,
  type Automation,
  type Folder,
  type Library,
  type Ref,
  type RunRecord,
  type Shortcut,
  type Step,
  type Trigger,
  type Words,
} from './types.js';

export type ShortcutsStore = Kept<Library>;
type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const count = (value: unknown, or = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : or;
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

const REFS = ['step', 'variable', 'input', 'item', 'index', 'date', 'clipboard'] as const;
function readWord(value: unknown): readonly (string | Ref)[] {
  if (typeof value === 'string') return [value];
  const told = fields(value);
  const of = REFS.find((one) => one === told.of);
  if (!of) return [];
  const [id, key] = [text(told.id), text(told.key)];
  return [{ of, ...(id === '' ? {} : { id }), ...(key === '' ? {} : { key }) }];
}
const readWords = (value: unknown): Words => list(value).flatMap(readWord);

function readStep(value: unknown): readonly Step[] {
  const told = fields(value);
  const [id, action, block] = [text(told.id), text(told.action), text(told.block)];
  if (id === '' || action === '') return [];
  const part = (['else', 'case', 'end'] as const).find((one) => one === told.part);
  return [
    {
      id,
      action,
      values: Object.fromEntries(
        Object.entries(fields(told.values)).map(([name, words]) => [name, readWords(words)]),
      ),
      ...(block === '' ? {} : { block }),
      ...(part && block !== '' ? { part } : {}),
    },
  ];
}

/** Takes one shortcut, also out of a file that somebody else has written. */
export function readShortcut(value: unknown): Shortcut | null {
  const told = fields(value);
  const [id, name, folder, keys] = [
    text(told.id),
    text(told.name),
    text(told.folder),
    text(told.keys),
  ];
  if (id === '' || !Array.isArray(told.steps)) return null;
  const created = count(told.created);
  return {
    id,
    name: name.slice(0, 200),
    glyph: isGlyph(told.glyph) ? told.glyph : 'spark',
    hue: HUES.find((one) => one === told.hue) ?? 'blue',
    steps: told.steps.flatMap(readStep),
    created,
    edited: count(told.edited, created),
    ...(told.ran === undefined ? {} : { ran: count(told.ran) }),
    menuBar: told.menuBar === true,
    quickAction: told.quickAction === true,
    share: told.share === true,
    ...(told.dock === true ? { dock: true } : {}),
    ...(folder === '' ? {} : { folder }),
    ...(keys === '' ? {} : { keys }),
  };
}

function readTrigger(value: unknown): Trigger | null {
  const told = fields(value);
  const pick = <One extends string>(all: readonly [One, ...One[]]): One =>
    all.find((one) => one === told.when) ?? all[0];
  switch (told.kind) {
    case 'time':
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(text(told.at))
        ? {
            kind: 'time',
            at: text(told.at),
            days: DAYS.filter((day) => list(told.days).includes(day)),
          }
        : null;
    case 'app':
      return text(told.app) === ''
        ? null
        : { kind: 'app', app: text(told.app), when: pick(['open', 'close']) };
    case 'focus':
      return { kind: 'focus', when: pick(['on', 'off']) };
    case 'wifi':
      return { kind: 'wifi', network: text(told.network), when: pick(['join', 'leave']) };
    case 'battery':
      return {
        kind: 'battery',
        when: pick(['below', 'above', 'charge']),
        level: Math.max(1, Math.min(100, count(told.level, 20))),
      };
    case 'device':
      return { kind: 'device', device: text(told.device), when: pick(['join', 'leave']) };
    default:
      return null;
  }
}

function readAutomation(value: unknown): readonly Automation[] {
  const told = fields(value);
  const trigger = readTrigger(told.trigger);
  if (!trigger || text(told.id) === '') return [];
  return [
    {
      id: text(told.id),
      on: told.on === true,
      trigger,
      shortcut: text(told.shortcut),
      ask: told.ask !== false,
    },
  ];
}

function readRun(value: unknown): readonly RunRecord[] {
  const told = fields(value);
  const status = (['completed', 'failed', 'cancelled'] as const).find((one) => one === told.status);
  if (!status) return [];
  return [
    {
      shortcut: text(told.shortcut),
      at: count(told.at),
      ms: count(told.ms),
      status,
      by: told.by === 'automation' ? 'automation' : 'person',
      ...(text(told.problem) === '' ? {} : { problem: text(told.problem) }),
    },
  ];
}

const once = <One extends { readonly id: string }>(all: readonly One[]): readonly One[] => [
  ...new Map(all.map((one) => [one.id, one])).values(),
];

/** Takes what is good of a saved library; null where the text is none. */
export function readShortcuts(source: string): Library | null {
  let saved: Fields;
  try {
    saved = fields(JSON.parse(source));
  } catch {
    // The caller keeps the text, which another version may have written.
    return null;
  }
  if (!Array.isArray(saved.shortcuts)) return null;
  const folders = list(saved.folders).flatMap((value): readonly Folder[] => {
    const { id, name } = fields(value);
    return text(id) === '' ? [] : [{ id: text(id), name: text(name) }];
  });
  return {
    shortcuts: once(saved.shortcuts.flatMap((value) => readShortcut(value) ?? [])),
    folders: once(folders),
    automations: once(list(saved.automations).flatMap(readAutomation)),
    runs: list(saved.runs).flatMap(readRun).slice(0, MOST_RUNS),
    haus: text(saved.haus),
    scripts: saved.scripts === true,
  };
}

export const openShortcuts = (
  port: StorePort,
  first: () => Library = () => NOTHING,
): ShortcutsStore =>
  keepText(port, {
    read: readShortcuts,
    write: (library) => JSON.stringify(library),
    first,
    empty: NOTHING,
    unread: 'The saved shortcuts cannot be read. They are left alone, and new ones are not kept.',
  });
