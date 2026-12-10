/* SPDX-License-Identifier: GPL-3.0-or-later. */

import {
  SolidMaterial,
  autoLength,
  corners,
  mergeStyleSpecs,
  parseColorInput,
  pct,
  px,
  rem,
  vh,
  vw,
  type LayoutStyle,
  type LengthValue,
  type UiStyleSpec,
} from '@kazumigx/ir';
import { CssSyntaxError, parse, type ChildNode, type Declaration } from 'postcss';
import { Exception, compileString } from 'sass';
import { TailwindAstCompiler } from './tailwind-parser.js';

export interface StylesheetDiagnostic {
  readonly code:
    | 'syntax-error'
    | 'sass-warning'
    | 'unsupported-rule'
    | 'unsupported-declaration'
    | 'unsupported-utility';
  readonly message: string;
  readonly location?: {
    readonly line: number;
    readonly column: number;
    readonly source: 'input' | 'expanded-css';
  };
}

export interface CompiledStylesheetRule {
  readonly selectors: readonly string[];
  readonly style: UiStyleSpec;
}

export interface StylesheetCompilation {
  readonly rules: readonly CompiledStylesheetRule[];
  readonly diagnostics: readonly StylesheetDiagnostic[];
}

const units = new Map<string, (amount: number) => LengthValue>([
  ['px', px],
  ['%', pct],
  ['rem', rem],
  ['vw', vw],
  ['vh', vh],
]);
const dimensions = new Map<string, keyof LayoutStyle>([
  ['width', 'width'],
  ['min-width', 'minWidth'],
  ['max-width', 'maxWidth'],
  ['height', 'height'],
  ['min-height', 'minHeight'],
  ['max-height', 'maxHeight'],
  ['gap', 'gap'],
  ['row-gap', 'rowGap'],
  ['column-gap', 'columnGap'],
] as const);
const numeric = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

function length(value: string, allowNegative = false): LengthValue | undefined {
  const match = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(px|%|rem|vw|vh)?$/i.exec(value);
  if (!match) return undefined;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || (!allowNegative && amount < 0)) return undefined;
  const fromUnit = units.get(match[2]?.toLowerCase() ?? '');
  return fromUnit ? fromUnit(amount) : amount === 0 ? px(0) : undefined;
}

function color(value: string) {
  if (value.toLowerCase() === 'transparent') return { kind: 'transparent' } as const;
  if (value.startsWith('#') && !/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(value)) {
    return undefined;
  }
  const fallback = { kind: 'transparent' } as const;
  const parsed = parseColorInput(value, fallback);
  return parsed.kind === 'rgba' && [parsed.r, parsed.g, parsed.b, parsed.a].every(Number.isFinite)
    ? parsed
    : undefined;
}

function declaration(node: Declaration): UiStyleSpec | undefined {
  if (node.important) return undefined;
  const property = node.prop.toLowerCase();
  const value = node.value.trim();
  const dimension = dimensions.get(property);
  if (dimension) {
    const parsed =
      value === 'auto' && (dimension === 'width' || dimension === 'height')
        ? autoLength
        : length(value);
    return parsed && { layout: { [dimension]: parsed } };
  }

  switch (property) {
    case 'display': {
      const display = (['flex', 'inline-flex', 'grid', 'block', 'none'] as const).find(
        (item) => item === value.toLowerCase(),
      );
      return display && { layout: { display } };
    }
    case 'flex-direction': {
      const direction = (['row', 'column', 'row-reverse', 'column-reverse'] as const).find(
        (item) => item === value.toLowerCase(),
      );
      return direction && { layout: { direction } };
    }
    case 'padding':
    case 'margin': {
      const lengths = value.split(/\s+/).map((item) => length(item, property === 'margin'));
      const [top, right = top, bottom = top, left = right] = lengths;
      if (lengths.length > 4 || lengths.includes(undefined) || !top) return undefined;
      return { layout: { [property]: { top, right, bottom, left } } };
    }
    case 'opacity': {
      const amount = Number(value);
      if (numeric.test(value) && Number.isFinite(amount)) {
        return { opacity: Math.min(1, Math.max(0, amount)) };
      }
      return undefined;
    }
    case 'border-radius': {
      const radius = length(value);
      return radius?.unit === 'px' ? { corners: corners(radius.value) } : undefined;
    }
    case 'font-size': {
      const size = length(value);
      return size?.unit === 'px' ? { typography: { size: size.value } } : undefined;
    }
    case 'color':
    case 'background-color': {
      const parsed = color(value);
      if (!parsed) return undefined;
      return property === 'color'
        ? { typography: { color: parsed } }
        : { material: new SolidMaterial(parsed) };
    }
    default:
      return undefined;
  }
}

/** Converts a stylesheet string into ordered rules. Selectors are retained for the caller. */
export function compileStylesheet(
  input: string,
  format: 'css' | 'scss' = 'css',
): StylesheetCompilation {
  const rules: CompiledStylesheetRule[] = [];
  const diagnostics: StylesheetDiagnostic[] = [];
  const source = format === 'scss' ? 'expanded-css' : 'input';
  const tailwind = new TailwindAstCompiler();

  function report(code: StylesheetDiagnostic['code'], message: string, node: ChildNode) {
    const start = node.source?.start;
    diagnostics.push({
      code,
      message,
      ...(start && { location: { line: start.line, column: start.column, source } }),
    });
  }

  try {
    const css =
      format === 'scss'
        ? compileString(input, {
            charset: false,
            loadPaths: [],
            logger: {
              warn(message, { span }) {
                diagnostics.push({
                  code: 'sass-warning',
                  message,
                  ...(span && {
                    location: {
                      line: span.start.line + 1,
                      column: span.start.column + 1,
                      source: 'input',
                    },
                  }),
                });
              },
            },
          }).css
        : input;

    for (const node of parse(css).nodes) {
      if (node.type === 'comment') continue;
      if (node.type !== 'rule') {
        report(
          'unsupported-rule',
          node.type === 'atrule' ? `Unsupported @${node.name} rule` : 'Expected a selector rule',
          node,
        );
        continue;
      }

      let style: UiStyleSpec = {};
      for (const child of node.nodes ?? []) {
        if (child.type === 'comment') continue;
        if (child.type === 'atrule' && child.name === 'apply' && !child.nodes) {
          const result = tailwind.compileClassListWithDiagnostics(child.params);
          for (const item of result.diagnostics) {
            report(item.code, `Unsupported @apply utility: ${item.token}`, child);
          }
          style = mergeStyleSpecs(style, result.style);
        } else if (child.type === 'decl') {
          const fragment = declaration(child);
          if (fragment) style = mergeStyleSpecs(style, fragment);
          else
            report(
              'unsupported-declaration',
              `Unsupported declaration: ${child.prop}: ${child.value}${child.important ? ' !important' : ''}`,
              child,
            );
        } else {
          report('unsupported-rule', 'Unsupported nested rule', child);
        }
      }
      rules.push({ selectors: node.selectors, style });
    }
  } catch (error) {
    if (error instanceof CssSyntaxError) {
      diagnostics.push({
        code: 'syntax-error',
        message: error.reason,
        ...(error.line !== undefined &&
          error.column !== undefined && {
            location: { line: error.line, column: error.column, source },
          }),
      });
    } else if (error instanceof Exception) {
      diagnostics.push({
        code: 'syntax-error',
        message: error.sassMessage,
        location: {
          line: error.span.start.line + 1,
          column: error.span.start.column + 1,
          source: 'input',
        },
      });
    } else {
      throw error;
    }
  }
  return { rules, diagnostics };
}
