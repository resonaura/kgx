/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What a `.desktop` file says of a program, for the parts that a shell needs. */
export interface DesktopEntry {
  readonly id: string;
  readonly name: string;
  readonly keywords: readonly string[];
  readonly categories: readonly string[];
  /** The kinds of files it opens. */
  readonly types: readonly string[];
  readonly exec: string;
  readonly icon?: string;
  readonly folder?: string;
  readonly terminal: boolean;
  /** The class of its X11 windows, or the `app_id`, where that is not the name of the file. */
  readonly windowClass?: string;
  readonly path: string;
  /** Its name in Flatpak, where it came that way. */
  readonly flatpak?: string;
}

type Group = ReadonlyMap<string, string>;

const ESCAPES: Readonly<Record<string, string>> = {
  s: ' ',
  n: '\n',
  t: '\t',
  r: '\r',
  '\\': '\\',
};

function mainGroup(text: string): Group {
  const group = new Map<string, string>();
  let inside = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('[')) {
      if (inside) break;
      inside = line.trim() === '[Desktop Entry]';
    } else if (inside && !line.startsWith('#')) {
      const at = line.indexOf('=');
      if (at > 0) group.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
    }
  }
  return group;
}

const unescape = (text: string): string =>
  text.replace(/\\(.)/g, (whole, letter: string) => ESCAPES[letter] ?? whole);

const listOf = (text: string | undefined): readonly string[] =>
  (text ?? '')
    .split(/(?<!\\);/)
    .map((part) => unescape(part.replaceAll('\\;', ';')).trim())
    .filter(Boolean);

/** `uk_UA.UTF-8@latin` asks for `uk_UA@latin`, `uk_UA`, `uk@latin` and `uk`, in this order. */
export function localeKeys(locale: string): readonly string[] {
  const match = /^([a-z]+)(_[A-Z]+)?(?:\.[^@]*)?(@.+)?$/.exec(locale);
  if (!match) return [];
  const [, language = '', country = '', modifier = ''] = match;
  const keys = [language + country + modifier, language + country, language + modifier, language];
  return [...new Set(keys)];
}

/** `null` for what is no program, or is hidden from the menus of this desktop. */
export function parseEntry(
  text: string,
  id: string,
  { path, locale = '', desktop = 'YuzuOS' }: { path: string; locale?: string; desktop?: string },
): DesktopEntry | null {
  const group = mainGroup(text);
  const local = (key: string): string | undefined => {
    for (const name of localeKeys(locale)) {
      const value = group.get(`${key}[${name}]`);
      if (value) return value;
    }
    return group.get(key);
  };
  const name = local('Name');
  const exec = group.get('Exec');
  const only = listOf(group.get('OnlyShowIn'));
  if (
    group.get('Type') !== 'Application' ||
    !name ||
    !exec ||
    group.get('Hidden') === 'true' ||
    group.get('NoDisplay') === 'true' ||
    (only.length > 0 && !only.includes(desktop)) ||
    listOf(group.get('NotShowIn')).includes(desktop)
  ) {
    return null;
  }
  const generic = local('GenericName');
  const icon = local('Icon');
  const folder = group.get('Path');
  const windowClass = group.get('StartupWMClass');
  const flatpak = group.get('X-Flatpak');
  return {
    id,
    name: unescape(name),
    keywords: [...(generic ? [unescape(generic)] : []), ...listOf(local('Keywords'))],
    categories: listOf(group.get('Categories')),
    types: listOf(group.get('MimeType')),
    exec: unescape(exec),
    ...(icon ? { icon: unescape(icon) } : {}),
    ...(folder ? { folder: unescape(folder) } : {}),
    terminal: group.get('Terminal') === 'true',
    ...(windowClass ? { windowClass: unescape(windowClass) } : {}),
    path,
    ...(flatpak ? { flatpak } : {}),
  };
}

/** Splits a command line by the rules of the specification. No shell sees it. */
function wordsOf(exec: string): readonly { readonly text: string; readonly quoted: boolean }[] {
  const words: { text: string; quoted: boolean }[] = [];
  let text: string | undefined;
  let marked = false;
  let quoted = false;
  const add = (part: string): void => void (text = (text ?? '') + part);
  for (let at = 0; at < exec.length; at += 1) {
    const letter = exec[at] ?? '';
    if (letter === '"') {
      quoted = !quoted;
      marked = true;
      add('');
    } else if (quoted && letter === '\\' && /["`$\\]/.test(exec[at + 1] ?? '')) {
      at += 1;
      add(exec[at] ?? '');
    } else if (!quoted && /\s/.test(letter)) {
      if (text !== undefined) words.push({ text, quoted: marked });
      text = undefined;
      marked = false;
    } else {
      add(letter);
    }
  }
  if (quoted) throw new SyntaxError('A quote in the command line does not end.');
  if (text !== undefined) words.push({ text, quoted: marked });
  return words;
}

/** The program and its arguments, with the field codes filled in. */
export function commandOf(entry: DesktopEntry, files: readonly string[] = []): readonly string[] {
  const urls = files.map((file) =>
    /^[a-z][a-z+.-]*:/.test(file) ? file : `file://${encodeURI(file)}`,
  );
  return wordsOf(entry.exec).flatMap(({ text, quoted }): readonly string[] => {
    if (!quoted) {
      if (text === '%F') return files;
      if (text === '%U') return urls;
      if (text === '%f') return files.slice(0, 1);
      if (text === '%u') return urls.slice(0, 1);
      if (text === '%i') return entry.icon ? ['--icon', entry.icon] : [];
    }
    const codes: Readonly<Record<string, string>> = {
      '%': '%',
      c: entry.name,
      k: entry.path,
      f: files[0] ?? '',
      u: urls[0] ?? '',
    };
    return [text.replace(/%(.)/g, (_, code: string) => codes[code] ?? '')];
  });
}

/** A program without a window of its own, in the terminal that the person set or in ours. */
export const inTerminal = (
  { TERMINAL }: { readonly TERMINAL?: string | undefined },
  words: readonly string[],
): readonly string[] =>
  TERMINAL ? [TERMINAL, '-e', ...words] : ['yuzuos-program', 'terminal', '--', ...words];
