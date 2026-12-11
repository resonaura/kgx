/* SPDX-License-Identifier: Apache-2.0. */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkPlatformFiles, parseDiagnostics, targetsFor } from '../src/check/index.js';

const typescript = dirname(createRequire(import.meta.url).resolve('typescript/package.json'));
let dir: string | undefined;

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

/** A project with its own tsconfig and the workspace's TypeScript, like a generated app. */
function project(files: Readonly<Record<string, string>>): string {
  dir = mkdtempSync(join(tmpdir(), 'kgx-check-'));
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(typescript, join(dir, 'node_modules', 'typescript'), 'junction');
  writeFileSync(join(dir, 'package.json'), '{ "type": "module" }\n');
  const compilerOptions = {
    strict: true,
    noEmit: true,
    module: 'ESNext',
    moduleResolution: 'Bundler',
    types: [],
  };
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions, include: ['src'] }));
  mkdirSync(join(dir, 'src'));
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, 'src', file), text);
  return dir;
}

const base = {
  'main.ts':
    "import { name, zoom } from './camera';\nexport const label: string = `${name}${zoom}`;\n",
  'camera.ts':
    "export const name = 'base';\nexport function zoom(level: number): number {\n  return level;\n}\n",
};

describe('checkPlatformFiles', () => {
  it('passes when every platform file satisfies its base', () => {
    const report = checkPlatformFiles({
      projectDir: project({
        ...base,
        'camera.macos.ts':
          "export const name = 'macos';\nexport const zoom = (level: number) => level * 2;\n",
      }),
    });
    expect(report.steps.map((step) => [step.name, step.diagnostics])).toEqual([
      ['conformance', []],
      ['macos', []],
    ]);
    expect(report.ok).toBe(true);
  }, 60_000);

  it('names the platform file, its base and what is missing', () => {
    const report = checkPlatformFiles({
      projectDir: project({ ...base, 'camera.windows.ts': "export const name = 'windows';\n" }),
    });
    expect(report.ok).toBe(false);
    const [conformance] = report.steps;
    expect(conformance?.diagnostics).toEqual([
      expect.objectContaining({
        file: join('src', 'camera.windows.ts'),
        code: 'TS2741',
        message: expect.stringMatching(
          /^does not satisfy src.camera\.ts: Property 'zoom' is missing/,
        ),
      }),
    ]);
    // The windows target also fails where main.ts uses the missing export.
    expect(report.steps[1]?.diagnostics.map((diagnostic) => diagnostic.file)).toContain(
      join('src', 'main.ts'),
    );
  }, 60_000);

  it('reports incompatible types and explains a self-import', () => {
    const report = checkPlatformFiles({
      projectDir: project({
        ...base,
        'camera.linux.ts':
          "import { zoom as base } from './camera';\nexport const name = 'linux';\nexport const zoom = base;\n",
        'camera.web.ts':
          "export const name = 'web';\nexport const zoom = (level: string) => level;\n",
      }),
    });
    const messages = report.steps.flatMap((step) =>
      step.diagnostics.map((d) => `${step.name} ${d.message}`),
    );
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^conformance does not satisfy src.camera\.ts:[\s\S]*string/),
        expect.stringMatching(
          /^conformance src.camera\.linux\.ts imports "\.\/camera", which resolves to itself/,
        ),
      ]),
    );
  }, 60_000);

  it('does nothing without platform files', () => {
    expect(checkPlatformFiles({ projectDir: project(base) })).toEqual({
      files: [],
      steps: [],
      ok: true,
    });
  });
});

describe('checkPlatformFiles paths', () => {
  it('names files relative to the project when $PWD reaches it through a symlink', () => {
    const projectDir = project({ ...base, 'camera.ios.ts': "export const name = 'ios';\n" });
    const link = `${projectDir}-link`;
    symlinkSync(projectDir, link, 'junction');
    const previous = process.env.PWD;
    process.env.PWD = link;
    try {
      const [conformance] = checkPlatformFiles({ projectDir: link }).steps;
      expect(conformance?.diagnostics.map((diagnostic) => diagnostic.file)).toEqual([
        join('src', 'camera.ios.ts'),
      ]);
    } finally {
      process.env.PWD = previous;
      rmSync(link, { force: true });
    }
  }, 60_000);
});

describe('targetsFor', () => {
  it('checks engine-only suffixes on the host OS', () => {
    const file = (suffix: string) => ({ file: `x${suffix}.ts`, suffix, base: 'x.ts' });
    expect(
      targetsFor(
        [file('.macos'), file('.macos.electron'), file('.legacy'), file('.macos')],
        'windows',
      ),
    ).toEqual([
      { os: 'macos' },
      { os: 'macos', engine: 'electron' },
      { os: 'windows', engine: 'legacy' },
    ]);
  });
});

describe('parseDiagnostics', () => {
  it('reads located, global and continued diagnostics', () => {
    const output = [
      "src/a.ts(3,7): error TS2322: Type 'string' is not assignable to type 'number'.",
      "error TS5083: Cannot read file '/x/tsconfig.json'.",
      "src/b.ts(1,1): error TS2741: Property 'zoom' is missing.",
      '  The file is in the program because:',
    ].join('\n');
    expect(parseDiagnostics(output)).toEqual([
      {
        file: 'src/a.ts',
        line: 3,
        column: 7,
        code: 'TS2322',
        message: "Type 'string' is not assignable to type 'number'.",
      },
      { code: 'TS5083', message: "Cannot read file '/x/tsconfig.json'." },
      {
        file: 'src/b.ts',
        line: 1,
        column: 1,
        code: 'TS2741',
        message: "Property 'zoom' is missing.\n  The file is in the program because:",
      },
    ]);
  });
});
