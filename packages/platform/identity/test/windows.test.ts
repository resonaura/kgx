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
import {
  RT,
  applyFolderIcon,
  encodeDesktopIni,
  linuxDirectoryEntry,
  parseIdentity,
  prepareLegacyWindows,
  readPeResources,
  readRes,
  registerWindowsUser,
  unregisterWindowsUser,
  windowsDesktopIni,
  windowsManifest,
  windowsProgId,
  windowsRegFile,
  windowsRegistration,
  windowsUnregFile,
  type CommandRunner,
} from '../src/index.js';

const LOGO = new URL('../../../../assets/brand/kgx.png', import.meta.url);
const root = mkdtempSync(join(tmpdir(), 'kgx-windows-ext-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const tool = (path: string) => (existsSync(path) ? path : undefined);
const xmllint = tool('/usr/bin/xmllint');
const llvmCvtres = tool('/opt/homebrew/opt/llvm/bin/llvm-cvtres');

const identity = parseIdentity({
  name: 'Notes & Sketches',
  shortName: 'Notes',
  id: 'com.example.notes',
  version: '2.1.0-rc.1',
  build: 12,
  description: 'Plain notes & sketches',
  creator: 'Example Studio',
  documents: [
    { name: 'Note', extensions: ['note'], icon: 'assets/note.png' },
    { name: 'Notebook', extensions: ['notebook'], package: true },
    {
      name: 'Plain Text',
      extensions: ['txt', 'md'],
      mime: 'text/plain',
      owned: false,
    },
  ],
  folders: [{ name: 'Library', icon: 'assets/note.png' }],
});

describe('legacy Windows .res build', () => {
  it('writes a valid Win32 application manifest from kgx.json', () => {
    const xml = windowsManifest(identity);
    expect(xml).toContain('version="2.1.0.12"');
    expect(xml).toContain('name="com.example.notes"');
    expect(xml).toContain('<description>Plain notes &amp; sketches</description>');
    expect(xml).toContain('Microsoft.Windows.Common-Controls');
    expect(xml).toContain('requestedExecutionLevel level="asInvoker"');
    if (xmllint) {
      const file = join(root, 'app.manifest.xml');
      writeFileSync(file, xml);
      execFileSync(xmllint, ['--noout', file]);
    }
  });

  it(
    'builds a compiled .res and icon DLL from kgx.json for KGX_LEGACY_RES',
    { timeout: 15_000 },
    async () => {
      const dir = join(root, 'legacy-proj');
      mkdirSync(join(dir, 'assets'), { recursive: true });
      copyFileSync(LOGO, join(dir, 'assets/icon.png'));
      copyFileSync(LOGO, join(dir, 'assets/note.png'));
      writeFileSync(
        join(dir, 'kgx.json'),
        JSON.stringify({
          name: 'Notes',
          id: 'com.example.notes',
          version: '2.1.0',
          build: 12,
          creator: 'Example Studio',
          documents: [{ name: 'Note', extensions: ['note'], icon: 'assets/note.png' }],
          folders: [{ name: 'Library', icon: 'assets/note.png' }],
        }),
      );

      const build = await prepareLegacyWindows({ project: dir, fileName: 'notes-win95.exe' });
      expect(build.resource).toBe(join(dir, 'dist/notes-win95.res'));
      expect(build.files).toEqual(['notes-win95.res', 'resources/icons.dll']);
      expect([...(build.iconLibrary?.ids ?? [])]).toEqual([
        ['app', 1],
        ['document-note', 2],
        ['folder-library', 3],
      ]);

      const resources = readRes(readFileSync(build.resource));
      expect(resources.some((r) => r.type === RT.groupIcon && r.name === 1)).toBe(true);
      expect(resources.some((r) => r.type === RT.version && r.name === 1)).toBe(true);
      const manifest = resources.find((r) => r.type === RT.manifest && r.name === 1);
      expect(new TextDecoder().decode(manifest?.data)).toContain('name="com.example.notes"');

      const dllResources = readPeResources(readFileSync(join(dir, 'dist/resources/icons.dll')));
      expect(dllResources.filter((r) => r.type === RT.groupIcon).map((r) => r.name)).toEqual([
        1, 2, 3,
      ]);

      if (llvmCvtres) {
        const obj = join(dir, 'dist/notes-win95.obj');
        execFileSync(llvmCvtres, ['/MACHINE:X86', `/OUT:${obj}`, build.resource]);
        expect(existsSync(obj)).toBe(true);
      }
    },
  );
});

describe('folder icons', () => {
  it('writes CRLF desktop.ini for both Win95-XP and Vista+ with ASCII/UTF-16LE encoding', () => {
    const ascii = windowsDesktopIni({
      icon: 'C:\\Program Files\\Notes\\resources\\icons.dll',
      index: -3,
      tip: 'Notes library',
    });
    expect(ascii).toBe(
      '[.ShellClassInfo]\r\n' +
        'IconResource=C:\\Program Files\\Notes\\resources\\icons.dll,-3\r\n' +
        'IconFile=C:\\Program Files\\Notes\\resources\\icons.dll\r\n' +
        'IconIndex=-3\r\n' +
        'InfoTip=Notes library\r\n',
    );
    const asciiBytes = encodeDesktopIni(ascii);
    expect(asciiBytes[0]).toBe(0x5b); // '[' without BOM for Win95

    const unicode = windowsDesktopIni({ icon: 'C:\\Нотатки\\icons.dll', index: -3 });
    const utf16 = encodeDesktopIni(unicode);
    expect(utf16[0]).toBe(0xff);
    expect(utf16[1]).toBe(0xfe);
    expect(Buffer.from(utf16.subarray(2)).toString('utf16le')).toBe(unicode);

    expect(() => windowsDesktopIni({ icon: 'a\nb.ico' })).toThrow('line breaks');
    expect(() => windowsDesktopIni({ icon: 'a.ico', index: 1.5 })).toThrow('integer');
  });

  it('writes freedesktop .directory entries and applies folder icons per platform', async () => {
    expect(linuxDirectoryEntry('/usr/share/notes/folder.png', 'Library')).toBe(
      '[Desktop Entry]\nIcon=/usr/share/notes/folder.png\nComment=Library\n',
    );

    const winDir = join(root, 'win-folder');
    mkdirSync(winDir);
    const winCalls: [string, readonly string[]][] = [];
    const winRunner: CommandRunner = async (cmd, args) => {
      winCalls.push([cmd, args]);
    };
    const winResult = await applyFolderIcon(winDir, {
      icon: 'C:\\Notes\\icons.dll',
      index: -3,
      tip: 'Library',
      platform: 'win32',
      run: winRunner,
    });
    expect(winResult.applied).toEqual(['desktop.ini', 'attrib']);
    expect(readFileSync(join(winDir, 'desktop.ini'), 'utf8')).toContain('IconIndex=-3');
    expect(winCalls).toEqual([
      ['attrib', ['+h', '+s', join(winDir, 'desktop.ini')]],
      ['attrib', ['+r', winDir]],
    ]);

    const linuxDir = join(root, 'linux-folder');
    mkdirSync(linuxDir);
    const linuxCalls: [string, readonly string[]][] = [];
    const linuxResult = await applyFolderIcon(linuxDir, {
      icon: '/opt/notes/folder.png',
      tip: 'Library',
      platform: 'linux',
      run: async (cmd, args) => {
        linuxCalls.push([cmd, args]);
      },
    });
    expect(linuxResult.applied).toEqual(['.directory', 'gio']);
    expect(readFileSync(join(linuxDir, '.directory'), 'utf8')).toContain(
      'Icon=/opt/notes/folder.png',
    );
    expect(linuxCalls[0]?.[0]).toBe('gio');
    expect(linuxCalls[0]?.[1]).toContain('metadata::custom-icon');

    // Missing `gio` still leaves `.directory` intact without failing.
    const noGio = await applyFolderIcon(linuxDir, {
      icon: 'folder-library',
      platform: 'linux',
      run: async () => {
        const err = new Error('spawn gio ENOENT') as NodeJS.ErrnoException;
        err.code = 'ENOENT';
        throw err;
      },
    });
    expect(noGio.applied).toEqual(['.directory']);
    expect(readFileSync(join(linuxDir, '.directory'), 'utf8')).toContain('Icon=folder-library');
  });

  it.skipIf(process.platform !== 'darwin')(
    'applies a real Finder custom icon on macOS',
    async () => {
      const macDir = join(root, 'mac folder & "quotes"');
      mkdirSync(macDir);
      const iconPath = join(root, 'folder.png');
      copyFileSync(LOGO, iconPath);

      const result = await applyFolderIcon(macDir, { icon: iconPath, platform: 'darwin' });
      expect(result.applied).toEqual(['finder-icon']);
      expect(existsSync(join(macDir, 'Icon\r'))).toBe(true);
      const xattr = execFileSync('/usr/bin/xattr', ['-px', 'com.apple.FinderInfo', macDir], {
        encoding: 'utf8',
      });
      // FinderInfo byte 8 bit 0x04 is kHasCustomIcon.
      const bytes = xattr
        .trim()
        .split(/\s+/)
        .map((hex) => Number.parseInt(hex, 16));
      expect((bytes[8] ?? 0) & 0x04).toBe(0x04);

      const badIcon = join(root, 'not-an-image.png');
      writeFileSync(badIcon, 'not a png');
      await expect(
        applyFolderIcon(macDir, { icon: badIcon, platform: 'darwin' }),
      ).rejects.toThrow();
    },
  );
});

describe('Windows file associations and per-user registration', () => {
  const exe = 'C:\\Program Files\\Notes\\notes.exe';
  const iconLibrary = {
    file: 'C:\\Program Files\\Notes\\resources\\icons.dll',
    ids: new Map([
      ['app', 1],
      ['document-note', 2],
      ['folder-library', 3],
    ]),
  };

  it('builds registry entries respecting owned vs alternate types and excluding packages', () => {
    const plan = windowsRegistration(identity, { executable: exe, iconLibrary });
    expect(plan.root).toBe('HKCU');
    expect(windowsProgId(identity, identity.documents[0]!)).toBe('com.example.notes.note');

    const find = (key: string, name: string) =>
      plan.entries.find((e) => e.key === key && e.name === name)?.value;

    // App registration with AppUserModelID.
    expect(find('Software\\Classes\\Applications\\notes.exe', 'AppUserModelID')).toBe(
      'com.example.notes',
    );
    expect(find('Software\\Classes\\Applications\\notes.exe\\shell\\open\\command', '')).toBe(
      `"${exe}" "%1"`,
    );

    // Owned document type uses icons.dll,-2 and claims .note default + MIME.
    expect(find('Software\\Classes\\com.example.notes.note\\DefaultIcon', '')).toBe(
      `"${iconLibrary.file}",-2`,
    );
    expect(find('Software\\Classes\\.note', '')).toBe('com.example.notes.note');
    expect(find('Software\\Classes\\.note', 'Content Type')).toBe('application/x-notes-note');
    expect(find('Software\\Classes\\.note\\OpenWithProgids', 'com.example.notes.note')).toBe('');

    // Alternate (owned: false) document type uses app icon and NEVER overwrites .txt/.md default.
    expect(find('Software\\Classes\\com.example.notes.txt\\DefaultIcon', '')).toBe(`"${exe}",0`);
    expect(find('Software\\Classes\\.txt', '')).toBeUndefined();
    expect(find('Software\\Classes\\.md', '')).toBeUndefined();
    expect(find('Software\\Classes\\.txt\\OpenWithProgids', 'com.example.notes.txt')).toBe('');
    expect(find('Software\\Classes\\.md\\OpenWithProgids', 'com.example.notes.txt')).toBe('');

    // Package document type (.notebook) is macOS-only and excluded from Windows file associations.
    expect(plan.entries.some((e) => e.key.includes('notebook'))).toBe(false);

    // Removal deletes only app-owned keys and never wipes shared `.ext` keys.
    expect(plan.removal.deleteKeys).not.toContain('Software\\Classes\\.note');
    expect(plan.removal.deleteKeys).not.toContain('Software\\Classes\\.txt');
    expect(plan.removal.deleteKeys).toContain('Software\\Classes\\com.example.notes.note');
    expect(plan.removal.deleteKeys).toContain('Software\\Classes\\Applications\\notes.exe');
  });

  it('generates install and uninstall .reg files for HKCU or HKLM', () => {
    const install = windowsRegFile(identity, {
      executable: exe,
      scope: 'machine',
      iconLibrary,
    });
    expect(install.startsWith('Windows Registry Editor Version 5.00\r\n\r\n')).toBe(true);
    expect(install).toContain('[HKEY_LOCAL_MACHINE\\Software\\Classes\\com.example.notes.note]');
    expect(install).toContain(
      '@="\\"C:\\\\Program Files\\\\Notes\\\\resources\\\\icons.dll\\",-2"',
    );
    expect(install).toContain(
      '"com.example.notes"="Software\\\\Example Studio\\\\Notes\\\\Capabilities"',
    );

    const uninstall = windowsUnregFile(identity, { executable: exe, scope: 'user', iconLibrary });
    expect(uninstall).toContain('[-HKEY_CURRENT_USER\\Software\\Classes\\com.example.notes.note]');
    expect(uninstall).toContain(
      '[HKEY_CURRENT_USER\\Software\\Classes\\.txt\\OpenWithProgids]\r\n"com.example.notes.txt"=-',
    );
    expect(uninstall).not.toContain('[-HKEY_CURRENT_USER\\Software\\Classes\\.txt]');
  });

  it('runs reg.exe only under HKCU on explicit call and handles idempotent unregister', async () => {
    const calls: [string, readonly string[]][] = [];
    const runner: CommandRunner = async (cmd, args) => {
      calls.push([cmd, args]);
    };
    await registerWindowsUser(identity, { executable: exe, iconLibrary, run: runner });
    expect(calls.length).toBeGreaterThan(10);
    for (const [cmd, args] of calls) {
      expect(cmd).toBe('reg.exe');
      expect(args[0]).toBe('add');
      expect(args[1]?.startsWith('HKCU\\')).toBe(true);
    }

    // Unregister succeeds idempotently when keys are already gone (both delete and query fail).
    const goneCalls: readonly string[][] = [];
    await unregisterWindowsUser(identity, {
      executable: exe,
      iconLibrary,
      run: async (_cmd, args) => {
        goneCalls.push(args);
        throw new Error('missing');
      },
    });
    expect(goneCalls.some((a) => a[0] === 'delete')).toBe(true);
    expect(goneCalls.some((a) => a[0] === 'query')).toBe(true);

    // Unregister rethrows when delete fails but query shows the key still exists (e.g. access denied).
    await expect(
      unregisterWindowsUser(identity, {
        executable: exe,
        iconLibrary,
        run: async (_cmd, args) => {
          if (args[0] === 'delete') throw new Error('access denied');
        },
      }),
    ).rejects.toThrow('access denied');

    // On non-Windows without an injected runner, refuses cleanly.
    if (process.platform !== 'win32') {
      await expect(registerWindowsUser(identity, { executable: exe })).rejects.toThrow(
        'only run on Windows',
      );
    }
  });

  it('rejects quotes or control characters in paths', () => {
    expect(() => windowsRegistration(identity, { executable: 'C:\\evil"\\app.exe' })).toThrow(
      'quotes',
    );
    expect(() => windowsRegistration(identity, { executable: 'C:\\app.exe\r\n[HKEY]' })).toThrow(
      'quotes',
    );
  });
});
