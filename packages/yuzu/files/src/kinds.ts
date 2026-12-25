/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const SORTS: Readonly<Record<string, string>> = {
  audio: 'audio',
  font: 'font',
  image: 'image',
  video: 'video',
};
const NAMES: Readonly<Record<string, string>> = {
  'application/json': 'JSON document',
  'application/pdf': 'PDF document',
  'application/rtf': 'Rich text document',
  'application/zip': 'ZIP archive',
  'text/calendar': 'Calendar file',
  'text/css': 'Style sheet',
  'text/csv': 'Table of values',
  'text/html': 'Web page',
  'text/javascript': 'JavaScript source',
  'text/markdown': 'Markdown document',
  'text/plain': 'Plain text document',
  'text/typescript': 'TypeScript source',
};

/** `image/png` in the words of a list. */
export function describe(type: string, name: string): string {
  const known = NAMES[type];
  if (known !== undefined) return known;
  const dot = name.lastIndexOf('.');
  const ending = dot > 0 ? name.slice(dot + 1).toUpperCase() : '';
  const sort = SORTS[type.slice(0, type.indexOf('/'))] ?? 'file';
  return ending === '' || ending.length > 8 ? 'Document' : `${ending} ${sort}`;
}
