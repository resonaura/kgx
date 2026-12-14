/* SPDX-License-Identifier: Apache-2.0. */
// One exported React component → its catalogue entry: values, events, slots, ref methods, and
// the props only TypeScript can set.
import type { Project, Signature, Symbol as TsSymbol, Type } from 'typescript/unstable/sync';
import { conditionalView } from './variants.js';
import { destructuredDefaults, type AstApi } from './defaults.js';
import { isPlatformDeclaration, type TypeMapper, type TypeScriptApi } from './idl.js';
import type {
  ComponentSpec,
  ComponentVariant,
  JsonValue,
  EventSpec,
  Field,
  MethodSpec,
  SlotSpec,
  TypeScriptOnly,
} from './schema.js';

export class ComponentReader {
  readonly #ts: TypeScriptApi;
  readonly #ast: AstApi;
  readonly #project: Project;
  readonly #mapper: TypeMapper;

  constructor(ts: TypeScriptApi, ast: AstApi, project: Project, mapper: TypeMapper) {
    this.#ts = ts;
    this.#ast = ast;
    this.#project = project;
    this.#mapper = mapper;
  }

  get #checker(): Project['checker'] {
    return this.#project.checker;
  }

  /** The signature React calls, when an export is a component. */
  componentSignature(symbol: TsSymbol): Signature | undefined {
    const { SignatureKind, SymbolFlags } = this.#ts;
    if (!(symbol.flags & SymbolFlags.Value)) return undefined;
    const type = this.#checker.getTypeOfSymbol(symbol);
    if (!type) return undefined;
    return this.#checker.getSignaturesOfType(type, SignatureKind.Call).find((signature) => {
      if (signature.parameters.length > 2) return false;
      const returns = this.#checker.getReturnTypeOfSignature(signature);
      return returns !== undefined && this.#mapper.isElement(returns);
    });
  }

  read(name: string, packageName: string, target: TsSymbol, signature: Signature): ComponentSpec {
    const checker = this.#checker;
    const declaration = target.valueDeclaration?.resolve(this.#project);
    const defaults = destructuredDefaults(this.#ast, declaration);
    const propsType =
      signature.parameters.length > 0 ? checker.getParameterType(signature, 0) : undefined;
    const common = this.#shape(propsType, defaults);
    const variants = propsType?.isUnionType()
      ? propsType.getTypes().map((type) => this.#shape(type, defaults))
      : undefined;
    const doc = checker.getDocumentationCommentOfSymbol(target);
    return {
      name,
      package: packageName,
      aliases: [],
      ...(doc ? { doc } : {}),
      ...(variants ? conditionalView(common, variants) : common),
      ...(variants ? { variants } : {}),
    };
  }

  #shape(propsType: Type | undefined, defaults: ReadonlyMap<string, JsonValue>): ComponentVariant {
    const checker = this.#checker;
    const props: Field[] = [];
    const events: EventSpec[] = [];
    const slots: SlotSpec[] = [];
    const typescriptOnly: TypeScriptOnly[] = [];
    let methods: MethodSpec[] = [];
    for (const property of propsType ? checker.getPropertiesOfType(propsType) : []) {
      const optional = (property.flags & this.#ts.SymbolFlags.Optional) !== 0;
      const doc = checker.getDocumentationCommentOfSymbol(property);
      const described = doc ? { doc } : {};
      if (property.name === 'key') continue;
      const type = this.#mapper.declaredType(property);
      if (!type) {
        typescriptOnly.push({ name: property.name, reason: 'an unresolved type', optional });
        continue;
      }
      if (property.name === 'ref') {
        const handle = this.#handle(type);
        if ('methods' in handle) methods = handle.methods;
        else typescriptOnly.push({ name: 'ref', reason: handle.unsupported, optional });
        continue;
      }
      const members = this.#mapper.withoutUndefined(type);
      const single = members.length === 1 ? members[0] : undefined;
      if (this.#mapper.isElement(type)) {
        slots.push({ name: property.name, optional, ...described });
        continue;
      }
      const call = single
        ? checker.getSignaturesOfType(single, this.#ts.SignatureKind.Call)[0]
        : undefined;
      if (call) {
        const event = this.#mapper.callback(call);
        if ('payload' in event)
          events.push({ name: property.name, ...event, optional, ...described });
        else typescriptOnly.push({ name: property.name, reason: event.unsupported, optional });
        continue;
      }
      const field = this.#mapper.field(property);
      if ('unsupported' in field) {
        typescriptOnly.push({ name: property.name, reason: field.unsupported, optional });
        continue;
      }
      const value = defaults.get(property.name);
      props.push(value === undefined ? field : { ...field, default: value });
    }
    return {
      props,
      events,
      slots,
      methods,
      typescriptOnly,
      available: typescriptOnly.every((prop) => prop.optional),
    };
  }

  /** `ref?: Ref<Handle>`: the handle's methods are what the host can call. */
  #handle(type: Type): { readonly methods: MethodSpec[] } | { readonly unsupported: string } {
    const handle = type.getAliasTypeArguments()[0];
    const symbol = handle?.getSymbol();
    if (!handle || !handle.isObjectType() || isPlatformDeclaration(symbol)) return { methods: [] };
    const methods: MethodSpec[] = [];
    for (const member of this.#checker.getPropertiesOfType(handle)) {
      const memberType = this.#checker.getTypeOfSymbol(member);
      const call = memberType
        ? this.#checker.getSignaturesOfType(memberType, this.#ts.SignatureKind.Call)[0]
        : undefined;
      if (!call) continue;
      const params = this.#mapper.parameters(call);
      const returns = this.#mapper.returns(call);
      if ('unsupported' in params) return { unsupported: `${member.name}: ${params.unsupported}` };
      if (params.omitted) return { unsupported: `${member.name} takes an event object` };
      if ('unsupported' in returns)
        return { unsupported: `${member.name}: ${returns.unsupported}` };
      const doc = this.#checker.getDocumentationCommentOfSymbol(member);
      methods.push({
        name: member.name,
        params: params.payload,
        returns: returns.type,
        async: returns.async,
        ...(doc ? { doc } : {}),
      });
    }
    return { methods };
  }
}
