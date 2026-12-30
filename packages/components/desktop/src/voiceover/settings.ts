/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../core/ports.js';
import { createValue, type Value } from '../core/value.js';

export const LEVELS = ['low', 'medium', 'high'] as const;
export type Level = (typeof LEVELS)[number];
export const PUNCTUATIONS = ['none', 'some', 'most', 'all'] as const;
export type Punctuation = (typeof PUNCTUATIONS)[number];
/**
 * Whether groups are gone through as if they were not there, told of in passing, or one thing each
 * that is entered to get to what it holds.
 */
export const GROUPINGS = ['ignore', 'speak', 'enter'] as const;
export type Grouping = (typeof GROUPINGS)[number];
export const MOUSE_WAYS = ['ignore', 'leads'] as const;
export type MouseWay = (typeof MOUSE_WAYS)[number];
export const ROTOR_KINDS = [
  'headings',
  'links',
  'controls',
  'fields',
  'images',
  'lists',
  'landmarks',
] as const;
export type RotorKind = (typeof ROTOR_KINDS)[number];

export interface Pronunciation {
  readonly id: string;
  readonly text: string;
  readonly say: string;
  /** Only in this program. */
  readonly app: string | null;
  readonly exact: boolean;
}
/** A key with Alt, and the command or the program that it stands for. */
export interface CommandKey {
  readonly id: string;
  readonly key: string;
  /** `next`, or `app:notes`. */
  readonly does: string;
}
/** What differs while one of its programs is in front. What it leaves out stays as it is. */
export interface Activity {
  readonly id: string;
  readonly name: string;
  readonly apps: readonly string[];
  readonly voice?: string;
  readonly rate?: number;
  readonly speech?: Level;
  readonly hints?: Level;
  readonly punctuation?: Punctuation;
  readonly quick?: boolean;
}

export interface VoiceOverSettings {
  readonly on: boolean;
  /** Said when it starts; its own words while this is empty. */
  readonly greeting: string;
  /** Shortcuts may turn it on and off and speak with it. */
  readonly controlled: boolean;
  readonly speech: Level;
  readonly text: Level;
  readonly news: Level;
  readonly hints: Level;
  readonly punctuation: Punctuation;
  readonly voice: string | null;
  /** These four are in percent; 50 is how the voice is by itself. */
  readonly rate: number;
  readonly pitch: number;
  readonly volume: number;
  readonly intonation: number;
  readonly muted: boolean;
  readonly pronunciations: readonly Pronunciation[];
  readonly grouping: Grouping;
  readonly mouse: MouseWay;
  /** The keyboard goes where the cursor goes. */
  readonly takesFocus: boolean;
  /** The cursor goes where the keyboard goes. */
  readonly followsFocus: boolean;
  readonly rotor: readonly RotorKind[];
  readonly live: boolean;
  readonly summary: boolean;
  readonly effects: boolean;
  readonly spatial: boolean;
  readonly output: string | null;
  readonly cursor: boolean;
  /** How large the text of the cursor is shown; 1 is not at all. */
  readonly magnify: number;
  readonly caption: boolean;
  readonly captionSize: number;
  /** In percent. */
  readonly captionClear: number;
  readonly captionAt: { readonly x: number; readonly y: number } | null;
  readonly braille: boolean;
  readonly curtain: boolean;
  readonly trackpad: boolean;
  readonly quick: boolean;
  readonly commander: boolean;
  readonly keys: readonly CommandKey[];
  /** Eight dots mark the capital letters with the lowest ones instead of a sign before them. */
  readonly dots: 6 | 8;
  readonly cells: number;
  readonly brailleText: boolean;
  readonly activities: readonly Activity[];
}

export const FIRST: VoiceOverSettings = {
  on: false,
  greeting: '',
  controlled: true,
  speech: 'high',
  text: 'medium',
  news: 'medium',
  hints: 'medium',
  punctuation: 'some',
  voice: null,
  rate: 50,
  pitch: 50,
  volume: 100,
  intonation: 50,
  muted: false,
  pronunciations: [],
  grouping: 'speak',
  mouse: 'ignore',
  takesFocus: true,
  followsFocus: true,
  rotor: ROTOR_KINDS,
  live: true,
  summary: true,
  effects: true,
  spatial: true,
  output: null,
  cursor: true,
  magnify: 1,
  caption: true,
  captionSize: 18,
  captionClear: 20,
  captionAt: null,
  braille: false,
  curtain: false,
  trackpad: false,
  quick: false,
  commander: false,
  keys: [
    { id: 'mail', key: 'm', does: 'app:mail' },
    { id: 'notes', key: 'n', does: 'app:notes' },
    { id: 'time', key: 't', does: 'time' },
  ],
  dots: 6,
  cells: 40,
  brailleText: true,
  activities: [],
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const oneOf = <T>(all: readonly T[], value: unknown): T | undefined =>
  all.find((one) => one === value);
const within = (value: unknown, least: number, most: number): number | undefined =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(most, Math.max(least, value))
    : undefined;
const word = (value: unknown): string | undefined =>
  typeof value === 'string' ? value.slice(0, 2000) : undefined;
const each = <T>(
  value: unknown,
  read: (one: Readonly<Record<string, unknown>>) => T | null,
): T[] =>
  Array.isArray(value)
    ? value
        .slice(0, 500)
        .filter(isRecord)
        .flatMap((one) => read(one) ?? [])
    : [];

function readPronunciation(one: Readonly<Record<string, unknown>>): Pronunciation | null {
  const [id, text, say] = [word(one['id']), word(one['text']), word(one['say'])];
  if (!id || text === undefined || say === undefined) return null;
  return { id, text, say, app: word(one['app']) ?? null, exact: one['exact'] === true };
}
function readKey(one: Readonly<Record<string, unknown>>): CommandKey | null {
  const [id, key, does] = [word(one['id']), word(one['key']), word(one['does'])];
  return id && key !== undefined && does ? { id, key: key.slice(0, 1).toLowerCase(), does } : null;
}
function readActivity(one: Readonly<Record<string, unknown>>): Activity | null {
  const [id, name] = [word(one['id']), word(one['name'])];
  if (!id || name === undefined) return null;
  const voice = word(one['voice']);
  const rate = within(one['rate'], 0, 100);
  const speech = oneOf(LEVELS, one['speech']);
  const hints = oneOf(LEVELS, one['hints']);
  const punctuation = oneOf(PUNCTUATIONS, one['punctuation']);
  const { apps, quick } = one;
  return {
    id,
    name,
    apps: Array.isArray(apps) ? apps.filter((app): app is string => typeof app === 'string') : [],
    ...(voice === undefined ? {} : { voice }),
    ...(rate === undefined ? {} : { rate }),
    ...(speech === undefined ? {} : { speech }),
    ...(hints === undefined ? {} : { hints }),
    ...(punctuation === undefined ? {} : { punctuation }),
    ...(typeof quick === 'boolean' ? { quick } : {}),
  };
}

/** The numbers and what they may be. */
const RANGES = {
  rate: [0, 100],
  pitch: [0, 100],
  volume: [0, 100],
  intonation: [0, 100],
  magnify: [1, 4],
  captionSize: [12, 48],
  captionClear: [0, 80],
  cells: [12, 80],
} as const;
const FLAGS = [
  'on',
  'controlled',
  'muted',
  'takesFocus',
  'followsFocus',
  'live',
  'summary',
  'effects',
  'spatial',
  'cursor',
  'caption',
  'braille',
  'curtain',
  'trackpad',
  'quick',
  'commander',
  'brailleText',
] as const;

/** What of it is right; the rest is as in the beginning. */
export function readSettings(value: unknown): VoiceOverSettings {
  if (!isRecord(value)) return FIRST;
  const flags: Partial<Record<(typeof FLAGS)[number], boolean>> = {};
  for (const name of FLAGS) {
    const flag = value[name];
    if (typeof flag === 'boolean') flags[name] = flag;
  }
  const numbers: Partial<Record<keyof typeof RANGES, number>> = {};
  for (const name of [
    'rate',
    'pitch',
    'volume',
    'intonation',
    'magnify',
    'captionSize',
    'captionClear',
    'cells',
  ] as const) {
    const [least, most] = RANGES[name];
    const number = within(value[name], least, most);
    if (number !== undefined) numbers[name] = number;
  }
  const { rotor, captionAt: at } = value;
  return {
    ...FIRST,
    ...flags,
    ...numbers,
    greeting: word(value['greeting']) ?? FIRST.greeting,
    speech: oneOf(LEVELS, value['speech']) ?? FIRST.speech,
    text: oneOf(LEVELS, value['text']) ?? FIRST.text,
    news: oneOf(LEVELS, value['news']) ?? FIRST.news,
    hints: oneOf(LEVELS, value['hints']) ?? FIRST.hints,
    punctuation: oneOf(PUNCTUATIONS, value['punctuation']) ?? FIRST.punctuation,
    grouping: oneOf(GROUPINGS, value['grouping']) ?? FIRST.grouping,
    mouse: oneOf(MOUSE_WAYS, value['mouse']) ?? FIRST.mouse,
    voice: word(value['voice']) ?? null,
    output: word(value['output']) ?? null,
    dots: value['dots'] === 8 ? 8 : 6,
    rotor: Array.isArray(rotor) ? ROTOR_KINDS.filter((kind) => rotor.includes(kind)) : FIRST.rotor,
    captionAt:
      isRecord(at) && typeof at['x'] === 'number' && typeof at['y'] === 'number'
        ? { x: at['x'], y: at['y'] }
        : null,
    pronunciations: each(value['pronunciations'], readPronunciation),
    keys: Array.isArray(value['keys']) ? each(value['keys'], readKey) : FIRST.keys,
    activities: each(value['activities'], readActivity),
  };
}

export function parseSettings(text: string | null): VoiceOverSettings {
  if (text === null) return FIRST;
  try {
    return readSettings(JSON.parse(text));
  } catch {
    // What is not readable is as if nothing were kept.
    return FIRST;
  }
}

/** Where the settings are kept. Another program may change them as well. */
export interface SettingsStore extends StorePort {
  readonly watch?: (changed: () => void) => () => void;
}

/** The settings that the reader and the program for them share. */
export class VoiceOverStore {
  private readonly value: Value<VoiceOverSettings>;
  private text: string | null;
  private readonly speakers = new Set<(text: string) => void>();

  constructor(private readonly store: SettingsStore) {
    this.text = store.load();
    this.value = createValue(parseSettings(this.text));
    store.watch?.(() => {
      const text = store.load();
      if (text === null || text === this.text) return;
      this.text = text;
      this.value.set(() => parseSettings(text));
    });
  }

  readonly state = (): VoiceOverSettings => this.value.state();
  readonly subscribe = (listener: () => void): (() => void) => this.value.subscribe(listener);

  readonly change = (change: Partial<VoiceOverSettings>): void => {
    const next = { ...this.state(), ...change };
    this.text = JSON.stringify(next);
    this.store.save(this.text);
    this.value.set(() => next);
  };

  readonly toggle = (): void => this.change({ on: !this.state().on });

  /** Lets the reader say something. False where it is off, or in another process. */
  readonly announce = (text: string): boolean => {
    if (!this.state().on || this.speakers.size === 0) return false;
    for (const speak of this.speakers) speak(text);
    return true;
  };
  readonly onAnnounce = (speak: (text: string) => void): (() => void) => {
    this.speakers.add(speak);
    return () => void this.speakers.delete(speak);
  };
}

/** The settings with what the activity of the program in front changes in them. */
export function settingsFor(settings: VoiceOverSettings, app: string | null): VoiceOverSettings {
  const activity = settings.activities.find(({ apps }) => app !== null && apps.includes(app));
  if (!activity) return settings;
  const { voice, rate, speech, hints, punctuation, quick } = activity;
  return {
    ...settings,
    ...(voice === undefined ? {} : { voice }),
    ...(rate === undefined ? {} : { rate }),
    ...(speech === undefined ? {} : { speech }),
    ...(hints === undefined ? {} : { hints }),
    ...(punctuation === undefined ? {} : { punctuation }),
    ...(quick === undefined ? {} : { quick }),
  };
}

/** A file for another computer. Whether it speaks now is not a wish that travels. */
export function exportSettings(settings: VoiceOverSettings): string {
  const { on: _on, captionAt: _at, output: _output, ...kept } = settings;
  return `${JSON.stringify({ voiceover: 1, ...kept }, null, 2)}\n`;
}
/** Null where the file is none of these. */
export function importSettings(text: string, now: VoiceOverSettings): VoiceOverSettings | null {
  let found: unknown;
  try {
    found = JSON.parse(text);
  } catch {
    // Not a file of these settings, which the caller tells the person.
    return null;
  }
  if (!isRecord(found) || found['voiceover'] !== 1) return null;
  return { ...readSettings(found), on: now.on, captionAt: now.captionAt, output: now.output };
}
