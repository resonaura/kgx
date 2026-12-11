/* SPDX-License-Identifier: Apache-2.0. */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The resolve hook the CLI loads from source, which maps `.js` specifiers to `.ts` files.
const hook = fileURLToPath(new URL('../../../../tooling/node/ts-resolve.ts', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  exports: Record<string, { development: string }>;
};

// `kgx` runs from source under Node's type stripping (tooling/templates/check.ts), so every
// entry must use erasable TypeScript only: no parameter properties, enums or namespaces.
describe('source entries', () => {
  for (const [entry, { development }] of Object.entries(manifest.exports)) {
    it(`loads ${entry} under Node's type stripping`, () => {
      const file = fileURLToPath(new URL(`../${development}`, import.meta.url));
      const result = spawnSync(
        process.execPath,
        ['--import', hook, '--input-type=module', '-e', `await import(${JSON.stringify(file)})`],
        {
          encoding: 'utf8',
        },
      );
      expect(result.stderr).not.toContain('ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX');
      expect(result.status, result.stderr).toBe(0);
    });
  }
});
