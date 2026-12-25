/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { highlightCode, listSyntaxLanguages, resolveSyntaxLanguage } from '@kgx/ui';
import type { DocumentFormat, DocumentMode } from './types.js';

export interface LanguageOption {
  readonly id: string;
  readonly label: string;
  readonly extensions: readonly string[];
}

export const POPULAR_LANGUAGES: readonly LanguageOption[] = [
  { id: 'plaintext', label: 'Plain Text', extensions: ['txt', 'text', 'log'] },
  { id: 'markdown', label: 'Markdown', extensions: ['md', 'markdown', 'mdx'] },
  { id: 'typescript', label: 'TypeScript', extensions: ['ts', 'tsx', 'mts', 'cts'] },
  { id: 'javascript', label: 'JavaScript', extensions: ['js', 'jsx', 'mjs', 'cjs'] },
  { id: 'python', label: 'Python', extensions: ['py', 'pyw', 'pyi'] },
  { id: 'rust', label: 'Rust', extensions: ['rs'] },
  { id: 'go', label: 'Go', extensions: ['go'] },
  { id: 'c', label: 'C', extensions: ['c', 'h'] },
  { id: 'cpp', label: 'C++', extensions: ['cpp', 'cc', 'cxx', 'hpp', 'hh'] },
  { id: 'java', label: 'Java', extensions: ['java'] },
  { id: 'kotlin', label: 'Kotlin', extensions: ['kt', 'kts'] },
  { id: 'swift', label: 'Swift', extensions: ['swift'] },
  { id: 'csharp', label: 'C#', extensions: ['cs'] },
  { id: 'ruby', label: 'Ruby', extensions: ['rb'] },
  { id: 'php', label: 'PHP', extensions: ['php'] },
  { id: 'xml', label: 'HTML / XML', extensions: ['html', 'htm', 'xml', 'svg', 'xhtml'] },
  { id: 'css', label: 'CSS', extensions: ['css'] },
  { id: 'scss', label: 'SCSS', extensions: ['scss', 'sass'] },
  { id: 'json', label: 'JSON', extensions: ['json', 'jsonc'] },
  { id: 'yaml', label: 'YAML', extensions: ['yaml', 'yml'] },
  { id: 'toml', label: 'TOML', extensions: ['toml'] },
  { id: 'sql', label: 'SQL', extensions: ['sql'] },
  { id: 'bash', label: 'Shell / Bash', extensions: ['sh', 'bash', 'zsh'] },
  { id: 'dockerfile', label: 'Dockerfile', extensions: ['dockerfile'] },
  { id: 'makefile', label: 'Makefile', extensions: ['mk'] },
  { id: 'lua', label: 'Lua', extensions: ['lua'] },
  { id: 'zig', label: 'Zig', extensions: ['zig'] },
  { id: 'wgsl', label: 'WGSL', extensions: ['wgsl'] },
  { id: 'glsl', label: 'GLSL', extensions: ['glsl', 'vert', 'frag'] },
  { id: 'graphql', label: 'GraphQL', extensions: ['graphql', 'gql'] },
  { id: 'nix', label: 'Nix', extensions: ['nix'] },
  { id: 'diff', label: 'Diff / Patch', extensions: ['diff', 'patch'] },
  { id: 'ini', label: 'INI / Config', extensions: ['ini', 'conf', 'cfg', 'env'] },
];

const LABELS = new Map<string, string>(POPULAR_LANGUAGES.map((item) => [item.id, item.label]));

export function languageLabel(id: string | undefined): string {
  if (!id || id === 'plaintext') return 'Plain Text';
  const known = LABELS.get(id);
  if (known) return known;
  return id.charAt(0).toUpperCase() + id.slice(1);
}

/** Returns all available languages with popular ones sorted first. */
export function allLanguages(): readonly { readonly id: string; readonly label: string }[] {
  const seen = new Set<string>(POPULAR_LANGUAGES.map((item) => item.id));
  const rest = listSyntaxLanguages()
    .filter((id) => !seen.has(id))
    .toSorted()
    .map((id) => ({ id, label: languageLabel(id) }));
  return [...POPULAR_LANGUAGES.map(({ id, label }) => ({ id, label })), ...rest];
}

export interface DetectionResult {
  readonly mode: DocumentMode;
  readonly format: DocumentFormat;
  readonly language: string;
  readonly confidence: 'filename' | 'shebang' | 'heuristic' | 'auto' | 'default';
}

const RICH_EXTENSIONS = new Set(['rtf', 'docx', 'doc', 'odt']);
const HTML_EXTENSIONS = new Set(['html', 'htm', 'xhtml']);
const MARKDOWN_EXTENSIONS = new Set(['md', 'markdown', 'mdx']);
const PLAIN_EXTENSIONS = new Set(['txt', 'text', 'log']);

const EXTRA_FILENAMES: Readonly<Record<string, string>> = {
  '.bashrc': 'bash',
  '.zshrc': 'bash',
  '.profile': 'bash',
  '.env': 'ini',
  '.gitignore': 'ini',
  '.editorconfig': 'ini',
  'cargo.toml': 'toml',
  'package.json': 'json',
  'tsconfig.json': 'json',
  'cmakelists.txt': 'cmake',
};

const SHEBANG_MAP: readonly (readonly [RegExp, string])[] = [
  [/python[23]?/, 'python'],
  [/node|deno|bun/, 'javascript'],
  [/ts-node|tsx/, 'typescript'],
  [/bash|zsh|sh|ksh|dash/, 'bash'],
  [/ruby/, 'ruby'],
  [/perl/, 'perl'],
  [/php/, 'php'],
  [/lua/, 'lua'],
  [/pwsh|powershell/, 'powershell'],
  [/fish/, 'fish'],
];

function detectShebang(content: string): string | null {
  const first = content.split(/\r?\n/, 1)[0]?.trim() ?? '';
  if (!first.startsWith('#!')) return null;
  for (const [pattern, lang] of SHEBANG_MAP) {
    if (pattern.test(first)) return lang;
  }
  return 'bash';
}

/** Score-based content heuristics to cleanly distinguish code & markdown from normal prose. */
function detectByContent(
  source: string,
): { readonly language: string; readonly score: number } | null {
  const sample = source.slice(0, 8000);
  const trimmed = sample.trim();
  if (trimmed.length < 6) return null;

  // 1. Strict JSON check
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed === 'object' && parsed !== null) {
        return { language: 'json', score: 10 };
      }
    } catch {
      // Fall through to partial/JS heuristics
    }
  }

  // 2. HTML / XML
  if (
    /^<!doctype\s+html/i.test(trimmed) ||
    /<(html|head|body|div|section|script|style)\b/i.test(sample)
  ) {
    return { language: 'xml', score: 9 };
  }
  if (/^<\?xml\b/i.test(trimmed) || /^<svg\b/i.test(trimmed)) {
    return { language: 'xml', score: 9 };
  }

  // 3. Language-specific strong signals
  const rules: readonly (readonly [string, readonly RegExp[]])[] = [
    [
      'rust',
      [
        /\bpub\s+(fn|struct|enum|trait|mod|type)\b/,
        /\bfn\s+\w+\s*\([^)]*\)\s*(->|\{)/,
        /\blet\s+mut\s+\w+/,
        /\bimpl(?:<[^>]+>)?\s+\w+/,
        /\buse\s+[a-z_][\w:]*::/,
        /#\[derive\(/,
      ],
    ],
    [
      'typescript',
      [
        /\b(export\s+)?(interface|type)\s+[A-Z]\w*\s*[=<{]/,
        /\b(const|let|var)\s+\w+\s*:\s*(string|number|boolean|readonly|Record|Array)\b/,
        /\bfunction\s+\w+\s*(?:<[^>]+>)?\([^)]*:\s*[\w<>[\]| ]+\)/,
        /\bimport\s+type\s+\{/,
        /\bas\s+const\b/,
      ],
    ],
    [
      'javascript',
      [
        /\bimport\s+[\w*{},\s]+\s+from\s+['"][^'"]+['"]/,
        /\bexport\s+(default\s+)?(function|const|class|async)\b/,
        /\b(const|let)\s+\w+\s*=\s*(async\s*)?\([^)]*\)\s*=>/,
        /\bconsole\.(log|warn|error)\(/,
        /\bdocument\.(querySelector|getElementById|createElement)\(/,
      ],
    ],
    [
      'python',
      [
        /^def\s+\w+\s*\([^)]*\)\s*(->\s*[^:]+)?:/m,
        /^class\s+\w+(?:\([^)]*\))?:/m,
        /^from\s+[\w.]+\s+import\s+/m,
        /\bif\s+__name__\s*==\s*['"]__main__['"]\s*:/,
        /^\s*(elif|except|finally)\b.*:/m,
      ],
    ],
    [
      'go',
      [
        /^package\s+[a-z]\w*\s*$/m,
        /^func\s+(\([^)]+\)\s*)?\w+\s*\(/m,
        /\b\w+\s*:=\s*/,
        /\bfmt\.(Println|Printf|Sprintf)\(/,
      ],
    ],
    [
      'cpp',
      [
        /^#include\s*<[\w./]+>/m,
        /\bstd::(string|vector|cout|endl|unique_ptr|map)\b/,
        /\btemplate\s*<typename\b/,
        /\b(int|void)\s+main\s*\(/,
      ],
    ],
    [
      'sql',
      [
        /\bSELECT\b[\s\S]{1,120}\bFROM\b/i,
        /\bCREATE\s+(TABLE|INDEX|VIEW)\b/i,
        /\bINSERT\s+INTO\b/i,
        /\bALTER\s+TABLE\b/i,
      ],
    ],
    [
      'css',
      [
        /^[.#@]?[\w-][\w\s,.:>+~[\]="'()-]*\{\s*\n?\s*[\w-]+\s*:\s*[^;{}]+;/m,
        /@(media|keyframes|import|layer)\b/,
      ],
    ],
    ['toml', [/^\[[\w.-]+\]\s*$/m, /^[\w-]+\s*=\s*("[^"]*"|'[^']*'|true|false|\d+|\[)/m]],
    ['yaml', [/^---\s*$/m, /^[\w-]+:\s*(\n[ \t]+[\w-]+:\s*|\n[ \t]+-\s+)/m]],
    [
      'bash',
      [
        /\bexport\s+[A-Z_]\w*=/,
        /\bif\s+\[\[?\s+.*\s+\]\]?;\s*then\b/,
        /\b(echo|grep|awk|sed|chmod|mkdir)\s+/,
        /\bfi\s*$/m,
      ],
    ],
    [
      'markdown',
      [
        /^#{1,6}\s+\S/m,
        /^```[\w-]*\s*$/m,
        /^[-*+]\s+\[[ xX]\]\s+\S/m,
        /\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)/,
        /\*\*[^*\n]+\*\*/,
        /^\|.+\|\s*\n\|[\s:|-]+\|/m,
      ],
    ],
  ];

  let best: { language: string; score: number } | null = null;
  for (const [language, patterns] of rules) {
    let score = 0;
    for (const pattern of patterns) {
      if (pattern.test(sample)) score += 2;
    }
    if (score >= 4 && (!best || score > best.score)) {
      best = { language, score };
    }
  }
  if (best) return best;

  // Single strong syntax signal for concise snippets (e.g. a 1-3 line snippet)
  if (
    /^#{1,3}\s+\S/m.test(sample) &&
    (/\*\*[^*]+\*\*/.test(sample) || /^[-*]\s+\S/m.test(sample))
  ) {
    return { language: 'markdown', score: 4 };
  }
  if (/^#include\s*[<"]/m.test(sample)) return { language: 'c', score: 4 };
  if (/^(import|export)\s+.*\bfrom\s+['"]/.test(trimmed))
    return { language: 'javascript', score: 4 };
  if (/^(def|class)\s+\w+.*:/m.test(sample)) return { language: 'python', score: 4 };
  if (/^fn\s+\w+\s*\(/m.test(sample) && /\{\s*$/m.test(sample))
    return { language: 'rust', score: 4 };

  // Fallback to highlight.js auto-detection only for clearly structured code (high punctuation/braces)
  const codeLike = /[{}();=<>[\]]/.test(sample) && sample.split('\n').length >= 2;
  if (codeLike) {
    const auto = highlightCode(sample);
    if (auto.language && auto.language !== 'plaintext') {
      const nonPlain = auto.lines.flat().filter((tok) => tok.role !== 'plain').length;
      if (nonPlain >= 6) {
        return { language: auto.language, score: 3 };
      }
    }
  }

  return null;
}

/** Extracts lowercase extension without dot, or empty string. */
export function extensionOf(fileName: string): string {
  const base = fileName.trim().split('/').pop()?.toLowerCase() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1) : '';
}

/**
 * Determines the best mode, format and syntax language from filename and content.
 * Plain files whose content clearly looks like code or Markdown automatically upgrade to `code` mode.
 */
export function detectDocument(fileName: string, content: string): DetectionResult {
  const base = fileName.trim().split('/').pop()?.toLowerCase() ?? '';
  const ext = extensionOf(base);

  if (RICH_EXTENSIONS.has(ext)) {
    return {
      mode: 'rich',
      format: ext as DocumentFormat,
      language: 'plaintext',
      confidence: 'filename',
    };
  }
  if (HTML_EXTENSIONS.has(ext)) {
    return { mode: 'rich', format: 'html', language: 'xml', confidence: 'filename' };
  }
  if (MARKDOWN_EXTENSIONS.has(ext)) {
    return { mode: 'code', format: 'md', language: 'markdown', confidence: 'filename' };
  }

  const direct = EXTRA_FILENAMES[base];
  if (direct) {
    return { mode: 'code', format: 'code', language: direct, confidence: 'filename' };
  }

  if (ext !== '' && !PLAIN_EXTENSIONS.has(ext)) {
    const resolved = resolveSyntaxLanguage(undefined, base);
    if (resolved && resolved !== 'plaintext') {
      return { mode: 'code', format: 'code', language: resolved, confidence: 'filename' };
    }
  }

  // Also check extensionless files like `Makefile`, `Dockerfile`, `Justfile`
  if (ext === '' && base !== '') {
    const resolved = resolveSyntaxLanguage(undefined, base);
    if (resolved && resolved !== 'plaintext') {
      return { mode: 'code', format: 'code', language: resolved, confidence: 'filename' };
    }
  }

  // Shebang detection works even for `.txt` or untitled files
  const shebang = detectShebang(content);
  if (shebang) {
    return { mode: 'code', format: 'code', language: shebang, confidence: 'shebang' };
  }

  // Content heuristic detection (automatically detects code or Markdown in untitled / .txt files!)
  const heuristic = detectByContent(content);
  if (heuristic) {
    const isMd = heuristic.language === 'markdown';
    return {
      mode: 'code',
      format: isMd ? 'md' : 'code',
      language: heuristic.language,
      confidence: heuristic.score >= 4 ? 'heuristic' : 'auto',
    };
  }

  return { mode: 'plain', format: 'txt', language: 'plaintext', confidence: 'default' };
}

/** Detects dominant line ending in source text. */
export function detectLineEnding(source: string): 'lf' | 'crlf' {
  const crlf = (source.match(/\r\n/g) ?? []).length;
  const lf = (source.match(/(?<!\r)\n/g) ?? []).length;
  return crlf > lf ? 'crlf' : 'lf';
}
