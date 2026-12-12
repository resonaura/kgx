/* SPDX-License-Identifier: Apache-2.0. */
// Literal defaults a component gives its props in its own parameter list:
// `function Button({ variant = 'plain', size = 'md' })`. Computed defaults are left out.
import type { Expression, Node } from 'typescript/unstable/ast';
import type { JsonValue } from './schema.js';

export type AstApi = typeof import('typescript/unstable/ast') &
  typeof import('typescript/unstable/ast/is');

/** The function a component is: a declaration, an arrow, or the one `memo`/`forwardRef` wrap. */
function componentFunction(ast: AstApi, node: Node | undefined): Node | undefined {
  if (!node) return undefined;
  if (
    ast.isFunctionDeclaration(node) ||
    ast.isArrowFunction(node) ||
    ast.isFunctionExpression(node)
  )
    return node;
  if (ast.isVariableDeclaration(node)) return componentFunction(ast, node.initializer);
  if (ast.isCallExpression(node)) {
    for (const argument of node.arguments) {
      const found = componentFunction(ast, argument);
      if (found) return found;
    }
  }
  return undefined;
}

function literal(ast: AstApi, node: Expression | undefined): JsonValue | undefined {
  if (!node) return undefined;
  if (ast.isStringLiteral(node) || ast.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ast.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ast.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ast.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ast.SyntaxKind.NullKeyword) return null;
  if (
    ast.isPrefixUnaryExpression(node) &&
    node.operator === ast.SyntaxKind.MinusToken &&
    ast.isNumericLiteral(node.operand)
  )
    return -Number(node.operand.text);
  if (ast.isArrayLiteralExpression(node)) {
    const items: JsonValue[] = [];
    for (const element of node.elements) {
      const item = literal(ast, element);
      if (item === undefined) return undefined;
      items.push(item);
    }
    return items;
  }
  return undefined;
}

/** Prop name → literal default, from the first parameter's object destructuring. */
export function destructuredDefaults(
  ast: AstApi,
  declaration: Node | undefined,
): Map<string, JsonValue> {
  const defaults = new Map<string, JsonValue>();
  const fn = componentFunction(ast, declaration);
  const parameter =
    fn && (ast.isFunctionDeclaration(fn) || ast.isArrowFunction(fn) || ast.isFunctionExpression(fn))
      ? fn.parameters[0]
      : undefined;
  if (!parameter || !ast.isObjectBindingPattern(parameter.name)) return defaults;
  for (const element of parameter.name.elements) {
    const key = element.propertyName ?? element.name;
    const name = key && (ast.isIdentifier(key) || ast.isStringLiteral(key)) ? key.text : undefined;
    const value = literal(ast, element.initializer);
    if (name !== undefined && value !== undefined) defaults.set(name, value);
  }
  return defaults;
}
