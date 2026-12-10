import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as ir from '@kazumigx/ir';
import {
  DOM_HOST_ADAPTER,
  HAUS_DOM_RESET_CSS,
  compileStyleToReactCss,
  resolveShaderBackdrop,
} from '../src/index.js';
import { capture, type DomModules } from './corpus.js';

const FIXTURE = resolve(import.meta.dirname, 'fixtures/haus-dom.json');
const HAUS_ROOT = process.env.KGX_CAPTURE_HAUS_ROOT;

async function load<T>(path: string): Promise<T> {
  return (await import(pathToFileURL(path).href)) as T;
}

describe('DOM renderer preservation (Haus 93580b8f)', () => {
  it.runIf(Boolean(HAUS_ROOT))('captures the Haus DOM renderer reference output', async () => {
    const ui = resolve(HAUS_ROOT ?? '', 'packages/ui');
    const require = createRequire(resolve(ui, 'package.json'));
    const renderers = await load<
      typeof import('../src/index.js') & { DOM_HOST_ADAPTER: DomModules['host'] }
    >(resolve(ui, 'src/renderers/index.ts'));
    const modules: DomModules = {
      ir: await load<typeof ir>(resolve(ui, 'src/ir/index.ts')),
      react: await load<typeof React>(require.resolve('react')),
      renderToStaticMarkup: (
        await load<typeof import('react-dom/server')>(require.resolve('react-dom/server'))
      ).renderToStaticMarkup,
      compileStyleToReactCss: renderers.compileStyleToReactCss,
      resolveShaderBackdrop: renderers.resolveShaderBackdrop,
      host: renderers.DOM_HOST_ADAPTER,
      resetCss: renderers.HAUS_DOM_RESET_CSS,
    };
    writeFileSync(FIXTURE, `${JSON.stringify(capture(modules), null, 1)}\n`);
  });

  it('compiles styles, shader backdrops, and host leaf markup exactly as Haus does', () => {
    expect(existsSync(FIXTURE)).toBe(true);
    const actual = capture({
      ir,
      react: React,
      renderToStaticMarkup,
      compileStyleToReactCss,
      resolveShaderBackdrop,
      host: DOM_HOST_ADAPTER,
      resetCss: HAUS_DOM_RESET_CSS,
    });
    expect(actual).toEqual(JSON.parse(readFileSync(FIXTURE, 'utf8')));
  });
});
