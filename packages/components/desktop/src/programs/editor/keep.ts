/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import type { EditorTab, RecentFile, TabInit } from './session-types.js';
import {
  DEFAULT_PREFERENCES,
  type Block,
  type DocumentFormat,
  type DocumentMode,
  type EditorPreferences,
  type LineEnding,
} from './model/types.js';

/** More than this is not kept: the storage of a page has little room and is written at once. */
const ROOM = 1_500_000;

/** What stays when the program ends: how the person wants it, and what they did not save. */
export interface Kept {
  readonly preferences: EditorPreferences;
  readonly recent: readonly RecentFile[];
  readonly drafts: readonly TabInit[];
}

type Unknown = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Unknown => typeof value === 'object' && value !== null;
const isText = (value: unknown): value is string => typeof value === 'string';

const MODES: readonly string[] = ['rich', 'code', 'plain'] satisfies DocumentMode[];
const FORMATS: readonly string[] = [
  'txt',
  'md',
  'rtf',
  'docx',
  'doc',
  'odt',
  'html',
  'code',
] satisfies DocumentFormat[];
const isMode = (value: unknown): value is DocumentMode => isText(value) && MODES.includes(value);
const isFormat = (value: unknown): value is DocumentFormat =>
  isText(value) && FORMATS.includes(value);

const isBlock = (value: unknown): value is Block => {
  if (!isRecord(value) || !isText(value.id)) return false;
  if (value.type === 'text') {
    return (
      isText(value.kind) &&
      Array.isArray(value.runs) &&
      value.runs.every((run) => isRecord(run) && isText(run.text) && isRecord(run.marks))
    );
  }
  return value.type === 'rule' || (value.type === 'table' && Array.isArray(value.rows));
};

function draftOf(value: unknown, { indent }: EditorPreferences): TabInit | undefined {
  if (!isRecord(value) || !isText(value.name) || !isMode(value.mode) || !isFormat(value.format)) {
    return undefined;
  }
  const { blocks } = value;
  if (!Array.isArray(blocks) || blocks.length === 0 || !blocks.every(isBlock)) return undefined;
  const eol: LineEnding = value.eol === 'crlf' ? 'crlf' : 'lf';
  return {
    name: value.name,
    ...(isText(value.path) ? { path: value.path } : {}),
    mode: value.mode,
    format: value.format,
    language: isText(value.language) ? value.language : 'plaintext',
    languageAuto: value.languageAuto === true,
    indent,
    eol,
    blocks,
    dirty: true,
  };
}

/** A value of another type than the first one has comes from another version and is left out. */
function preferencesOf(value: unknown): EditorPreferences {
  if (!isRecord(value)) return DEFAULT_PREFERENCES;
  const fit = Object.entries(DEFAULT_PREFERENCES).filter(
    ([name, first]) => typeof value[name] === typeof first && value[name] !== null,
  );
  return {
    ...DEFAULT_PREFERENCES,
    ...Object.fromEntries(fit.map(([name]) => [name, value[name]])),
  };
}

/** What was kept; null where the program starts for the first time. */
export function readKept(store: StorePort | undefined): Kept | null {
  let value: unknown;
  try {
    value = JSON.parse(store?.load() ?? 'null');
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  const preferences = preferencesOf(value.preferences);
  return {
    preferences,
    recent: (Array.isArray(value.recent) ? value.recent : []).filter(
      (file): file is RecentFile => isRecord(file) && isText(file.name) && isText(file.path),
    ),
    drafts: (Array.isArray(value.drafts) ? value.drafts : [])
      .map((draft) => draftOf(draft, preferences))
      .filter((draft) => draft !== undefined),
  };
}

/** The text of the store, and whether every text that is not saved is in it. */
export function keptText(
  preferences: EditorPreferences,
  recent: readonly RecentFile[],
  tabs: readonly EditorTab[],
): { readonly text: string; readonly whole: boolean } {
  let room = ROOM;
  const drafts: string[] = [];
  const unsaved = tabs.filter(({ dirty }) => dirty);
  for (const { name, path, mode, format, language, languageAuto, eol, writer } of unsaved) {
    const { blocks } = writer.state().draft;
    const text = JSON.stringify({
      name,
      path,
      mode,
      format,
      language,
      languageAuto,
      eol,
      blocks,
    });
    if (text.length > room) continue;
    room -= text.length;
    drafts.push(text);
  }
  const rest = JSON.stringify({ preferences, recent });
  return {
    text: `${rest.slice(0, -1)},"drafts":[${drafts.join(',')}]}`,
    whole: drafts.length === unsaved.length,
  };
}
