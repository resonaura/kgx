/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { SyntaxToken, SyntaxTokenRole } from './types.js';

const COMMON_KEYWORDS = new Set([
  'abstract',
  'and',
  'as',
  'async',
  'await',
  'begin',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'data',
  'def',
  'default',
  'defer',
  'define',
  'do',
  'elif',
  'else',
  'elseif',
  'end',
  'endif',
  'enddo',
  'endproc',
  'enum',
  'except',
  'export',
  'extends',
  'extern',
  'finally',
  'fn',
  'for',
  'foreach',
  'from',
  'fun',
  'func',
  'function',
  'goto',
  'if',
  'impl',
  'implements',
  'import',
  'in',
  'inherit',
  'inline',
  'interface',
  'is',
  'let',
  'loop',
  'match',
  'mod',
  'module',
  'mut',
  'namespace',
  'new',
  'not',
  'of',
  'or',
  'package',
  'perform',
  'private',
  'proc',
  'procedure',
  'program',
  'protected',
  'pub',
  'public',
  'raise',
  'record',
  'repeat',
  'require',
  'return',
  'select',
  'static',
  'struct',
  'sub',
  'switch',
  'then',
  'throw',
  'to',
  'trait',
  'try',
  'type',
  'typeof',
  'union',
  'until',
  'use',
  'using',
  'val',
  'var',
  'virtual',
  'when',
  'where',
  'while',
  'with',
  'yield',
]);

const COMMON_CONSTANTS = new Set([
  'true',
  'false',
  'null',
  'nil',
  'none',
  'undefined',
  'nan',
  'infinity',
  'TRUE',
  'FALSE',
  'NULL',
  'NIL',
  'NONE',
]);

const GENERIC_PATTERNS: readonly (readonly [RegExp, SyntaxTokenRole])[] = [
  [/^(?:\/\*[\s\S]*?\*\/|\(\*[\s\S]*?\*\)|\{-[\s\S]*?-\})/, 'comment'],
  [/^(?:\/\/|--|#|;|%)[^\n]*/, 'comment'],
  [/^"(?:\\[\s\S]|[^"\\])*"/, 'string'],
  [/^'(?:\\[\s\S]|[^'\\])*'/, 'string'],
  [/^`(?:\\[\s\S]|[^`\\])*`/, 'string'],
  [
    /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?\d+)?)/,
    'number',
  ],
  [/^@[a-zA-Z_][\w-]*/, 'macro'],
  [/^\$[a-zA-Z_][\w]*/, 'variable'],
  [/^(?:=>|->|<-|::|\|\||&&|==|!=|<=|>=|:=|\*\*|[+\-*/%=<>!&|^~?:]+)/, 'operator'],
  [/^[()[\]{}.,;]/, 'punctuation'],
  [/^[a-zA-Z_][\w-]*/, 'plain'],
  [/^\s+/, 'plain'],
];

function classifyIdentifier(ident: string, nextChar: string): SyntaxTokenRole {
  const lower = ident.toLowerCase();
  if (COMMON_CONSTANTS.has(ident) || COMMON_CONSTANTS.has(lower)) return 'constant';
  if (COMMON_KEYWORDS.has(lower)) return 'keyword';
  if (/^[A-Z][A-Z0-9_]{1,}$/.test(ident)) return 'constant';
  if (/^[A-Z][a-zA-Z0-9]*$/.test(ident)) return 'type';
  if (nextChar === '(') return 'function';
  return 'plain';
}

/**
 * Universal structural fallback tokenizer used for unknown, custom, or domain-specific languages
 * so any snippet still receives clear semantic syntax highlighting across all renderers.
 */
export function tokenizeGeneric(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let cursor = 0;

  while (cursor < code.length) {
    const slice = code.slice(cursor);
    let matched = false;

    for (const [regex, baseRole] of GENERIC_PATTERNS) {
      const m = regex.exec(slice);
      if (!m || !m[0]) continue;
      const text = m[0];
      const nextChar = code[cursor + text.length] ?? '';
      const role =
        baseRole === 'plain' && /^[a-zA-Z_]/.test(text)
          ? classifyIdentifier(text, nextChar)
          : baseRole;
      tokens.push({ role, text });
      cursor += text.length;
      matched = true;
      break;
    }

    if (!matched) {
      tokens.push({ role: 'plain', text: code[cursor]! });
      cursor += 1;
    }
  }

  return tokens;
}
