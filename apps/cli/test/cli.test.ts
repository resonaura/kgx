import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { run as runCommand } from '../src/command.js';

const entry = resolve(import.meta.dirname, '../src/bin.ts');
const hook = resolve(import.meta.dirname, '../../../tooling/node/ts-resolve.ts');
const nodeArgs = ['--conditions=development', '--import', hook, entry];

function run(args: string[], input?: string, env = process.env) {
  return spawnSync(process.execPath, [...nodeArgs, ...args], { input, env, encoding: 'utf8' });
}

async function compile(args: string[], input: string) {
  let stdout = '';
  let stderr = '';
  const status = await runCommand(args, {
    input: () => input,
    output: (text) => (stdout += text),
    diagnostics: (text) => (stderr += text),
  });
  return { status, stdout, stderr };
}

describe('kazumigx CLI', () => {
  it('compiles SCSS from stdin and keeps diagnostics off stdout', async () => {
    const result = await compile(
      ['compile', '-', '--format', 'scss'],
      '$size: 2px; .x { width: $size; }',
    );
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      rules: [{ selectors: ['.x'], style: { layout: { width: { unit: 'px', value: 2 } } } }],
    });
    expect(result.stderr).toBe('');
  });

  it('returns 1 without printing IR on errors or strict diagnostics', async () => {
    const command = ['compile', '-', '--format', 'css'];
    const syntax = await compile(command, '.x {');
    expect(syntax.status).toBe(1);
    expect(syntax.stdout).toBe('');
    expect(syntax.stderr).toContain('[syntax-error]');

    const strict = await compile([...command, '--strict'], '.x { width: unsupported; }');
    expect(strict.status).toBe(1);
    expect(strict.stdout).toBe('');
    expect(strict.stderr).toContain('[unsupported-declaration]');

    const lenient = await compile(command, '.x { width: unsupported; }');
    expect(lenient.status).toBe(0);
    expect(JSON.parse(lenient.stdout).rules).toHaveLength(1);
    expect(lenient.stderr).toContain('[unsupported-declaration]');
  });
});

describe.skipIf(process.platform === 'win32')('kgx registration on POSIX', () => {
  it('uses the same entry point and preserves existing commands and files', () => {
    const temp = mkdtempSync(join(tmpdir(), 'kgx-cli-'));
    try {
      const install = join(temp, 'install');
      const earlier = join(temp, 'earlier');
      mkdirSync(install);
      mkdirSync(earlier);
      const env = {
        ...process.env,
        PATH: [earlier, install].join(delimiter),
        KGX_TEST_NODE: process.execPath,
        KGX_TEST_HOOK: hook,
        KGX_TEST_ENTRY: entry,
      };
      const canonical = join(install, 'kazumigx');
      const alias = join(install, 'kgx');
      const occupied = join(earlier, 'kgx');
      writeFileSync(
        canonical,
        '#!/bin/sh\nexec "$KGX_TEST_NODE" --conditions=development --import "$KGX_TEST_HOOK" "$KGX_TEST_ENTRY" "$@"\n',
        { mode: 0o755 },
      );
      writeFileSync(occupied, '#!/bin/sh\nexit 42\n', { mode: 0o755 });

      expect(run(['alias', 'install'], undefined, env).stderr).toContain(occupied);
      expect(readFileSync(occupied, 'utf8')).toContain('exit 42');
      rmSync(occupied);

      symlinkSync('missing-command', alias);
      expect(run(['alias', 'install'], undefined, env).stderr).toContain(alias);
      expect(readlinkSync(alias)).toBe('missing-command');
      rmSync(alias);

      const registration = run(['alias', 'install'], undefined, env);
      expect(registration.status, registration.stderr).toBe(0);
      expect(readlinkSync(alias)).toBe('kazumigx');
      const original = spawnSync(canonical, ['--help'], { env, encoding: 'utf8' });
      const added = spawnSync(alias, ['--help'], { env, encoding: 'utf8' });
      expect(original.status).toBe(0);
      expect(added.status, added.stderr).toBe(0);
      expect(added.stdout).toBe(original.stdout);
      expect(run(['alias', 'install'], undefined, env).status).toBe(1);
    } finally {
      rmSync(temp, { recursive: true });
    }
  });
});
