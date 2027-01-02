/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FsError } from '../src/port/fs.js';
import {
  createFsSandbox,
  LocalFiles,
  parseDarwinMounts,
  SandboxedFiles,
  toHostPath,
  toPosixPath,
} from '../src/local/index.js';

const temps: string[] = [];

afterEach(async () => {
  for (const dir of temps.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

describe('cross-platform path bridge & mount parsers', () => {
  it('round-trips Windows drive paths and POSIX paths cleanly', () => {
    expect(toPosixPath('C:\\Users\\Alice\\Documents', 'win32')).toBe('/C:/Users/Alice/Documents');
    expect(toHostPath('/C:/Users/Alice/Documents', 'win32')).toBe('C:\\Users\\Alice\\Documents');
    expect(toHostPath('/C:', 'win32')).toBe('C:\\');
    expect(toPosixPath('/Users/resonaura/YuzuOS', 'darwin')).toBe('/Users/resonaura/YuzuOS');
    expect(toHostPath('/Users/resonaura/YuzuOS', 'darwin')).toBe('/Users/resonaura/YuzuOS');
  });

  it('parses macOS mount output with APFS and read-only flags', () => {
    const parsed = parseDarwinMounts(
      [
        '/dev/disk3s1 on / (apfs, sealed, local, read-only, journaled)',
        '/dev/disk4s2 on /Volumes/Backup SSD (exfat, local, nodev, nosuid, noowners)',
        '/dev/disk5s1 on /Volumes/Archive (apfs, local, read-only)',
      ].join('\n'),
    );
    expect(parsed).toEqual([
      { path: '/', type: 'apfs', source: '/dev/disk3s1', readOnly: true },
      { path: '/Volumes/Backup SSD', type: 'exfat', source: '/dev/disk4s2', readOnly: false },
      { path: '/Volumes/Archive', type: 'apfs', source: '/dev/disk5s1', readOnly: true },
    ]);
  });
});

describe('SandboxedFiles (read-only host outside YuzuOS by default)', () => {
  it('allows full file operations inside sandbox while keeping host paths read-only', async () => {
    const base = await makeTempDir('yuzu-sandbox-');
    const sandboxRoot = join(base, 'yuzuos');
    const hostOutside = join(base, 'host-outside');
    const hostSiblingEvil = join(base, 'yuzuos-evil');
    await Promise.all([
      mkdir(join(sandboxRoot, 'Documents'), { recursive: true }),
      mkdir(hostOutside, { recursive: true }),
      mkdir(hostSiblingEvil, { recursive: true }),
    ]);
    const hostFile = join(hostOutside, 'notes.txt');
    await writeFile(hostFile, 'host secret content\n', 'utf8');

    const local = new LocalFiles({ home: sandboxRoot, data: join(sandboxRoot, '.local/share') });
    const sandbox = createFsSandbox({ root: sandboxRoot });
    const fs = new SandboxedFiles(local, sandbox);

    try {
      // Enabled by default.
      expect(sandbox.state().enabled).toBe(true);

      // Inside sandbox: write, mkdir, copy, move, tag, trash, restore, compress/extract all work.
      const created = await fs.write(join(sandboxRoot, 'Documents', 'hello.txt'), 'world');
      expect(created.protected).toBe(false);
      expect(await fs.readText(created.path)).toBe('world');

      await fs.makeFolder(join(sandboxRoot, 'Documents', 'Sub'));
      const moved = await fs.move(created.path, join(sandboxRoot, 'Documents', 'Sub', 'hello.txt'));
      expect(await fs.readText(moved.path)).toBe('world');

      const tagged = await fs.setTags(moved.path, ['Work']);
      expect(tagged.tags).toEqual(['Work']);

      const trashed = await fs.trash(moved.path);
      expect((await fs.trashed()).some((t) => t.id === trashed.id)).toBe(true);
      const restored = await fs.restore(trashed.id);
      expect(await fs.readText(restored.path)).toBe('world');

      // Outside sandbox: readable & marked protected: true.
      const hostStat = await fs.stat(hostFile);
      expect(hostStat?.protected).toBe(true);
      expect(await fs.readText(hostFile)).toBe('host secret content\n');
      const hostList = await fs.list(hostOutside);
      expect(hostList[0]?.protected).toBe(true);

      // Copying FROM read-only host INTO sandbox succeeds!
      const copiedIn = await fs.copy(hostFile, join(sandboxRoot, 'Documents', 'imported.txt'));
      expect(copiedIn.protected).toBe(false);
      expect(await fs.readText(copiedIn.path)).toBe('host secret content\n');

      // Mutating outside sandbox (including prefix-collision sibling `yuzuos-evil`) fails with 'protected'.
      for (const op of [
        () => fs.write(join(hostOutside, 'bad.txt'), 'nope'),
        () => fs.write(join(hostSiblingEvil, 'prefix.txt'), 'nope'),
        () => fs.makeFolder(join(hostOutside, 'bad-dir')),
        () => fs.remove(hostFile),
        () => fs.trash(hostFile),
        () => fs.move(hostFile, join(sandboxRoot, 'Documents', 'stolen.txt')),
        () => fs.copy(restored.path, join(hostOutside, 'escape.txt')),
        () => fs.setTags(hostFile, ['Red']),
      ]) {
        await expect(op()).rejects.toSatisfy(
          (err: unknown) => err instanceof FsError && err.code === 'protected',
        );
      }

      // Symlink escape inside sandbox pointing outside MUST be blocked!
      const escapeLink = join(sandboxRoot, 'Documents', 'link-outside');
      await symlink(hostOutside, escapeLink);
      await expect(fs.write(join(escapeLink, 'pwn.txt'), 'blocked')).rejects.toSatisfy(
        (err: unknown) => err instanceof FsError && err.code === 'protected',
      );

      // Disabling sandbox in Settings unlocks live writes outside sandbox!
      let changed = 0;
      const unsub = sandbox.subscribe(() => {
        changed += 1;
      });
      sandbox.setEnabled(false);
      unsub();
      expect(changed).toBe(1);
      expect(sandbox.state().enabled).toBe(false);

      const unlocked = await fs.write(join(hostOutside, 'allowed-now.txt'), 'unlocked!');
      expect(unlocked.protected).toBe(false);
      expect(await fs.readText(unlocked.path)).toBe('unlocked!');
    } finally {
      fs.dispose();
      await local.dispose();
    }
  });
});
