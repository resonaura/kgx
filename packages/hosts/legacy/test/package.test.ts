/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { KGX_PRODUCT, loadProduct, parseProduct, type LegacyProduct } from '../build/product.js';

const ROOT = resolve(import.meta.dirname, '../../../..');
const BUILD = resolve(import.meta.dirname, '../build');
const HAUS = loadProduct(join(BUILD, 'products/haus.json'));

/** Minimal NSIS preprocessor: !define/!ifdef/!ifndef/!if "a" == "b"/!else/!endif and ${X}. */
function preprocess(source: string, defines: Record<string, string>): string[] {
  const env = { ...defines };
  const expand = (line: string) => line.replace(/\$\{(\w+)\}/g, (m, k: string) => env[k] ?? m);
  const stack: boolean[] = [];
  const active = () => stack.every(Boolean);
  const out: string[] = [];
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';')) continue;
    let m: RegExpExecArray | null;
    if ((m = /^!ifn?def\s+(\w+)$/.exec(line))) {
      const defined = m[1]! in env;
      stack.push(line.startsWith('!ifndef') ? !defined : defined);
    } else if ((m = /^!if\s+"([^"]*)"\s*==\s*"([^"]*)"$/.exec(line))) {
      stack.push(expand(m[1]!) === expand(m[2]!));
    } else if (line === '!else') {
      stack.push(!stack.pop());
    } else if (line === '!endif') {
      stack.pop();
    } else if ((m = /^!define\s+(\w+)\s+"(.*)"$/.exec(line))) {
      if (active()) env[m[1]!] = expand(m[2]!);
    } else if (active()) {
      out.push(expand(line));
    }
  }
  return out;
}

describe('legacy.nsi', () => {
  const kgx = readFileSync(join(BUILD, 'legacy.nsi'), 'utf8');
  const haus = readFileSync(resolve(import.meta.dirname, 'fixtures/haus-xp.nsi'), 'utf8');
  const productDefines = (p: LegacyProduct) => ({
    PRODUCT_NAME: p.name,
    PRODUCT_SHORT: p.shortName,
    PRODUCT_PUBLISHER: p.publisher,
    PRODUCT_REG_KEY: p.registryKey,
    PRODUCT_UNINSTALL_ID: p.uninstallId,
    ...(p.previewArgs ? { PRODUCT_PREVIEW_ARGS: p.previewArgs } : {}),
  });

  for (const arch of ['x86', 'x64']) {
    it(`emits the same installer commands as Haus's haus-xp.nsi with the Haus product (${arch})`, () => {
      const run = {
        VERSION: '0.1.14',
        ARCH: arch,
        EXE: 'haus-desktop-xp.exe',
        TARGET_LABEL: 'Legacy Windows',
      };
      const common = { STAGE_DIR: 'C:\\stage', OUT_FILE: 'C:\\out\\setup.exe' };
      const expected = preprocess(haus, {
        ...common,
        ...Object.fromEntries(Object.entries(run).map(([k, v]) => [`HAUS_${k}`, v])),
      });
      const actual = preprocess(kgx, {
        ...common,
        ...productDefines(HAUS),
        ...Object.fromEntries(Object.entries(run).map(([k, v]) => [`APP_${k}`, v])),
      });
      expect(actual).toEqual(expected);
    });
  }

  it('has no Haus names left and omits the preview shortcut when the product has none', () => {
    const code = kgx
      .split('\n')
      .filter((line) => !line.trimStart().startsWith(';'))
      .join('\n');
    expect(code).not.toMatch(/haus/i);
    const lines = preprocess(kgx, { ...productDefines(KGX_PRODUCT), APP_EXE: 'kgx-app-xp.exe' });
    expect(lines.join('\n')).not.toMatch(/haus/i);
    expect(lines.some((line) => line.includes('Preview Mode'))).toBe(false);
    expect(lines).toContain('InstallDir "$PROGRAMFILES\\KazumiGX App"');
  });
});

describe('package.ts', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  function fakeRepo(product: LegacyProduct, version: string): string {
    const root = join(dir, 'repo');
    const files = [
      product.layout.versionPackage,
      'LICENSE',
      ...Object.values(product.layout.licenses),
    ];
    for (const file of files) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(
        join(root, file),
        file === product.layout.versionPackage ? JSON.stringify({ version }) : file,
      );
    }
    return root;
  }

  function pack(args: string[]) {
    execFileSync(
      process.execPath,
      [
        '--import',
        join(ROOT, 'tooling/node/ts-resolve.ts'),
        join(BUILD, 'package.ts'),
        ...args,
        '--skip-verify',
      ],
      { stdio: 'pipe', env: { ...process.env, PATH: '' } }, // PATH='' hides makensis
    );
  }

  it('packages the default KazumiGX product with KGX names only', () => {
    dir = mkdtempSync(join(tmpdir(), 'kgx-legacy-'));
    const repo = fakeRepo(KGX_PRODUCT, '1.2.3');
    writeFileSync(join(dir, 'app.exe'), 'MZ');
    pack(['--repo-root', repo, '--exe', join(dir, 'app.exe'), '--out-dir', join(dir, 'out')]);
    const out = readdirSync(join(dir, 'out')).sort();
    expect(out).toEqual([
      'KazumiGX App',
      'KazumiGX-App-1.2.3-win-x86-legacy.zip',
      'SHA256SUMS.txt',
      'latest-xp-x86.json',
    ]);
    const readme = readFileSync(join(dir, 'out/KazumiGX App/README-XP.txt'), 'utf8');
    expect(readme).toContain('KazumiGX App 1.2.3 (Legacy Windows x86)');
    expect(readme).toContain('kgx-app-xp.exe            Launch the application');
    const manifest = readFileSync(join(dir, 'out/latest-xp-x86.json'), 'utf8');
    expect(`${readme}${manifest}`).not.toMatch(/haus/i);
    // The KazumiGX runtime is Apache-2.0 throughout (ADR 0001), so no GPL notice ships.
    expect(readdirSync(join(dir, 'out/KazumiGX App/THIRD_PARTY_NOTICES')).sort()).toEqual([
      'KGX-Apache-2.0.txt',
      'KazumiGX-Apache-2.0.txt',
    ]);
  });

  it('reproduces the Haus release names from products/haus.json', () => {
    dir = mkdtempSync(join(tmpdir(), 'kgx-legacy-haus-'));
    const repo = fakeRepo(HAUS, '0.1.14');
    writeFileSync(join(dir, 'app.exe'), 'MZ');
    pack([
      '--product',
      join(BUILD, 'products/haus.json'),
      '--repo-root',
      repo,
      '--target',
      'win95',
      '--exe',
      join(dir, 'app.exe'),
      '--out-dir',
      join(dir, 'out'),
    ]);
    expect(readdirSync(join(dir, 'out/Haus')).sort()).toEqual([
      'LICENSE',
      'README-WIN95.txt',
      'THIRD_PARTY_NOTICES',
      'haus-desktop-win95.exe',
    ]);
    expect(readdirSync(join(dir, 'out/Haus/THIRD_PARTY_NOTICES')).sort()).toEqual([
      'GPUI-Apache-2.0.txt',
      'GPUIX-Apache-2.0.txt',
    ]);
    const manifest = JSON.parse(readFileSync(join(dir, 'out/latest-win95-x86.json'), 'utf8'));
    expect(manifest.platforms['windows-x86-win95'].url).toBe(
      'https://github.com/resonaura/haus/releases/latest/download/Haus-Desktop-0.1.14-win-x86-win95.zip',
    );
  });
});

describe('product validation', () => {
  const base = JSON.parse(readFileSync(join(BUILD, 'products/haus.json'), 'utf8'));
  it.each([
    ['name', 'Evil"; Exec calc'],
    ['exeBase', '../evil'],
    ['registryKey', 'A\\..\\$\\B'],
    ['releaseBaseUrl', 'http://insecure.example/releases'],
    ['signingKeyEnv', 'lower'],
    ['previewArgs', '--demo && calc'],
    ['readme', ['line\r\ninjected']],
  ])('rejects %s = %j', (field, value) => {
    expect(() => parseProduct({ ...base, [field]: value })).toThrow(
      `Invalid legacy product field: ${field}`,
    );
  });

  it('keeps layout paths inside the repository', () => {
    for (const bad of ['/etc/passwd', '../outside', 'C:/x', 'a/../../b']) {
      expect(() => parseProduct({ ...base, layout: { ...base.layout, outRoot: bad } })).toThrow(
        'layout.outRoot',
      );
    }
  });
});
