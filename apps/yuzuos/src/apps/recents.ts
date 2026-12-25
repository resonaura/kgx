/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { watch } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { RecentFile, Recents } from '@kgx/yuzu-files';
import { orNothing } from '@kgx/yuzu-registry/node';

const FILE = 'recently-used.xbel';
/** So many stay when this program writes. */
const MOST = 1000;
const EMPTY = `<?xml version="1.0" encoding="UTF-8"?>
<xbel version="1.0"
      xmlns:bookmark="http://www.freedesktop.org/standards/desktop-bookmarks"
      xmlns:mime="http://www.freedesktop.org/standards/shared-mime-info"
>
</xbel>
`;
const BOOKMARK = /[ \t]*<bookmark((?:\s+[\w:.-]+="[^"]*")*)\s*>.*?<\/bookmark>\n?/gs;
const LETTERS: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const SIGNS = new Map(Object.entries(LETTERS).map(([sign, name]) => [name, sign]));
const written = (text: string): string => text.replace(/[&<>"']/g, (sign) => LETTERS[sign] ?? sign);
const read = (text: string): string =>
  text.replace(/&(?:amp|lt|gt|quot|apos);/g, (name) => SIGNS.get(name) ?? name);

interface Bookmark extends RecentFile {
  /** All of it as it stands in the file. */
  readonly text: string;
}

const attribute = (attributes: string, name: string): string | undefined => {
  const value = new RegExp(`\\s${name}="([^"]*)"`).exec(attributes)?.[1];
  return value === undefined ? undefined : read(value);
};
function pathOf(href: string | undefined): string | null {
  if (href === undefined || !URL.parse(href)?.href.startsWith('file:///')) return null;
  try {
    return fileURLToPath(href);
  } catch {
    // Half a sign such as `%2` is no path.
    return null;
  }
}

/** The files among the bookmarks of the desktop, in the order of the file. */
export function bookmarksIn(text: string): readonly Bookmark[] {
  return [...text.matchAll(BOOKMARK)].flatMap(([whole, attributes = '']): Bookmark[] => {
    const path = pathOf(attribute(attributes, 'href'));
    if (path === null) return [];
    const times = ['visited', 'modified', 'added'].map((name) =>
      Date.parse(attribute(attributes, name) ?? ''),
    );
    return [{ path, when: Math.max(0, ...times.filter(Number.isFinite)), text: whole }];
  });
}

/** The file with one more opening in it. What other programs have written stays. */
export function withOpened(
  text: string,
  { path, type, app, when }: Readonly<Record<'path' | 'type' | 'app', string>> & { when: number },
): string {
  const before = text.includes('</xbel>') ? text : EMPTY;
  const all = bookmarksIn(before);
  const same = all.find((bookmark) => bookmark.path === path);
  const now = new Date(when).toISOString();
  const name = written(app);
  const own = `<bookmark:application name="${name}"`;
  const others = [...(same?.text.matchAll(/<bookmark:application\s[^]*?\/>/g) ?? [])].map(
    ([one]) => one,
  );
  const mine = others.find((one) => one.startsWith(own));
  const count = Number(mine === undefined ? 0 : attribute(mine, 'count')) + 1;
  const added = same && attribute(same.text, 'added');
  const groups = /[ \t]*<bookmark:groups>.*?<\/bookmark:groups>\n?/s.exec(same?.text ?? '')?.[0];
  const applications = [
    ...others.filter((one) => one !== mine),
    `${own} exec="&apos;${name} %u&apos;" modified="${now}" count="${count}"/>`,
  ];
  const bookmark = `  <bookmark href="${written(pathToFileURL(path).href)}" added="${added ?? now}" modified="${now}" visited="${now}">
    <info>
      <metadata owner="http://freedesktop.org">
        <mime:mime-type type="${written(type)}"/>
${groups ?? ''}        <bookmark:applications>
${applications.map((one) => `          ${one}\n`).join('')}        </bookmark:applications>
      </metadata>
    </info>
  </bookmark>
`;
  const old = all.toSorted((a, b) => b.when - a.when).slice(MOST - 1);
  const gone = new Set([...old, ...(same ? [same] : [])].map((one) => one.text));
  const rest = before.replace(BOOKMARK, (one) => (gone.has(one) ? '' : one));
  const end = rest.lastIndexOf('</xbel>');
  return `${rest.slice(0, end)}${bookmark}${rest.slice(end)}`;
}

/** The recent files of the desktop, in the file that programs of other toolkits use as well. */
export async function openRecents(
  data: string,
  report: (message: string) => void,
): Promise<Recents & { readonly close: () => void }> {
  const file = join(data, FILE);
  const load = async (): Promise<string> => (await orNothing(readFile(file, 'utf8'))) ?? '';
  const listeners = new Set<() => void>();
  await mkdir(data, { recursive: true });
  const watcher = watch(data, (_, name) => {
    if (name === FILE) for (const listener of listeners) listener();
  });
  watcher.on('error', (error) => report(`Recents: ${String(error)}`));
  let last = Promise.resolve();
  return {
    list: async () => bookmarksIn(await load()).toSorted((a, b) => b.when - a.when),
    add: (path, type, app) => {
      const work = last.then(async () => {
        const text = withOpened(await load(), { path, type, app, when: Date.now() });
        const next = `${file}.${process.pid}.new`;
        // Which files a person opens is nobody else's business.
        await writeFile(next, text, { mode: 0o600 });
        await rename(next, file);
      });
      last = work.catch(() => undefined);
      return work;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    close: () => watcher.close(),
  };
}
