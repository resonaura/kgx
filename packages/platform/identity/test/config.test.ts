/* SPDX-License-Identifier: Apache-2.0. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { IdentityError, parseIdentity, readIconSources, readIdentity } from '../src/index.js';

const problems = (json: unknown, defaults = {}) => {
  try {
    parseIdentity(json, defaults);
    return [];
  } catch (error) {
    if (error instanceof IdentityError) return error.problems;
    throw error;
  }
};

describe('parseIdentity', () => {
  it('fills defaults from package.json and the creator', () => {
    const identity = parseIdentity(
      { name: 'Notes', id: 'com.example.notes' },
      { version: '2.1.0', description: 'Plain notes', author: 'Ada Lovelace <ada@example.com>' },
    );
    expect(identity).toMatchObject({
      name: 'Notes',
      shortName: 'Notes',
      version: '2.1.0',
      build: 1,
      description: 'Plain notes',
      creator: 'Ada Lovelace',
      copyright: `Copyright © ${new Date().getFullYear()} Ada Lovelace`,
      icon: {
        png: expect.stringMatching(/[\\/]assets[\\/]brand[\\/]kgx\.png$/),
        ico: expect.stringMatching(/[\\/]assets[\\/]brand[\\/]kgx\.ico$/),
        icns: expect.stringMatching(/[\\/]assets[\\/]brand[\\/]kgx\.icns$/),
      },
      documents: [],
      folders: [],
    });
  });

  it('derives document MIME types and UTIs from the app id', () => {
    const { documents } = parseIdentity({
      name: 'Notes',
      id: 'com.example.notes',
      documents: [
        { name: 'Note', extensions: ['.Note', 'txtn'] },
        { name: 'Library', extensions: ['notelib'], package: true },
      ],
    });
    expect(documents[0]).toEqual({
      name: 'Note',
      extensions: ['note', 'txtn'],
      mime: 'application/x-notes-note',
      uti: 'com.example.notes.note',
      role: 'editor',
      package: false,
      owned: true,
    });
    expect(documents[1]?.package).toBe(true);
  });

  it('reports every problem at once', () => {
    expect(
      problems({
        id: 'notes',
        version: 'one',
        build: 0,
        homepage: 'example.com',
        category: 'toys',
        colour: 'red',
        documents: [{ extensions: [] }, 'x'],
        folders: [{ name: 'Library' }],
      }),
    ).toEqual([
      'unknown field "colour"',
      'name is required',
      'id "notes" must be reverse DNS such as com.example.app',
      'version "one" must look like 1.2.3',
      'build must be a whole number from 1',
      'homepage must be an http(s) URL',
      'category "toys" is not known',
      'documents[0].name is required',
      'documents[0].extensions must list file extensions such as ["myapp"]',
      'documents[1] must be an object',
      'folders[0].icon is required',
    ]);
    expect(problems({ name: 'A', id: 'a.b', version: '1.70000.0' })).toEqual([
      'version "1.70000.0" has a part above 65535, which Windows cannot store',
    ]);
    expect(problems({ name: 'A', id: 'a.b', splash: [] })).toEqual(['unknown field "splash"']);
  });
});

describe('reading a project', () => {
  it('reads kgx.json and its icon files, and names a missing file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kgx-identity-'));
    try {
      await expect(readIdentity(dir)).rejects.toThrow('kgx.json is missing');
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '3.0.0' }));
      writeFileSync(
        join(dir, 'kgx.json'),
        JSON.stringify({
          name: 'Notes',
          id: 'com.example.notes',
          icon: { png: 'a.png', ico: 'b.ico' },
        }),
      );
      const identity = await readIdentity(dir);
      expect(identity.version).toBe('3.0.0');
      writeFileSync(join(dir, 'a.png'), 'png');
      await expect(readIconSources(dir, identity)).rejects.toThrow('icon file b.ico is missing');
      writeFileSync(join(dir, 'b.ico'), 'ico');
      const sources = await readIconSources(dir, identity);
      expect(new TextDecoder().decode(sources.ico)).toBe('ico');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
