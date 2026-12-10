import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as ir from '../src/index.js';
import { captureIr } from './capture.js';

const FIXTURE = resolve(import.meta.dirname, 'fixtures/haus-baseline.json');
const HAUS_IR = process.env.KGX_CAPTURE_HAUS_IR;

describe('IR preservation baseline (Haus 93580b8f)', () => {
  it.runIf(Boolean(HAUS_IR))('captures the Haus reference', async () => {
    const haus = (await import(pathToFileURL(resolve(HAUS_IR ?? '')).href)) as typeof ir;
    writeFileSync(FIXTURE, `${JSON.stringify(captureIr(haus), null, 1)}\n`);
  });

  it('reproduces every captured GlassRim, Liquid Glass, geometry, and theme value exactly', () => {
    expect(existsSync(FIXTURE)).toBe(true);
    const expected: unknown = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    expect(captureIr(ir)).toEqual(expected);
  });
});
