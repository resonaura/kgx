/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Glyph } from '../glyphs.js';

export const HUES = [
  'red',
  'rose',
  'orange',
  'amber',
  'yellow',
  'green',
  'teal',
  'cyan',
  'blue',
  'violet',
  'gray',
] as const;
export type Hue = (typeof HUES)[number];

/** What an earlier step gave, the input of the shortcut, or a value with a name. */
export interface Ref {
  readonly of: 'step' | 'variable' | 'input' | 'item' | 'index' | 'date' | 'clipboard';
  /** The step, the name of the variable, or the loop whose item it is. */
  readonly id?: string;
  /** A value inside of a dictionary: `main.temp`. */
  readonly key?: string;
}
/** What a parameter is: words with values among them. A choice is one word. */
export type Words = readonly (string | Ref)[];

/** Where a step stands in a block of several: `else` of If, `case` of a menu, and the end of any. */
export type Part = 'else' | 'case' | 'end';

export interface Step {
  readonly id: string;
  readonly action: string;
  readonly values: Readonly<Record<string, Words>>;
  /** The steps of one block have the same. The first one has no part. */
  readonly block?: string;
  readonly part?: Part;
}

export interface Shortcut {
  readonly id: string;
  readonly name: string;
  readonly glyph: Glyph;
  readonly hue: Hue;
  readonly steps: readonly Step[];
  readonly folder?: string;
  readonly created: number;
  readonly edited: number;
  readonly ran?: number;
  readonly menuBar: boolean;
  /** Offered for files in Files. */
  readonly quickAction: boolean;
  /** Offered where something is shared. */
  readonly share: boolean;
  /** Lies among the programs, to be kept in the dock. */
  readonly dock?: boolean;
  /** `alt-super-r`, as the shell writes keys. */
  readonly keys?: string;
}

export interface Folder {
  readonly id: string;
  readonly name: string;
}

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];

export type Trigger =
  | { readonly kind: 'time'; readonly at: string; readonly days: readonly Day[] }
  | { readonly kind: 'app'; readonly app: string; readonly when: 'open' | 'close' }
  | { readonly kind: 'focus'; readonly when: 'on' | 'off' }
  /** An empty name is any network. */
  | { readonly kind: 'wifi'; readonly network: string; readonly when: 'join' | 'leave' }
  | {
      readonly kind: 'battery';
      readonly when: 'below' | 'above' | 'charge';
      readonly level: number;
    }
  /** An empty name is any device. */
  | { readonly kind: 'device'; readonly device: string; readonly when: 'join' | 'leave' };
export type TriggerKind = Trigger['kind'];
export const TRIGGERS = [
  'time',
  'app',
  'focus',
  'wifi',
  'battery',
  'device',
] as const satisfies readonly TriggerKind[];

export interface Automation {
  readonly id: string;
  readonly on: boolean;
  readonly trigger: Trigger;
  readonly shortcut: string;
  /** Asks before it runs. */
  readonly ask: boolean;
}

/** How a run ended. The words are those of the runs of Haus, so that both can be told alike. */
export type RunStatus = 'completed' | 'failed' | 'cancelled';
export interface RunRecord {
  readonly shortcut: string;
  readonly at: number;
  readonly ms: number;
  readonly status: RunStatus;
  readonly by: 'person' | 'automation';
  readonly problem?: string;
}

export interface Library {
  readonly shortcuts: readonly Shortcut[];
  readonly folders: readonly Folder[];
  readonly automations: readonly Automation[];
  /** The newest first. */
  readonly runs: readonly RunRecord[];
  /** The address of a Haus hub. Its key lies with the secrets of the system. */
  readonly haus: string;
  /** Whether scripts and commands may run. Off until the person has read what that means. */
  readonly scripts: boolean;
}

export const NOTHING: Library = {
  shortcuts: [],
  folders: [],
  automations: [],
  runs: [],
  haus: '',
  scripts: false,
};
export const MOST_RUNS = 200;

let last = 0;
/** Names a thing. No two are alike, also those made in the same moment. */
export function newId(): string {
  last += 1;
  return `${Date.now().toString(36)}-${last.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
