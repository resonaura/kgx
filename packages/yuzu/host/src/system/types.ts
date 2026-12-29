/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const KINDS: Readonly<Record<string, readonly string[]>> = {
  'application/json': ['json'],
  'application/msword': ['doc'],
  'application/pdf': ['pdf'],
  'application/rtf': ['rtf'],
  'application/toml': ['toml'],
  'application/vnd.oasis.opendocument.text': ['odt'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'application/x-raw-disk-image': ['img', 'iso'],
  'application/xml': ['xml'],
  'application/yaml': ['yaml', 'yml'],
  'application/zip': ['zip'],
  'audio/flac': ['flac'],
  'audio/mp4': ['m4a'],
  'audio/mpeg': ['mp3'],
  'audio/ogg': ['ogg', 'oga', 'opus'],
  'audio/wav': ['wav'],
  'image/avif': ['avif'],
  'image/gif': ['gif'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/svg+xml': ['svg'],
  'image/webp': ['webp'],
  'text/calendar': ['ics'],
  'text/css': ['css'],
  'text/csv': ['csv'],
  'text/html': ['html', 'htm'],
  'text/javascript': ['js', 'mjs'],
  'text/markdown': ['md', 'markdown'],
  'text/plain': ['txt', 'text', 'log'],
  'text/typescript': ['ts', 'tsx'],
  'text/x-csrc': ['c', 'h'],
  'text/x-c++src': ['cpp', 'hpp', 'cc'],
  'text/x-go': ['go'],
  'text/x-java': ['java'],
  'text/x-lua': ['lua'],
  'text/x-python': ['py'],
  'text/x-ruby': ['rb'],
  'text/x-rust': ['rs'],
  'text/x-shellscript': ['sh', 'bash', 'zsh'],
  'text/x-sql': ['sql'],
  'text/x-swift': ['swift'],
  'video/mp4': ['mp4', 'm4v'],
  'video/quicktime': ['mov'],
  'video/webm': ['webm'],
};
const BY_ENDING = new Map(
  Object.entries(KINDS).flatMap(([kind, endings]) => endings.map((ending) => [ending, kind])),
);

export function kindOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  const ending = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  return BY_ENDING.get(ending) ?? 'application/octet-stream';
}

/** Whether `pattern`, such as `image/*`, takes files of `kind`. */
export const takes = (pattern: string, kind: string): boolean =>
  pattern === kind ||
  pattern === '*/*' ||
  (pattern.endsWith('/*') && kind.startsWith(pattern.slice(0, -1)));
