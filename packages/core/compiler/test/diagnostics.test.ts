import { describe, expect, it } from 'vitest';
import { HeroUiSourceCompiler, TailwindAstCompiler } from '../src/index.js';

describe('Tailwind compiler diagnostics', () => {
  const compiler = new TailwindAstCompiler();

  it('reports unsupported utilities and variants that emit no style', () => {
    const input = [
      ' flex ',
      '',
      'hover:flex',
      'md:missing',
      'missing',
      'hover:opacity-0',
      'md:flex',
    ];
    const result = compiler.compileClassListWithDiagnostics(input);

    expect(result.style).toEqual(compiler.compileClassList(input));
    expect(result.style.layout?.display).toBe('flex');
    expect(result.style.states?.hover?.opacity).toBe(0);
    expect(result.style.responsive?.md?.layout?.display).toBe('flex');
    expect(result.diagnostics).toEqual([
      { code: 'unsupported-utility', token: 'hover:flex', tokenIndex: 1 },
      { code: 'unsupported-utility', token: 'md:missing', tokenIndex: 2 },
      { code: 'unsupported-utility', token: 'missing', tokenIndex: 3 },
    ]);
  });

  it('accepts supported strings and empty input', () => {
    expect(compiler.compileClassListWithDiagnostics('  flex\nopacity-0  ')).toEqual({
      style: { layout: { display: 'flex' }, opacity: 0 },
      diagnostics: [],
    });
    expect(compiler.compileClassListWithDiagnostics('')).toEqual({ style: {}, diagnostics: [] });
  });
});

describe('HeroUI compiler diagnostics', () => {
  it('assigns diagnostics to the parsed selector and its accumulated class list', () => {
    const compiler = new HeroUiSourceCompiler();
    const source = `
      .surface { @apply flex first-missing; }
      .other { @apply other-missing; }
      .surface { @apply hover:flex opacity-0; }
    `;
    const result = compiler.compileComponentCssWithDiagnostics(source);

    expect(result.blocks).toEqual(compiler.compileComponentCss(source));
    expect(result.blocks.get('.surface')?.compiledStyle.opacity).toBe(0);
    expect(result.diagnostics).toEqual([
      { code: 'unsupported-utility', token: 'first-missing', tokenIndex: 1, selector: '.surface' },
      { code: 'unsupported-utility', token: 'other-missing', tokenIndex: 0, selector: '.other' },
      { code: 'unsupported-utility', token: 'hover:flex', tokenIndex: 2, selector: '.surface' },
    ]);
  });
});
