/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  ALIGNMENTS,
  FACES,
  HIGHLIGHTS,
  INKS,
  KINDS,
  newId,
  textBlock,
  TOGGLES,
  type Block,
  type Marks,
  type Run,
} from '../text/types.js';
import { joinRuns, withMark } from '../text/runs.js';
import {
  EMPTY,
  FIRST_FOLDER,
  PREFERENCES,
  RULES,
  SORTS,
  type Attachment,
  type Folder,
  type Library,
  type Note,
  type Preferences,
  type Rule,
} from './types.js';

type Fields = Readonly<Record<string, unknown>>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;
const count = (value: unknown, or: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : or;
const flag = (value: unknown, or: boolean): boolean => (typeof value === 'boolean' ? value : or);

/** Links that a press may open. */
export const isLink = (value: string): boolean => /^(https?:\/\/|mailto:)\S+$/i.test(value);

function readMarks(value: unknown): Marks {
  if (!isFields(value)) return {};
  let marks: Marks = {};
  for (const key of TOGGLES) if (value[key] === true) marks = withMark(marks, key, true);
  const highlight = HIGHLIGHTS.find((color) => color === value.highlight);
  const link = text(value.link);
  if (highlight) marks = withMark(marks, 'highlight', highlight);
  if (link !== undefined && isLink(link)) marks = withMark(marks, 'link', link);
  const face = FACES.find((one) => one === value.face);
  const ink = INKS.find((one) => one === value.ink);
  const { scale } = value;
  if (face) marks = withMark(marks, 'face', face);
  if (ink) marks = withMark(marks, 'ink', ink);
  if (typeof scale === 'number' && scale >= 0.5 && scale <= 4)
    marks = withMark(marks, 'scale', scale);
  return marks;
}

const readRuns = (value: unknown): readonly Run[] =>
  joinRuns(
    list(value).flatMap((run): Run[] =>
      isFields(run) && typeof run.text === 'string'
        ? [{ text: run.text, marks: readMarks(run.marks) }]
        : [],
    ),
  );

function readBlock(value: unknown): readonly Block[] {
  if (!isFields(value)) return [];
  const id = text(value.id) ?? newId();
  if (value.type === 'table') {
    const rows = list(value.rows).map((row) => list(row).map((cell) => text(cell) ?? ''));
    const width = Math.max(0, ...rows.map((row) => row.length));
    if (width === 0) return [];
    return [
      {
        id,
        type: 'table',
        rows: rows.map((row) => Array.from({ length: width }, (_, at) => row[at] ?? '')),
      },
    ];
  }
  if (value.type === 'file') {
    const file = text(value.file);
    return file === undefined ? [] : [{ id, type: 'file', file, small: value.small === true }];
  }
  const kind = KINDS.find((entry) => entry === value.kind);
  if (value.type !== 'text' || !kind) return [];
  return [
    textBlock(kind, readRuns(value.runs), {
      id,
      indent: Math.max(0, Math.min(6, Math.round(count(value.indent, 0)))),
      checked: value.checked === true,
      quote: value.quote === true,
      align: ALIGNMENTS.find((entry) => entry === value.align) ?? 'left',
    }),
  ];
}

/** Takes what is good of saved blocks. There is always one to write in. */
export function readBlocks(value: unknown): readonly Block[] {
  const seen = new Set<string>();
  const blocks = list(value)
    .flatMap(readBlock)
    .map((block) => {
      const id = seen.has(block.id) ? newId() : block.id;
      seen.add(id);
      return id === block.id ? block : { ...block, id };
    });
  return blocks.length > 0 ? blocks : [textBlock('title')];
}

function readNote(value: unknown): readonly Note[] {
  if (!isFields(value)) return [];
  const id = text(value.id);
  if (id === undefined) return [];
  const created = count(value.created, 0);
  const seal = isFields(value.sealed) ? value.sealed : {};
  const from = isFields(value.source) ? value.source : {};
  const key = text(from.key);
  const tag = text(from.tag);
  const folderId = text(from.folderId);
  const [salt, iv, sealed] = [text(seal.salt), text(seal.iv), text(seal.text)];
  return [
    {
      id,
      folder: text(value.folder) ?? FIRST_FOLDER,
      created,
      edited: count(value.edited, created),
      pinned: value.pinned === true,
      ...(typeof value.deleted === 'number' ? { deleted: value.deleted } : {}),
      blocks: readBlocks(value.blocks),
      ...(salt !== undefined && iv !== undefined && sealed !== undefined
        ? { sealed: { salt, iv, text: sealed } }
        : {}),
      ...(key === undefined
        ? {}
        : {
            source: {
              key,
              edited: count(from.edited, 0),
              ...(tag === undefined ? {} : { tag }),
              ...(folderId === undefined ? {} : { folderId }),
            },
          }),
    },
  ];
}

const readRule = (value: unknown): Rule | undefined =>
  RULES.find((rule) => rule === value) ??
  (typeof value === 'string' && /^tag:\S+$/.test(value) ? `tag:${value.slice(4)}` : undefined);

function readFolder(value: unknown): readonly Folder[] {
  if (!isFields(value)) return [];
  const [id, name, rule] = [text(value.id), text(value.name), readRule(value.rule)];
  return id === undefined || name === undefined ? [] : [{ id, name, ...(rule ? { rule } : {}) }];
}

function readFile(value: unknown): readonly (readonly [string, Attachment])[] {
  if (!isFields(value)) return [];
  const [id, name, mime] = [text(value.id), text(value.name), text(value.mime)];
  const data = text(value.data);
  if (id === undefined || name === undefined || mime === undefined) return [];
  if (data === undefined || !data.startsWith('data:')) return [];
  return [[id, { id, name, mime, size: count(value.size, 0), data }]];
}

function readPreferences(value: unknown): Preferences {
  const saved = isFields(value) ? value : {};
  const or = PREFERENCES;
  return {
    sort: SORTS.find((sort) => sort === saved.sort) ?? or.sort,
    grouped: flag(saved.grouped, or.grouped),
    first: (['title', 'heading', 'body'] as const).find((kind) => kind === saved.first) ?? or.first,
    sortChecked: flag(saved.sortChecked, or.sortChecked),
    size: Math.max(10, Math.min(28, count(saved.size, or.size))),
    lightPaper: flag(saved.lightPaper, or.lightPaper),
    gallery: flag(saved.gallery, or.gallery),
    sidebar: flag(saved.sidebar, or.sidebar),
    counts: flag(saved.counts, or.counts),
    maths: flag(saved.maths, or.maths),
  };
}

/** Takes what is good of a saved library; `null` where the text is none. */
export function readLibrary(source: string): Library | null {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    // The caller keeps the text, which another version may have written, and begins a new one.
    return null;
  }
  if (!isFields(value) || !Array.isArray(value.notes)) return null;
  const folders = list(value.folders).flatMap(readFolder);
  const known = new Set(folders.filter(({ rule }) => !rule).map(({ id }) => id));
  return {
    folders: folders.some(({ id }) => id === FIRST_FOLDER)
      ? folders
      : [...EMPTY.folders, ...folders],
    // A note of a folder that is gone would be in no list but the one of all notes.
    notes: value.notes
      .flatMap(readNote)
      .map((note) => (known.has(note.folder) ? note : { ...note, folder: FIRST_FOLDER })),
    files: Object.fromEntries(
      Object.values(isFields(value.files) ? value.files : {}).flatMap(readFile),
    ),
    preferences: readPreferences(value.preferences),
  };
}
