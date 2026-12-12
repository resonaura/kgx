/* SPDX-License-Identifier: Apache-2.0. */
// TypeScript types → the catalogue's language-neutral types (ADR 0006: primitives, literal unions
// as enums, objects as records, arrays, optional fields). What cannot cross the protocol is
// reported with a reason instead of being dropped.
import type { Project, Signature, Symbol as TsSymbol, Type } from 'typescript/unstable/sync';
import type { AstApi } from './defaults.js';
import type { Field, IdlType } from './schema.js';

export type TypeScriptApi = typeof import('typescript/unstable/sync');
export type Checker = Project['checker'];

export type Unsupported = { readonly unsupported: string };
export type Mapped = { readonly type: IdlType } | Unsupported;

/** A callback's arguments; event objects among them stay in the runtime. */
export interface Callback {
  readonly payload: readonly Field[];
  readonly omitted?: readonly string[];
}

export interface Returns {
  readonly type: IdlType | null;
  readonly async: boolean;
}

const BYTES = new Set(['Uint8Array', 'Uint8ClampedArray', 'ArrayBuffer']);
const ELEMENTS = new Set(['ReactNode', 'ReactElement', 'ReactPortal', 'Element']);
const MAX_DEPTH = 12;

/** Where a declaration lives decides how it is treated: React's own types, the platform, or ours. */
export function declarationFile(symbol: TsSymbol | undefined): string {
  return symbol?.declarations[0]?.path ?? '';
}

export function isReactDeclaration(symbol: TsSymbol | undefined): boolean {
  return /[\\/]node_modules[\\/]@types[\\/]react[\\/]/.test(declarationFile(symbol));
}

/** TypeScript's lib files (`lib.dom.d.ts`, …) and Node's types: values of the platform. */
export function isPlatformDeclaration(symbol: TsSymbol | undefined): boolean {
  const file = declarationFile(symbol);
  return /(^|[\\/])lib\.[\w.]+\.d\.ts$|^bundled:|[\\/]node_modules[\\/]@types[\\/]node[\\/]/.test(
    file,
  );
}

/** The name a type is known by, when it is a named declaration rather than a literal shape. */
function typeName(type: Type): string | undefined {
  const alias = type.getAliasSymbol();
  if (alias && type.getAliasTypeArguments().length === 0) return alias.name;
  const symbol = type.getSymbol();
  if (!symbol || symbol.name.startsWith('__')) return undefined;
  if (type.isTypeReference() && type.getTarget().id !== type.id) return undefined;
  return symbol.name;
}

/** A declaration's place in the sources: the same named type seen from two packages. */
function declarationKey(symbol: TsSymbol | undefined): string | undefined {
  const declaration = symbol?.declarations[0];
  return declaration ? `${declaration.path}#${declaration.index}` : undefined;
}

/** Named types shared by every package in one catalogue. */
export class TypeRegistry {
  readonly types = new Map<string, IdlType>();
  /** Name → the declaration that owns it; a second type with the same name is written inline. */
  readonly owners = new Map<string, string>();
  readonly pending = new Set<string>();
  readonly failures = new Map<string, string>();

  /** Sorted by name, so the catalogue is stable. */
  sorted(): Record<string, IdlType> {
    return Object.fromEntries([...this.types].sort(([a], [b]) => a.localeCompare(b)));
  }
}

export class TypeMapper {
  readonly #ts: TypeScriptApi;
  readonly #ast: AstApi;
  readonly #project: Project;
  readonly #checker: Checker;
  readonly #registry: TypeRegistry;

  constructor(ts: TypeScriptApi, ast: AstApi, project: Project, registry: TypeRegistry) {
    this.#ts = ts;
    this.#ast = ast;
    this.#project = project;
    this.#checker = project.checker;
    this.#registry = registry;
  }

  /** `ReactNode`, `ReactElement`, `JSX.Element`, or a union with one: a subtree. */
  isElement(type: Type): boolean {
    const symbol = type.getAliasSymbol() ?? type.getSymbol();
    if (symbol && isReactDeclaration(symbol) && ELEMENTS.has(symbol.name)) return true;
    return type.isUnionType() && type.getTypes().some((member) => this.isElement(member));
  }

  /** React's own event objects and the DOM's: they cannot leave the runtime. */
  isEventObject(type: Type): boolean {
    const symbol = type.getAliasSymbol() ?? type.getSymbol();
    if (!symbol || !symbol.name.endsWith('Event')) return false;
    return isReactDeclaration(symbol) || isPlatformDeclaration(symbol);
  }

  /** Drops `undefined` and `void` from a union: optionality is the field's, not the type's. */
  withoutUndefined(type: Type): Type[] {
    const { TypeFlags } = this.#ts;
    const members = type.isUnionType() ? [...type.getTypes()] : [type];
    return members.filter((member) => !(member.flags & (TypeFlags.Undefined | TypeFlags.Void)));
  }

  map(type: Type, depth = 0): Mapped {
    if (depth > MAX_DEPTH) return { unsupported: 'a type nested too deeply' };
    const { TypeFlags } = this.#ts;
    const flags = type.flags;
    if (flags & (TypeFlags.Any | TypeFlags.Unknown)) return { type: { kind: 'json' } };
    if (flags & (TypeFlags.String | TypeFlags.TemplateLiteral | TypeFlags.StringMapping))
      return { type: { kind: 'string' } };
    if (flags & TypeFlags.Number) return { type: { kind: 'number' } };
    if (flags & TypeFlags.Boolean) return { type: { kind: 'boolean' } };
    if (flags & (TypeFlags.Null | TypeFlags.Undefined | TypeFlags.Void))
      return { type: { kind: 'null' } };
    if (type.isStringLiteralType() || type.isNumberLiteralType())
      return { type: { kind: 'literal', value: type.value } };
    if (type.isBooleanLiteralType()) return { type: { kind: 'literal', value: type.value } };
    if (flags & (TypeFlags.BigInt | TypeFlags.BigIntLiteral)) return { unsupported: 'a bigint' };
    if (flags & (TypeFlags.ESSymbol | TypeFlags.UniqueESSymbol)) return { unsupported: 'a symbol' };
    if (flags & TypeFlags.Never) return { unsupported: 'never' };
    const react = type.getAliasSymbol() ?? type.getSymbol();
    if (react && isReactDeclaration(react) && /Ref/.test(react.name))
      return { unsupported: `a React ${react.name}` };
    if (this.isElement(type)) return { type: { kind: 'node' } };
    if (type.isTypeParameter()) {
      const constraint = this.#checker.getBaseConstraintOfType(type);
      return constraint && constraint.id !== type.id
        ? this.map(constraint, depth + 1)
        : { type: { kind: 'json' } };
    }
    if (type.isUnionType()) return this.#named(type, () => this.union(type.getTypes(), depth));
    if (type.isIntersectionType() || type.isObjectType())
      return this.#named(type, () => this.#object(type, depth));
    return { unsupported: `the type ${this.#checker.typeToString(type)}` };
  }

  /** Registers a named type once and refers to it, so recursive and shared types stay finite. */
  #named(type: Type, build: () => Mapped): Mapped {
    const registry = this.#registry;
    const name = typeName(type);
    const symbol = type.getAliasSymbol() ?? type.getSymbol();
    const key = declarationKey(symbol);
    if (!name || !key || isPlatformDeclaration(symbol) || isReactDeclaration(symbol))
      return build();
    const owner = registry.owners.get(name);
    if (owner !== undefined && owner !== key) return build();
    if (owner === key) {
      if (registry.pending.has(key) || registry.types.has(name))
        return { type: { kind: 'ref', name } };
      const failure = registry.failures.get(key);
      return failure ? { unsupported: failure } : build();
    }
    registry.owners.set(name, key);
    registry.pending.add(key);
    const built = build();
    registry.pending.delete(key);
    if (!('type' in built)) {
      registry.failures.set(key, built.unsupported);
      return built;
    }
    const { type: described } = built;
    // Primitives and single literals read better inline than as a named alias.
    if (!['record', 'enum', 'union', 'tuple', 'map', 'list'].includes(described.kind)) {
      registry.owners.delete(name);
      return built;
    }
    registry.types.set(name, described);
    return { type: { kind: 'ref', name } };
  }

  union(types: readonly Type[], depth: number): Mapped {
    const { TypeFlags } = this.#ts;
    let members = types.filter(
      (member) => !(member.flags & (TypeFlags.Undefined | TypeFlags.Void)),
    );
    const booleans = members.filter((member) => member.isBooleanLiteralType());
    if (booleans.length === 2) {
      members = members.filter((member) => !member.isBooleanLiteralType());
      if (members.length === 0) return { type: { kind: 'boolean' } };
    }
    if (
      booleans.length !== 2 &&
      members.length > 1 &&
      members.every((member) => member.isStringLiteralType() || member.isNumberLiteralType())
    ) {
      const values = members.map((member) =>
        member.isStringLiteralType() || member.isNumberLiteralType() ? member.value : '',
      );
      return { type: { kind: 'enum', values } };
    }
    // Members that cannot cross are TypeScript's alone (`SurfaceMaterial | MaterialIR` keeps the
    // data form); the union fails only when none can.
    const mapped: IdlType[] = booleans.length === 2 ? [{ kind: 'boolean' }] : [];
    let failure: Unsupported | undefined;
    for (const member of members) {
      const result = this.map(member, depth + 1);
      if ('type' in result) mapped.push(result.type);
      else failure ??= result;
    }
    if (mapped.length === 0) return failure ?? { unsupported: 'an empty union' };
    if (failure && mapped.every((member) => member.kind === 'null')) return failure;
    if (mapped.length === 1 && mapped[0]) return { type: mapped[0] };
    return { type: { kind: 'union', members: mapped } };
  }

  #object(type: Type, depth: number): Mapped {
    const { SignatureKind, SymbolFlags } = this.#ts;
    const checker = this.#checker;
    const symbol = type.getSymbol();
    const name = symbol?.name ?? '';
    if (BYTES.has(name) && isPlatformDeclaration(symbol)) return { type: { kind: 'bytes' } };
    if (isReactDeclaration(type.getAliasSymbol() ?? symbol))
      return { unsupported: `React's ${type.getAliasSymbol()?.name ?? name} inside a value` };
    const [call] = checker.getSignaturesOfType(type, SignatureKind.Call);
    if (call) {
      const callback = this.callback(call, depth + 1);
      return 'payload' in callback ? { type: { kind: 'event', ...callback } } : callback;
    }
    if (checker.getSignaturesOfType(type, SignatureKind.Construct).length > 0)
      return { unsupported: 'a class' };
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      const items: IdlType[] = [];
      for (const argument of type.isTypeReference() ? checker.getTypeArguments(type) : []) {
        const result = this.map(argument, depth + 1);
        if (!('type' in result)) return result;
        items.push(result.type);
      }
      if (checker.isTupleType(type)) return { type: { kind: 'tuple', items } };
      return items[0] ? { type: { kind: 'list', item: items[0] } } : { type: { kind: 'json' } };
    }
    if (symbol && symbol.flags & SymbolFlags.Class)
      return { unsupported: `an instance of the class ${name}` };
    const properties = checker.getPropertiesOfType(type);
    const [index] = checker.getIndexInfosOfType(type);
    if (properties.length === 0 && index) {
      const value = this.map(index.valueType, depth + 1);
      return 'type' in value ? { type: { kind: 'map', value: value.type } } : value;
    }
    // Anonymous shapes from lib helpers (`Readonly<…>`, `Partial<…>`) are ours to describe.
    if (!name.startsWith('__') && isPlatformDeclaration(symbol))
      return { unsupported: `the platform type ${name}` };
    const fields: Field[] = [];
    for (const property of properties) {
      const field = this.field(property, depth + 1);
      if ('unsupported' in field) return { unsupported: `${property.name}: ${field.unsupported}` };
      fields.push(field);
    }
    return { type: { kind: 'record', fields } };
  }

  /** Arguments as fields. React's, the DOM's and KGX's own event objects stay in the runtime. */
  parameters(signature: Signature, depth = 0): Callback | Unsupported {
    const fields: Field[] = [];
    const omitted: string[] = [];
    for (const [index, parameter] of signature.getParameters().entries()) {
      const type = this.#checker.getParameterType(signature, index);
      if (!type) return { unsupported: `the argument ${parameter.name} has no type` };
      const optional = (parameter.flags & this.#ts.SymbolFlags.Optional) !== 0;
      const members = this.withoutUndefined(type);
      const single = members.length === 1 ? members[0] : undefined;
      const mapped =
        single && this.isEventObject(single) ? undefined : this.map(single ?? type, depth);
      if (mapped && 'type' in mapped) {
        fields.push({ name: parameter.name, type: mapped.type, optional });
        continue;
      }
      const name = (single ?? type).getSymbol()?.name ?? '';
      if (!mapped || name.endsWith('Event')) {
        omitted.push(parameter.name);
        continue;
      }
      return { unsupported: `the argument ${parameter.name} is ${mapped.unsupported}` };
    }
    return { payload: fields, ...(omitted.length > 0 ? { omitted } : {}) };
  }

  /** `void`, or `Promise<void>` from an async handler, is no result. */
  returns(signature: Signature, depth = 0): Returns | Unsupported {
    const { TypeFlags } = this.#ts;
    const type = this.#checker.getReturnTypeOfSignature(signature);
    if (!type || type.flags & (TypeFlags.Any | TypeFlags.Unknown))
      return { type: null, async: false };
    // `Promise<T>`, and `void | Promise<void>` from a listener that may be async.
    let async = false;
    const results: Type[] = [];
    for (const member of this.withoutUndefined(type)) {
      const symbol = member.getSymbol();
      if (member.isTypeReference() && symbol?.name === 'Promise' && isPlatformDeclaration(symbol)) {
        async = true;
        const [inner] = this.#checker.getTypeArguments(member);
        if (inner) results.push(...this.withoutUndefined(inner));
      } else results.push(member);
    }
    if (results.length === 0) return { type: null, async };
    const mapped =
      results.length === 1 && results[0] ? this.map(results[0], depth) : this.union(results, depth);
    if (!('type' in mapped)) return { unsupported: `a result that is ${mapped.unsupported}` };
    return { type: mapped.type, async };
  }

  /** A callback whose arguments serialize and whose result React ignores. */
  callback(signature: Signature, depth = 0): Callback | Unsupported {
    const returns = this.returns(signature, depth);
    if ('unsupported' in returns) return returns;
    if (returns.type !== null) return { unsupported: 'a function that returns a value' };
    return this.parameters(signature, depth);
  }

  /**
   * A property's type as written (`size?: ControlSize`), so named types keep their name; the
   * checked type of an optional property is a new union with `undefined` and has lost it.
   */
  declaredType(property: TsSymbol): Type | undefined {
    const ast = this.#ast;
    const node = property.valueDeclaration?.resolve(this.#project);
    const annotation =
      node &&
      (ast.isPropertySignatureDeclaration(node) ||
        ast.isPropertyDeclaration(node) ||
        ast.isParameterDeclaration(node))
        ? node.type
        : undefined;
    const written = annotation ? this.#checker.getTypeFromTypeNode(annotation) : undefined;
    return written ?? this.#checker.getTypeOfSymbol(property);
  }

  /** The members of a written union (`string | ColorValue`), each with its own name kept. */
  #writtenMembers(property: TsSymbol): Type[] | undefined {
    const ast = this.#ast;
    const node = property.valueDeclaration?.resolve(this.#project);
    let annotation =
      node && (ast.isPropertySignatureDeclaration(node) || ast.isPropertyDeclaration(node))
        ? node.type
        : undefined;
    while (annotation && ast.isParenthesizedTypeNode(annotation)) annotation = annotation.type;
    if (!annotation || !ast.isUnionTypeNode(annotation)) return undefined;
    const members: Type[] = [];
    for (const child of annotation.types) {
      const type = this.#checker.getTypeFromTypeNode(child);
      if (!type) return undefined;
      members.push(type);
    }
    return members;
  }

  /** A property as a field; methods and functions are not values. */
  field(property: TsSymbol, depth = 0): Field | { readonly unsupported: string } {
    const { SymbolFlags } = this.#ts;
    if (property.flags & SymbolFlags.Method) return { unsupported: 'a method' };
    const type = this.declaredType(property);
    if (!type) return { unsupported: 'a type TypeScript could not resolve' };
    const optional = (property.flags & SymbolFlags.Optional) !== 0;
    const written = this.#writtenMembers(property);
    const members = this.withoutUndefined(type);
    const result = written
      ? this.union(written, depth)
      : this.map(members.length === 1 && members[0] ? members[0] : type, depth);
    if (!('type' in result)) return result;
    const doc = this.#checker.getDocumentationCommentOfSymbol(property);
    return { name: property.name, type: result.type, optional, ...(doc ? { doc } : {}) };
  }
}
