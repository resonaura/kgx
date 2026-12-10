import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { px, pct, rgba } from '@kazumigx/ir';
import { compileStylesheet } from '../src/stylesheet.js';

describe('stylesheet compiler', () => {
  it('translates CSS declarations and @apply in source order', () => {
    const result = compileStylesheet(`
      .tile, .card { display: flex; @apply w-full; width: 50%; gap: 0;
                     margin: -2px 4px; color: #fff; }
      .tile { opacity: 0; }
    `);

    expect(result.diagnostics).toEqual([]);
    expect(result.rules).toEqual([
      {
        selectors: ['.tile', '.card'],
        style: {
          layout: {
            display: 'flex',
            width: pct(50),
            gap: px(0),
            margin: { top: px(-2), right: px(4), bottom: px(-2), left: px(4) },
          },
          typography: { color: rgba(255, 255, 255, 1) },
        },
      },
      { selectors: ['.tile'], style: { opacity: 0 } },
    ]);
  });

  it('compiles Sass variables and nesting before translating declarations', () => {
    const result = compileStylesheet(
      '$space: 8px; .tile { padding: $space; & .title { font-size: $space * 2; } }',
      'scss',
    );
    expect(result.diagnostics).toEqual([]);
    expect(result.rules.map(({ selectors }) => selectors)).toEqual([['.tile'], ['.tile .title']]);
    expect(result.rules[0]?.style.layout?.padding?.top).toEqual(px(8));
    expect(result.rules[1]?.style.typography?.size).toBe(16);
  });

  it('reports unsupported semantics without applying their declarations', () => {
    const result = compileStylesheet(`
      @media (width >= 800px) { .tile { opacity: 1; } }
      .tile {
        width: calc(100% - 1px);
        opacity: 1 !important;
        @apply unknown-class;
        opacity: 0;
      }
    `);
    expect(result.rules).toEqual([{ selectors: ['.tile'], style: { opacity: 0 } }]);
    expect(result.diagnostics.map(({ code, location }) => [code, location?.line])).toEqual([
      ['unsupported-rule', 2],
      ['unsupported-declaration', 4],
      ['unsupported-declaration', 5],
      ['unsupported-utility', 6],
    ]);
  });

  it('reports parse errors and does not resolve files from in-memory Sass input', () => {
    expect(compileStylesheet('.tile {').diagnostics[0]).toMatchObject({
      code: 'syntax-error',
      location: { line: 1, column: 1, source: 'input' },
    });
    const dir = mkdtempSync(join(tmpdir(), 'kgx-stylesheet-'));
    const dependency = join(dir, '_private.scss');
    try {
      writeFileSync(dependency, '.private { opacity: 1 }');
      for (const path of [dependency, relative(process.cwd(), dependency)]) {
        const result = compileStylesheet(`@use ${JSON.stringify(path)};`, 'scss');
        expect(result.rules).toEqual([]);
        expect(result.diagnostics[0]).toMatchObject({ code: 'syntax-error' });
      }
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
