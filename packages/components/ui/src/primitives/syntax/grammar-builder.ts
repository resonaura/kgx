/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { HLJSApi, LanguageFn, Mode } from 'highlight.js';

export type CommentFlavor =
  | 'c-line'
  | 'c-block'
  | 'hash'
  | 'dash'
  | 'semi'
  | 'percent'
  | 'pascal-paren'
  | 'haskell-brace'
  | 'xml'
  | 'cobol-star'
  | 'abap-star'
  | 'jcl'
  | 'apl-lamp'
  | 'lisp-semi'
  | 'forth-paren'
  | 'forth-slash'
  | 'bang-semi'
  | 'rexx-block';

export interface DeclarativeGrammarSpec {
  readonly name: string;
  readonly aliases?: readonly string[];
  readonly caseInsensitive?: boolean;
  readonly keywords: readonly string[];
  readonly types?: readonly string[];
  readonly literals?: readonly string[];
  readonly builtIns?: readonly string[];
  readonly comments?: readonly CommentFlavor[];
  readonly backtickStrings?: boolean;
  readonly singleQuoteStrings?: boolean;
  readonly doubleQuoteStrings?: boolean;
  readonly attributes?: boolean;
  readonly preprocessor?: boolean;
  readonly variables?: boolean;
  readonly symbols?: RegExp;
  readonly lexemes?: RegExp | string;
}

function buildCommentModes(hljs: HLJSApi, flavors: readonly CommentFlavor[]): Mode[] {
  const out: Mode[] = [];
  for (const flavor of flavors) {
    switch (flavor) {
      case 'c-line':
        out.push(hljs.C_LINE_COMMENT_MODE);
        break;
      case 'c-block':
      case 'rexx-block':
        out.push(hljs.C_BLOCK_COMMENT_MODE);
        break;
      case 'hash':
        out.push(hljs.HASH_COMMENT_MODE);
        break;
      case 'dash':
        out.push(hljs.COMMENT('--', '$'));
        break;
      case 'semi':
      case 'lisp-semi':
        out.push(hljs.COMMENT(';', '$'));
        break;
      case 'percent':
        out.push(hljs.COMMENT('%', '$'));
        break;
      case 'pascal-paren':
        out.push(hljs.COMMENT('\\(\\*', '\\*\\)'));
        break;
      case 'haskell-brace':
        out.push(hljs.COMMENT('\\{-', '-\\}'));
        break;
      case 'xml':
        out.push(hljs.COMMENT('<!--', '-->'));
        break;
      case 'cobol-star':
        out.push(hljs.COMMENT('^.{6}[*/]', '$'), hljs.COMMENT('\\*>', '$'));
        break;
      case 'abap-star':
        out.push(hljs.COMMENT('^\\*', '$'), hljs.COMMENT('"', '$'));
        break;
      case 'jcl':
        out.push(hljs.COMMENT('^//\\*', '$'));
        break;
      case 'apl-lamp':
        out.push(hljs.COMMENT('⍝', '$'));
        break;
      case 'forth-paren':
        out.push(hljs.COMMENT('\\(\\s', '\\)'));
        break;
      case 'forth-slash':
        out.push(hljs.COMMENT('(?:^|\\s)\\\\\\s', '$'));
        break;
      case 'bang-semi':
        out.push(hljs.COMMENT('!', ';|$'));
        break;
    }
  }
  return out;
}

/** Compiles a declarative `DeclarativeGrammarSpec` table entry into a `highlight.js` `LanguageFn`. */
export function buildGrammar(spec: DeclarativeGrammarSpec): LanguageFn {
  return (hljs: HLJSApi) => {
    const contains: Mode[] = [...buildCommentModes(hljs, spec.comments ?? ['c-line', 'c-block'])];

    if (spec.doubleQuoteStrings !== false) contains.push(hljs.QUOTE_STRING_MODE);
    if (spec.singleQuoteStrings !== false) contains.push(hljs.APOS_STRING_MODE);
    if (spec.backtickStrings) {
      contains.push({
        scope: 'string',
        begin: '`',
        end: '`',
        contains: [hljs.BACKSLASH_ESCAPE],
      });
    }
    contains.push(hljs.C_NUMBER_MODE);

    if (spec.attributes) {
      contains.push({ scope: 'meta', begin: '@[a-zA-Z_][\\w.]*' });
    }
    if (spec.preprocessor) {
      contains.push({ scope: 'meta', begin: '#[a-zA-Z_][\\w]*' });
    }
    if (spec.variables) {
      contains.push({ scope: 'variable', begin: '\\$[a-zA-Z_][\\w]*' });
    }
    if (spec.symbols) {
      contains.push({ scope: 'operator', match: spec.symbols });
    }

    contains.push({
      scope: 'title.function',
      begin: '[a-zA-Z_][\\w-]*(?=\\s*\\()',
    });

    return {
      name: spec.name,
      aliases: spec.aliases ? [...spec.aliases] : undefined,
      case_insensitive: spec.caseInsensitive ?? false,
      keywords: {
        $pattern: spec.lexemes ?? /[a-zA-Z_$][a-zA-Z0-9_$-]*/,
        keyword: [...spec.keywords],
        ...(spec.types?.length ? { type: [...spec.types] } : {}),
        ...(spec.literals?.length ? { literal: [...spec.literals] } : {}),
        ...(spec.builtIns?.length ? { built_in: [...spec.builtIns] } : {}),
      },
      contains,
    };
  };
}
