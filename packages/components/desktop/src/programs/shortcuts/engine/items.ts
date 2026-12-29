/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mimeOf } from '../../media/types.js';

export type Json = string | number | boolean | null | readonly Json[] | JsonFields;
export interface JsonFields {
  readonly [key: string]: Json;
}

export interface Doc {
  readonly type: 'file';
  readonly name: string;
  readonly mime: string;
  readonly bytes: Uint8Array;
  readonly path?: string;
}
export interface Moment {
  readonly type: 'date';
  readonly at: number;
}
export interface Dictionary {
  readonly type: 'dictionary';
  readonly fields: JsonFields;
}
export type Item = string | number | boolean | Doc | Moment | Dictionary;
/** What a step gives and takes: none, one or several things. */
export type Content = readonly Item[];

export const fileOf = (name: string, bytes: Uint8Array, path?: string): Doc => ({
  type: 'file',
  name,
  mime: mimeOf(name),
  bytes,
  ...(path === undefined ? {} : { path }),
});

const isFields = (value: Json): value is JsonFields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isList = (value: Json): value is readonly Json[] => Array.isArray(value);

/** A list becomes several things, and nothing becomes none. */
export function contentOf(value: Json): Content {
  if (value === null) return [];
  if (isList(value)) return value.flatMap(contentOf);
  return [isFields(value) ? { type: 'dictionary', fields: value } : value];
}

/** Reads a text of JSON; null where it is none. */
export function readJson(text: string): { readonly value: Json } | null {
  try {
    const value: Json = JSON.parse(text);
    return { value };
  } catch {
    // Whoever asked says so in the words of what it wanted.
    return null;
  }
}

const TEXTUAL = /^text\/|json|xml|javascript|yaml|csv/;
export const isTextual = ({ mime, name }: Doc): boolean =>
  TEXTUAL.test(mime) || /\.(txt|md|json|csv|html?|xml|ya?ml|js|ts|css|log|sh)$/i.test(name);

const wordsOf = (locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

export function textOf(item: Item, locale = 'en-US'): string {
  if (typeof item === 'string') return item;
  if (typeof item === 'number' || typeof item === 'boolean') return String(item);
  switch (item.type) {
    case 'date':
      return wordsOf(locale).format(item.at);
    case 'dictionary':
      return JSON.stringify(item.fields, null, 2);
    case 'file':
      return isTextual(item) ? new TextDecoder().decode(item.bytes) : item.name;
    default:
      return '';
  }
}
export const joined = (content: Content, locale?: string, between = '\n'): string =>
  content.map((item) => textOf(item, locale)).join(between);

/** Reads a number as people write them: `1 234,5`, `12%`. */
export function numberOf(content: Content): number | null {
  const [item] = content;
  if (item === undefined) return null;
  if (typeof item === 'number') return item;
  if (typeof item === 'boolean') return item ? 1 : 0;
  if (typeof item === 'object' && item.type === 'date') return item.at;
  let text = textOf(item)
    .trim()
    .replaceAll(/[\s\u00a0\u202f'’]/g, '');
  // The last of both signs parts the fraction; one alone does so unless it groups by thousands.
  if (text.includes(',') && text.includes('.'))
    text =
      text.lastIndexOf(',') > text.lastIndexOf('.')
        ? text.replaceAll('.', '').replace(',', '.')
        : text.replaceAll(',', '');
  else if (/^[-+]?\d{1,3}(,\d{3})+$/.test(text) && text.split(',').length > 2)
    text = text.replaceAll(',', '');
  else text = text.replace(',', '.');
  const [found] = /^[-+−]?\d*\.?\d+(e[-+]?\d+)?/i.exec(text) ?? [];
  if (found === undefined) return null;
  const value = Number(found.replace('−', '-'));
  return Number.isFinite(value) ? value : null;
}

/** Everything as files; a text is one too. */
export function filesOf(content: Content): readonly Doc[] {
  const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
  return content.map((item) => {
    if (typeof item === 'object' && item.type === 'file') return item;
    const json = typeof item === 'object' && item.type === 'dictionary';
    return fileOf(json ? 'Dictionary.json' : 'Text.txt', bytes(textOf(item)));
  });
}

export function fieldsOf(content: Content): JsonFields | null {
  const [item] = content;
  if (item === undefined) return null;
  if (typeof item === 'object' && item.type === 'dictionary') return item.fields;
  const read = readJson(textOf(item));
  return read && isFields(read.value) ? read.value : null;
}

/** The value at `list.2.name`; a list counts from one, as people do. */
export function valueAt(content: Content, path: string): Content {
  const [item] = content;
  if (item === undefined) return [];
  const read =
    typeof item === 'object' && item.type === 'dictionary'
      ? { value: item.fields }
      : readJson(textOf(item));
  if (!read) return [];
  let value: Json = read.value;
  for (const key of path.split('.').filter(Boolean)) {
    if (isList(value)) value = value[Number(key) - 1] ?? null;
    else if (isFields(value) && Object.hasOwn(value, key)) value = value[key] ?? null;
    else return [];
  }
  return contentOf(value);
}

/** What can go to another process. A file goes as its name, for nothing there wants its bytes. */
export const jsonOf = (content: Content): Json => {
  const all = content.map((item): Json => {
    if (typeof item !== 'object') return item;
    if (item.type === 'dictionary') return item.fields;
    if (item.type === 'date') return new Date(item.at).toISOString();
    return isTextual(item) ? textOf(item) : item.name;
  });
  return all.length === 1 ? (all[0] ?? null) : all;
};
