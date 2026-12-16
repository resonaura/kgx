/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import hljs from 'highlight.js';
import type { LanguageFn } from 'highlight.js';
import { tokenizeGeneric } from './generic.js';
import { buildGrammar, type DeclarativeGrammarSpec } from './grammar-builder.js';
import { LEGACY_GRAMMAR_SPECS } from './legacy-languages.js';
import { MODERN_GRAMMAR_SPECS } from './modern-languages.js';
import type { HighlightResult, SyntaxToken, SyntaxTokenRole } from './types.js';

interface HljsAstNode {
  readonly scope?: string;
  readonly children?: readonly (string | HljsAstNode)[];
}

const FILE_NAME_ALIASES: Readonly<Record<string, string>> = {
  dockerfile: 'dockerfile',
  containerfile: 'dockerfile',
  makefile: 'makefile',
  gnumakefile: 'makefile',
  cmakelists: 'cmake',
  justfile: 'just',
  rakefile: 'ruby',
  gemfile: 'ruby',
  podfile: 'ruby',
  vagrantfile: 'ruby',
  fastfile: 'ruby',
};

const EXT_ALIASES: Readonly<Record<string, string>> = {
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  rs: 'rust',
  py: 'python',
  pyw: 'python',
  rb: 'ruby',
  go: 'go',
  swift: 'swift',
  kt: 'kotlin',
  kts: 'kotlin',
  java: 'java',
  cs: 'csharp',
  fs: 'fsharp',
  fsx: 'fsharp',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  c: 'c',
  h: 'c',
  m: 'objectivec',
  mm: 'objectivec',
  hs: 'haskell',
  lhs: 'haskell',
  ml: 'ocaml',
  mli: 'ocaml',
  re: 'reasonml',
  rei: 'reasonml',
  erl: 'erlang',
  hrl: 'erlang',
  ex: 'elixir',
  exs: 'elixir',
  clj: 'clojure',
  cljs: 'clojure',
  cljc: 'clojure',
  scm: 'scheme',
  rkt: 'scheme',
  lsp: 'lisp',
  el: 'lisp',
  f: 'fortran',
  for: 'fortran',
  f77: 'fortran',
  f90: 'fortran',
  f95: 'fortran',
  f03: 'fortran',
  pas: 'delphi',
  pp: 'delphi',
  dpr: 'delphi',
  adb: 'ada',
  ads: 'ada',
  ada: 'ada',
  cob: 'cobol',
  cbl: 'cobol',
  cpy: 'cobol',
  abap: 'abap',
  rpgle: 'rpgle',
  sqlrpgle: 'rpgle',
  jcl: 'jcl',
  pli: 'pli',
  pl1: 'pli',
  alg: 'algol',
  sim: 'simula',
  sno: 'snobol',
  mps: 'mumps',
  rexx: 'rexx',
  rex: 'rexx',
  mod: 'modula2',
  def: 'modula2',
  ob2: 'oberon',
  e: 'eiffel',
  fth: 'forth',
  '4th': 'forth',
  apl: 'apl',
  ijs: 'j',
  cfm: 'coldfusion',
  cfc: 'coldfusion',
  prg: 'foxpro',
  ps: 'postscript',
  eps: 'postscript',
  lgo: 'logo',
  reb: 'rebol',
  red: 'red',
  zig: 'zig',
  wgsl: 'wgsl',
  glsl: 'glsl',
  vert: 'glsl',
  frag: 'glsl',
  comp: 'glsl',
  hlsl: 'hlsl',
  fx: 'hlsl',
  metal: 'metal',
  msl: 'metal',
  sol: 'solidity',
  vy: 'vyper',
  move: 'move',
  cairo: 'cairo',
  gleam: 'gleam',
  odin: 'odin',
  mojo: 'mojo',
  hare: 'hare',
  roc: 'roc',
  mbt: 'moonbit',
  lean: 'lean',
  idr: 'idris',
  agda: 'agda',
  typ: 'typst',
  cue: 'cue',
  rego: 'rego',
  tf: 'hcl',
  tfvars: 'hcl',
  hcl: 'hcl',
  bicep: 'bicep',
  pkl: 'pkl',
  prisma: 'prisma',
  kdl: 'kdl',
  nu: 'nushell',
  fish: 'fish',
  wit: 'wit',
  toml: 'toml',
  yaml: 'yaml',
  yml: 'yaml',
  json: 'json',
  jsonc: 'json',
  xml: 'xml',
  html: 'xml',
  svg: 'xml',
  svelte: 'svelte',
  astro: 'astro',
  vue: 'vue',
  css: 'css',
  scss: 'scss',
  less: 'less',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  bat: 'dos',
  cmd: 'dos',
  asm: 'x86asm',
  s: 'x86asm',
  nasm: 'x86asm',
  ll: 'llvm',
  wat: 'wasm',
  wast: 'wasm',
  bf: 'brainfuck',
  vhd: 'vhdl',
  vhdl: 'vhdl',
  sv: 'verilog',
  tex: 'latex',
  sty: 'latex',
  md: 'markdown',
  mdx: 'markdown',
  diff: 'diff',
  patch: 'diff',
  proto: 'protobuf',
  graphql: 'graphql',
  gql: 'graphql',
  nix: 'nix',
  lua: 'lua',
  pl: 'perl',
  pm: 'perl',
  php: 'php',
  r: 'r',
  jl: 'julia',
  jlx: 'julia',
  nim: 'nim',
  cr: 'crystal',
  dart: 'dart',
  scala: 'scala',
  sc: 'scala',
  groovy: 'groovy',
  gradle: 'groovy',
  vb: 'vbnet',
  vbs: 'vbscript',
  tcl: 'tcl',
  awk: 'awk',
  pro: 'prolog',
  st: 'smalltalk',
  v: 'v',
  d: 'd',
  hx: 'haxe',
  coffeescript: 'coffeescript',
  coffee: 'coffeescript',
  cmake: 'cmake',
  just: 'just',
  b98: 'befunge',
  lol: 'lolcode',
  ws: 'whitespace',
  ick: 'intercal',
};

let initialized = false;

function ensureInitialized(): void {
  if (initialized) return;
  initialized = true;
  const registerGroup = (specs: readonly DeclarativeGrammarSpec[]) => {
    for (const spec of specs) {
      if (!hljs.getLanguage(spec.name)) {
        hljs.registerLanguage(spec.name, buildGrammar(spec));
      }
      if (spec.aliases?.length) {
        hljs.registerAliases([...spec.aliases], { languageName: spec.name });
      }
    }
  };
  registerGroup(LEGACY_GRAMMAR_SPECS);
  registerGroup(MODERN_GRAMMAR_SPECS);
  hljs.registerAliases(['pas', 'turbo-pascal'], { languageName: 'delphi' });
  hljs.registerAliases(['jsx'], { languageName: 'javascript' });
  hljs.registerAliases(['tsx'], { languageName: 'typescript' });
  hljs.registerAliases(['asm'], { languageName: 'x86asm' });
  hljs.registerAliases(['wat', 'wast'], { languageName: 'wasm' });
  hljs.registerAliases(['f90', 'f95', 'f77', 'f03'], { languageName: 'fortran' });
}

function scopeToRole(scope: string | undefined, parentRole: SyntaxTokenRole): SyntaxTokenRole {
  if (!scope) return parentRole;
  if (scope.startsWith('comment')) return 'comment';
  if (scope === 'doctag' || scope.startsWith('meta')) return 'macro';
  if (scope === 'keyword' || scope.startsWith('keyword.')) return 'keyword';
  if (scope === 'type' || scope.startsWith('title.class')) return 'type';
  if (scope === 'built_in') return 'type';
  if (scope.startsWith('title.function') || scope === 'title') return 'function';
  if (scope === 'string' || scope.startsWith('char')) return 'string';
  if (scope === 'regexp') return 'regexp';
  if (scope === 'number') return 'number';
  if (scope === 'literal' || scope === 'symbol') return 'constant';
  if (scope === 'attr' || scope === 'attribute' || scope === 'property' || scope === 'section') {
    return 'property';
  }
  if (scope.startsWith('variable') || scope === 'params' || scope === 'subst') return 'variable';
  if (scope === 'tag' || scope === 'name' || scope.startsWith('selector-')) return 'tag';
  if (scope === 'operator') return 'operator';
  if (scope === 'punctuation') return 'punctuation';
  if (scope === 'addition') return 'added';
  if (scope === 'deletion') return 'removed';
  if (scope === 'link') return 'regexp';
  return parentRole;
}

function collectAstTokens(
  node: string | HljsAstNode,
  inheritedRole: SyntaxTokenRole,
  out: SyntaxToken[],
): void {
  if (typeof node === 'string') {
    if (node.length > 0) out.push({ role: inheritedRole, text: node });
    return;
  }
  const role = scopeToRole(node.scope, inheritedRole);
  if (!node.children) return;
  for (const child of node.children) {
    collectAstTokens(child, role, out);
  }
}

function readEmitterRoot(result: unknown): HljsAstNode | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const rec = result as { readonly _emitter?: { readonly rootNode?: HljsAstNode } };
  return rec._emitter?.rootNode;
}

function splitTokensIntoLines(tokens: readonly SyntaxToken[]): readonly (readonly SyntaxToken[])[] {
  const lines: SyntaxToken[][] = [[]];
  for (const tok of tokens) {
    const normalized = tok.text.replace(/\r\n/g, '\n').replace(/\t/g, '  ');
    const parts = normalized.split('\n');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) lines.push([]);
      const segment = parts[i]!;
      if (!segment) continue;
      const line = lines[lines.length - 1]!;
      const prev = line[line.length - 1];
      if (prev && prev.role === tok.role) {
        line[line.length - 1] = { role: prev.role, text: prev.text + segment };
      } else {
        line.push({ role: tok.role, text: segment });
      }
    }
  }
  return lines;
}

/** Registers an additional custom `highlight.js` language definition in KGX's global registry. */
export function registerSyntaxLanguage(name: string, definition: LanguageFn): void {
  ensureInitialized();
  hljs.registerLanguage(name, definition);
}

/** Lists all built-in + KGX rare/legacy/modern language IDs currently registered. */
export function listSyntaxLanguages(): readonly string[] {
  ensureInitialized();
  return hljs.listLanguages();
}

/** Resolves an explicit language hint or filename extension to a registered language ID. */
export function resolveSyntaxLanguage(language?: string, fileName?: string): string | undefined {
  ensureInitialized();
  if (language) {
    const clean = language.trim().toLowerCase();
    if (clean === 'text' || clean === 'plain' || clean === 'plaintext' || clean === 'txt') {
      return 'plaintext';
    }
    if (hljs.getLanguage(clean)) return clean;
    const mapped = EXT_ALIASES[clean];
    if (mapped && hljs.getLanguage(mapped)) return mapped;
    return clean || undefined;
  }
  if (fileName) {
    const base = fileName.trim().split('/').pop()?.toLowerCase() ?? '';
    const direct = FILE_NAME_ALIASES[base.replace(/\..*$/, '')];
    if (direct && hljs.getLanguage(direct)) return direct;
    const dot = base.lastIndexOf('.');
    if (dot >= 0) {
      const ext = base.slice(dot + 1);
      const mapped = EXT_ALIASES[ext] ?? ext;
      if (hljs.getLanguage(mapped)) return mapped;
      return ext;
    }
  }
  return undefined;
}

/**
 * Tokenizes source code into per-line semantic `SyntaxToken[]` arrays across 250+ built-in,
 * rare, legacy, and modern languages, plus automatic heuristic highlighting for any unknown DSL.
 */
export function highlightCode(
  code: string,
  options: { readonly language?: string; readonly fileName?: string } = {},
): HighlightResult {
  ensureInitialized();
  const normalizedCode = code.replace(/\r\n/g, '\n');
  if (!normalizedCode) {
    return { language: resolveSyntaxLanguage(options.language, options.fileName), lines: [[]] };
  }

  const resolvedLang = resolveSyntaxLanguage(options.language, options.fileName);
  if (resolvedLang === 'plaintext') {
    return {
      language: 'plaintext',
      lines: splitTokensIntoLines([{ role: 'plain', text: normalizedCode }]),
    };
  }

  if (resolvedLang && hljs.getLanguage(resolvedLang)) {
    const result = hljs.highlight(normalizedCode, { language: resolvedLang, ignoreIllegals: true });
    const root = readEmitterRoot(result);
    if (root) {
      const flat: SyntaxToken[] = [];
      collectAstTokens(root, 'plain', flat);
      if (flat.some((tok) => tok.role !== 'plain')) {
        return { language: resolvedLang, lines: splitTokensIntoLines(flat) };
      }
    }
  }

  if (!resolvedLang) {
    const auto = hljs.highlightAuto(normalizedCode);
    const root = readEmitterRoot(auto);
    if (root && auto.relevance > 2) {
      const flat: SyntaxToken[] = [];
      collectAstTokens(root, 'plain', flat);
      if (flat.some((tok) => tok.role !== 'plain')) {
        return { language: auto.language, lines: splitTokensIntoLines(flat) };
      }
    }
  }

  // Fallback generic structural lexer so even unknown, exotic, or proprietary languages highlight cleanly.
  const genericTokens = tokenizeGeneric(normalizedCode);
  return {
    language: resolvedLang,
    lines: splitTokensIntoLines(genericTokens),
  };
}
