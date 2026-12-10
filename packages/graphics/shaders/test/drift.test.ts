import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const repo = resolve(import.meta.dirname, '../../../..');
const code = (path: string): string =>
  readFileSync(resolve(repo, path), 'utf8')
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line))
    .join('\n')
    .trim();

it('the KazumiGX native copy of liquid-glass.wgsl matches the canonical shader (comments aside)', () => {
  expect(code('crates/engine/packages/native/src/shaders/liquid-glass.wgsl')).toBe(
    code('packages/graphics/shaders/src/wgsl/liquid-glass.wgsl'),
  );
});
