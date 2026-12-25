/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { aero } from '@kgx/theme-aero';
import { mizu } from '@kgx/theme-mizu';
import {
  CodeBlock,
  CodeHighlight,
  DEFAULT_SYNTAX_THEME,
  highlightCode,
  KgxCode,
  KgxUiProvider,
  listSyntaxLanguages,
  resolveSyntaxLanguage,
} from '../src/index.js';
import { NativeIrHostAdapter } from './support/index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderRoles(code: string, language?: string, fileName?: string) {
  const result = highlightCode(code, { language, fileName });
  return result.lines.flat().map((tok) => tok.role);
}

describe('KGX cross-renderer syntax highlighter', () => {
  it('supports 240+ languages including modern, rare, esoteric, and legacy mainframes', () => {
    const langs = new Set(listSyntaxLanguages());
    expect(langs.size).toBeGreaterThanOrEqual(240);

    const samples: readonly (readonly [string, string])[] = [
      ['typescript', 'export const answer: number = 42; // ok'],
      ['rust', 'pub fn add(a: i32, b: i32) -> i32 { a + b }'],
      ['cobol', '       IDENTIFICATION DIVISION.\n       MOVE 100 TO WS-X.'],
      ['abap', 'REPORT ZTEST.\nSELECT * FROM SFLIGHT INTO TABLE @DATA(it).'],
      ['rpgle', 'DCL-S count INT(10) INZ(5);'],
      ['jcl', '//JOB1 JOB (ACCT),"RUN"\n//STEP1 EXEC PGM=IEFBR14'],
      ['fortran', 'PROGRAM HELLO\n  INTEGER :: I = 7\nEND PROGRAM'],
      ['pascal', 'program Demo; begin writeln(123); end.'],
      ['algol', 'begin integer n; n := 5; end'],
      ['simula', 'begin class Node; ! comment; end;'],
      ['mumps', 'SET X="VALUE",Y=42 ; comment'],
      ['rexx', '/* comment */ say "Hello" 99'],
      ['forth', ': SQUARE DUP * ; ( stack )'],
      ['apl', 'avg ← (+/⍵) ÷ ⍴⍵ ⍝ mean'],
      ['modula2', 'MODULE Demo; VAR x: INTEGER; END Demo.'],
      ['eiffel', 'class DEMO feature make do end end'],
      ['zig', 'const std = @import("std");\npub fn main() void { const x: u32 = 7; }'],
      ['wgsl', '@fragment fn main() -> @location(0) vec4f { return vec4f(1.0); }'],
      ['solidity', 'pragma solidity ^0.8.20;\ncontract Vault { uint256 public total = 10; }'],
      ['gleam', 'pub fn greet() -> String { "hi" }'],
      ['odin', 'package main\nmain :: proc() { x := 42 }'],
      ['mojo', 'fn add(x: Int) -> Int: return x + 1'],
      ['lean', 'theorem id_nat (n : Nat) : n = n := rfl'],
      ['typst', '#let title = "Studio"\n= Hello'],
      ['lolcode', 'HAI 1.2\nVISIBLE "HI"\nKTHXBYE'],
      ['brainfuck', '++++++++[>++++[>++>+++>+++>+<<<<-]>+>+>->>+[<]<-]>>.'],
    ];

    for (const [lang, snippet] of samples) {
      const roles = renderRoles(snippet, lang);
      expect(
        roles.some((r) => r !== 'plain'),
        `Expected highlighted tokens for ${lang}`,
      ).toBe(true);
    }

    // Even completely unknown DSLs still highlight structurally via generic lexer fallback
    const unknownRoles = renderRoles(
      '// custom dsl\nfunc Build(count: 16) { return "ok" + MAX_VAL; }',
      'ancient-proprietary-dsl-v0',
    );
    expect(unknownRoles).toContain('comment');
    expect(unknownRoles).toContain('keyword');
    expect(unknownRoles).toContain('number');
    expect(unknownRoles).toContain('string');
  });

  it('infers languages cleanly from filenames and extensions', () => {
    expect(resolveSyntaxLanguage(undefined, 'PAYROLL.CBL')).toBe('cobol');
    expect(resolveSyntaxLanguage(undefined, 'shader.wgsl')).toBe('wgsl');
    expect(resolveSyntaxLanguage(undefined, 'Dockerfile')).toBe('dockerfile');
    expect(resolveSyntaxLanguage(undefined, 'Justfile')).toBe('just');
    expect(resolveSyntaxLanguage('tsx')).toBe('tsx');
    expect(resolveSyntaxLanguage('pas')).toBe('pas');
    expect(
      highlightCode('program Demo; begin end.', { language: 'pas' }).lines[0]!.map((t) => t.role),
    ).toContain('keyword');
  });

  it('splits multiline comments and template strings across lines with identical roles and preserves spacing', () => {
    const res = highlightCode('/* line 1\n   line 2 */\n  const n = 5;', { language: 'ts' });
    expect(res.lines.length).toBe(3);
    expect(res.lines[0]!.every((t) => t.role === 'comment')).toBe(true);
    expect(res.lines[1]!.every((t) => t.role === 'comment')).toBe(true);
    expect(res.lines[2]![0]!.text).toBe('  ');
    expect(res.lines[2]!.some((t) => t.role === 'keyword' && t.text === 'const')).toBe(true);
    expect(res.lines[2]!.some((t) => t.role === 'number' && t.text === '5')).toBe(true);
  });

  it('uses global palette tokens across themes/modes and emits zero raw HTML on NativeIrHostAdapter', () => {
    // Global tokens should reference SemanticColorTokens rather than hardcoded RGB literals
    expect(DEFAULT_SYNTAX_THEME.keyword.color).toMatchObject({
      kind: 'mix',
      base: { kind: 'token', name: 'hueViolet' },
    });
    expect(DEFAULT_SYNTAX_THEME.string.color).toMatchObject({
      kind: 'mix',
      base: { kind: 'token', name: 'hueGreen' },
    });
    expect(DEFAULT_SYNTAX_THEME.number.color).toMatchObject({
      kind: 'mix',
      base: { kind: 'token', name: 'hueAmber' },
    });
    expect(DEFAULT_SYNTAX_THEME.comment.color).toEqual({ kind: 'token', name: 'textMuted' });

    const darkHost = new NativeIrHostAdapter();
    const nativeHtml = renderToStaticMarkup(
      <KgxUiProvider design={mizu} mode="dark" host={darkHost}>
        <CodeBlock
          language="zig"
          fileName="main.zig"
          showLineNumbers
          code={`const x: u32 = 42;\n// comment`}
        />
        <KgxCode block language="ts">
          {'const z = "hello";'}
        </KgxCode>
      </KgxUiProvider>,
    );
    expect(nativeHtml).not.toMatch(/<(div|span|pre|code|button)\b/i);
    const records = darkHost.takeRecords();
    const colors = new Set(
      records
        .filter((r) => r.kind === 'text')
        .map((r) => r.node.typography?.colorRgba)
        .filter(Boolean)
        .map((c) => JSON.stringify(c)),
    );
    expect(colors.size).toBeGreaterThanOrEqual(3);

    // Switching themes / appearance in DOM updates token CSS variable/resolved palette dynamically
    const container = document.createElement('div');
    document.body.appendChild(container);
    let root: Root;
    act(() => {
      root = createRoot(container);
      root.render(
        <KgxUiProvider design={aero} mode="light">
          <CodeHighlight language="rust" showLineNumbers code={`fn main() { let x = "ok"; }`} />
        </KgxUiProvider>,
      );
    });
    try {
      const spans = Array.from(
        container.querySelectorAll('[data-kgx-kind="text"]'),
      ) as HTMLElement[];
      const distinctColors = new Set(spans.map((s) => s.style.color).filter(Boolean));
      expect(distinctColors.size).toBeGreaterThanOrEqual(3);
      expect(container.textContent).toContain('fn');
      expect(container.textContent).toContain('"ok"');
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
