import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { run as runCommand } from '../src/command.js';

const entry = resolve(import.meta.dirname, '../src/bin.ts');
const hook = resolve(import.meta.dirname, '../../../tooling/node/ts-resolve.ts');
const nodeArgs = ['--conditions=development', '--import', hook, entry];

function run(args: string[]) {
  return spawnSync(process.execPath, [...nodeArgs, ...args], { encoding: 'utf8' });
}

async function compile(args: string[], input: string) {
  let stdout = '';
  let stderr = '';
  const status = await runCommand(args, {
    cwd: process.cwd(),
    userAgent: undefined,
    input: () => input,
    output: (text) => (stdout += text),
    diagnostics: (text) => (stderr += text),
  });
  return { status, stdout, stderr };
}

describe('kgx CLI', () => {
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

  it('runs as kgx from the bin entry point', () => {
    const help = run(['--help']);
    expect(help.status, help.stderr).toBe(0);
    expect(help.stdout).toContain('kgx compile <file|->');
    expect(help.stdout).toContain('kgx create <dir>');
    const unknown = run(['alias', 'install']);
    expect(unknown.status).not.toBe(0);
    expect(unknown.stderr).toBe('kgx: Unknown command "alias". See kgx --help.\n');
  });
});
