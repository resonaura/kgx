/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** A line of a calendar file: `DTSTART;TZID=Europe/Kyiv:20261224T100000`. */
export interface Line {
  readonly name: string;
  readonly options: Readonly<Record<string, string>>;
  readonly value: string;
  /** As it stood in the file, without its folds. */
  readonly source: string;
}

export interface Component {
  readonly name: string;
  readonly lines: readonly Line[];
  readonly inside: readonly Component[];
}

/** The colon or semicolon that ends a part; one between quotes is a letter as any other. */
function readLine(source: string): Line | null {
  const parts: string[] = [];
  let quoted = false;
  let from = 0;
  let value: string | undefined;
  for (let at = 0; at < source.length; at += 1) {
    const sign = source[at];
    if (sign === '"') quoted = !quoted;
    else if (!quoted && (sign === ';' || sign === ':')) {
      parts.push(source.slice(from, at));
      from = at + 1;
      if (sign === ':') {
        value = source.slice(from);
        break;
      }
    }
  }
  const [name = '', ...options] = parts;
  if (value === undefined || !/^[\w-]+$/.test(name)) return null;
  return {
    name: name.toUpperCase(),
    options: Object.fromEntries(
      options.map((option) => {
        const at = option.indexOf('=');
        return [option.slice(0, at).toUpperCase(), option.slice(at + 1).replaceAll('"', '')];
      }),
    ),
    value,
    source,
  };
}

/** Reads the components of a file. What is broken in it is left out, and the rest stays. */
export function readComponents(text: string): readonly Component[] {
  interface Open {
    readonly name: string;
    readonly lines: Line[];
    readonly inside: Component[];
  }
  const root: Open = { name: '', lines: [], inside: [] };
  const open: Open[] = [root];
  // A long line goes on in the next one, which then begins with a space.
  for (const source of text.replaceAll(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const line = readLine(source.replace(/^\uFEFF/, ''));
    if (!line) continue;
    if (line.name === 'BEGIN') {
      open.push({ name: line.value.trim().toUpperCase(), lines: [], inside: [] });
    } else if (line.name === 'END') {
      const last = open.length > 1 ? open.pop() : undefined;
      if (last) open.at(-1)?.inside.push(last);
    } else open.at(-1)?.lines.push(line);
  }
  return root.inside;
}

const encoder = new TextEncoder();

/** Folds a line, for none may be longer than 75 bytes. */
export function fold(line: string): string {
  const parts: string[] = [];
  let part = '';
  let size = 0;
  for (const letter of line) {
    const bytes = encoder.encode(letter).length;
    if (size + bytes > 75) {
      parts.push(part);
      part = '';
      // The space at the front of the next line counts as well.
      size = 1;
    }
    part += letter;
    size += bytes;
  }
  return [...parts, part].join('\r\n ');
}

export const readText = (value: string): string =>
  value.replaceAll(/\\([\\;,nN])/g, (_, sign: string) => (/n/i.test(sign) ? '\n' : sign));
export const writeText = (text: string): string =>
  text
    .replaceAll(/[\\;,]/g, (sign) => `\\${sign}`)
    .replaceAll(/\r?\n/g, '\\n')
    .replaceAll(/\p{Cc}/gu, '');
