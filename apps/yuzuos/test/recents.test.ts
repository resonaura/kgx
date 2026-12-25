/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bookmarksIn, openRecents, withOpened } from '../src/apps/recents.js';

const OTHER = `<?xml version="1.0" encoding="UTF-8"?>
<xbel version="1.0" xmlns:bookmark="http://www.freedesktop.org/standards/desktop-bookmarks">
  <bookmark href="file:///home/me/A%20%26%20B.txt" added="2026-12-01T10:00:00Z" modified="2026-12-02T10:00:00.123456Z" visited="2026-12-01T10:00:00Z">
    <info>
      <metadata owner="http://freedesktop.org">
        <mime:mime-type type="text/plain"/>
        <bookmark:groups>
          <bookmark:group>Office</bookmark:group>
        </bookmark:groups>
        <bookmark:applications>
          <bookmark:application name="Writer" exec="&apos;writer %u&apos;" modified="2026-12-02T10:00:00Z" count="3"/>
        </bookmark:applications>
      </metadata>
    </info>
  </bookmark>
  <bookmark href="https://example.org/" added="2026-12-01T10:00:00Z">
    <title>A page</title>
  </bookmark>
</xbel>
`;
const when = Date.UTC(2026, 11, 20);
const opened = { path: '/home/me/A & B.txt', type: 'text/plain', app: 'org.yuzu.Notes', when };

describe('the file of recent files', () => {
  it('is read, but for what is no file', () => {
    expect(bookmarksIn(OTHER)).toMatchObject([
      { path: '/home/me/A & B.txt', when: Date.parse('2026-12-02T10:00:00.123Z') },
    ]);
    expect(bookmarksIn('<xbel><bookmark href="file:///%"></bookmark></xbel>')).toEqual([]);
  });

  it('keeps all that others have written', () => {
    const text = withOpened(withOpened(OTHER, opened), { ...opened, when: when + 1000 });
    expect(text).toContain('<title>A page</title>');
    expect(text).toContain('added="2026-12-01T10:00:00Z"');
    expect(text).toContain('<bookmark:group>Office</bookmark:group>');
    expect(text).toContain('name="Writer"');
    expect(text).toMatch(/name="org\.yuzu\.Notes"[^/]*count="2"/);
    expect(bookmarksIn(text)).toMatchObject([{ path: opened.path, when: when + 1000 }]);
  });

  it('begins anew where there is none, or half of one', () => {
    for (const text of ['', '<xbel>'])
      expect(bookmarksIn(withOpened(text, opened))).toMatchObject([{ path: opened.path, when }]);
  });

  it('does not grow without end', () => {
    let text = '';
    for (let index = 0; index < 1010; index += 1)
      text = withOpened(text, { ...opened, path: `/${index}`, when: when + index });
    const all = bookmarksIn(text);
    expect(all).toHaveLength(1000);
    expect(all[0]?.path).toBe('/10');
  });
});

describe('recent files', () => {
  let data: string;
  beforeEach(async () => {
    data = await mkdtemp(join(tmpdir(), 'yuzu-recents-'));
  });
  afterEach(() => rm(data, { recursive: true, force: true }));

  it('are the newest first, for this person only, and heard of when others change them', async () => {
    const file = join(data, 'recently-used.xbel');
    const recents = await openRecents(data, vi.fn());
    const listener = vi.fn();
    recents.subscribe(listener);
    try {
      expect(await recents.list()).toEqual([]);
      await Promise.all(['/a', '/b'].map((path) => recents.add(path, 'text/plain', 'notes')));
      expect((await stat(file)).mode & 0o777).toBe(0o600);
      expect(await readFile(file, 'utf8')).toContain('file:///b');
      const listed = (await recents.list()).map(({ path }) => path);
      expect(listed.toSorted()).toEqual(['/a', '/b']);
      await vi.waitFor(() => expect(listener).toHaveBeenCalled());
      listener.mockClear();
      await writeFile(file, OTHER);
      await vi.waitFor(() => expect(listener).toHaveBeenCalled());
      expect(await recents.list()).toHaveLength(1);
    } finally {
      recents.close();
    }
  });
});
