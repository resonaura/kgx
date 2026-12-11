/* SPDX-License-Identifier: Apache-2.0. */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { RT, prepareDesktop, readIcnsTypes, readIco, readPeResources } from '../src/index.js';

const LOGO = new URL('../../../../assets/brand/kgx.png', import.meta.url);
const root = mkdtempSync(join(tmpdir(), 'kgx-desktop-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function project(name: string, kgx: object): string {
  const dir = join(root, name);
  mkdirSync(join(dir, 'assets'), { recursive: true });
  copyFileSync(LOGO, join(dir, 'assets/icon.png'));
  copyFileSync(LOGO, join(dir, 'assets/note.png'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '2.0.0' }));
  writeFileSync(join(dir, 'kgx.json'), JSON.stringify(kgx));
  return dir;
}

const notes = {
  name: 'Notes',
  id: 'com.example.notes',
  creator: 'Example Studio',
  documents: [
    { name: 'Note', extensions: ['note'], icon: 'assets/note.png' },
    { name: 'Notebook', extensions: ['notebook'], package: true },
  ],
  folders: [{ name: 'Library', icon: 'assets/note.png' }],
};

describe('prepareDesktop', () => {
  it('lays out a macOS app bundle around the executable', { timeout: 15_000 }, async () => {
    const dir = project('mac', notes);
    const build = await prepareDesktop({ project: dir, platform: 'darwin' });
    expect(build.executable).toBe(join(dir, 'dist/Notes.app/Contents/MacOS/notes'));
    expect(build.files.sort()).toEqual([
      'Notes.app/Contents/Info.plist',
      'Notes.app/Contents/PkgInfo',
      'Notes.app/Contents/Resources/AppIcon.icns',
      'Notes.app/Contents/Resources/document-note.icns',
      'Notes.app/Contents/Resources/folder-library.icns',
    ]);
    const plist = readFileSync(join(dir, 'dist/Notes.app/Contents/Info.plist'), 'utf8');
    expect(plist).toContain('<string>document-note.icns</string>');
    expect(plist).toContain('<key>CFBundleExecutable</key>\n  <string>notes</string>');
    expect(
      readIcnsTypes(readFileSync(join(dir, 'dist/Notes.app/Contents/Resources/AppIcon.icns'))),
    ).toContain('ic10');
    if (existsSync('/usr/bin/plutil'))
      execFileSync('/usr/bin/plutil', ['-lint', join(dir, 'dist/Notes.app/Contents/Info.plist')]);
  });

  it(
    'gives Bun the Windows icon, version resource and a resource-only icon DLL',
    { timeout: 15_000 },
    async () => {
      const dir = project('win', { ...notes, build: 9 });
      const build = await prepareDesktop({ project: dir, platform: 'win32' });
      expect(build.executable).toBe(join(dir, 'dist/notes.exe'));
      expect(build.windows).toMatchObject({
        title: 'Notes',
        publisher: 'Example Studio',
        version: '2.0.0.9',
      });
      const ico = readIco(readFileSync(build.windows?.icon ?? ''));
      expect(ico.some((entry) => entry.size === 32 && entry.depth === 4)).toBe(true);
      expect(build.files).toEqual(['resources/icons.dll']);
      expect(build.iconLibrary?.file).toBe('resources/icons.dll');
      expect([...(build.iconLibrary?.ids ?? [])]).toEqual([
        ['app', 1],
        ['document-note', 2],
        ['folder-library', 3],
      ]);
      const dll = readPeResources(readFileSync(join(dir, 'dist/resources/icons.dll')));
      expect(dll.filter((r) => r.type === RT.groupIcon).map((r) => r.name)).toEqual([1, 2, 3]);
      expect(dll.filter((r) => r.type === RT.icon)).toHaveLength(ico.length * 3);
      expect(dll.some((r) => r.type === RT.version && r.name === 1)).toBe(true);

      // An app without extra document or folder icons does not emit a DLL.
      const plain = project('win-plain', { name: 'Plain', id: 'com.example.plain' });
      const plainBuild = await prepareDesktop({ project: plain, platform: 'win32' });
      expect(plainBuild.iconLibrary).toBeUndefined();
      expect(plainBuild.files).toEqual([]);
    },
  );

  it(
    'writes a Linux install tree with launcher, icons, metainfo and MIME types',
    { timeout: 15_000 },
    async () => {
      const dir = project('linux', notes);
      const build = await prepareDesktop({ project: dir, platform: 'linux' });
      expect(build.executable).toBe(join(dir, 'dist/bin/notes'));
      for (const file of [
        'share/applications/com.example.notes.desktop',
        'share/metainfo/com.example.notes.metainfo.xml',
        'share/mime/packages/com.example.notes.xml',
        'share/icons/hicolor/512x512/apps/com.example.notes.png',
        'share/icons/hicolor/48x48/mimetypes/application-x-notes-note.png',
        'share/notes/icons/48/folder-library.png',
      ]) {
        expect(build.files, file).toContain(file);
      }
      expect(
        readFileSync(join(dir, 'dist/share/applications/com.example.notes.desktop'), 'utf8'),
      ).toContain('Exec=notes %F');
    },
  );

  it('names a missing icon file', async () => {
    const dir = project('missing', {
      ...notes,
      folders: [{ name: 'Library', icon: 'assets/gone.png' }],
    });
    await expect(prepareDesktop({ project: dir, platform: 'linux' })).rejects.toThrow(
      'icon file assets/gone.png is missing',
    );
  });
});
