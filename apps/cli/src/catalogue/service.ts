/* SPDX-License-Identifier: Apache-2.0. */
// A package's service root (`AppHost`) → one catalogue entry per service, nested ones dotted
// (`dialogs.files`). Members are told apart by their shape, not their names: `onBattery()` is a
// call, `onChange(listener) → unsubscribe` a subscription.
import type { Project, Signature, Symbol as TsSymbol, Type } from 'typescript/unstable/sync';
import type { TypeMapper, TypeScriptApi } from './idl.js';
import type { Field, MethodSpec, ServiceSpec, SubscriptionSpec, TypeScriptOnly } from './schema.js';

export class ServiceReader {
  readonly #ts: TypeScriptApi;
  readonly #project: Project;
  readonly #mapper: TypeMapper;

  constructor(ts: TypeScriptApi, project: Project, mapper: TypeMapper) {
    this.#ts = ts;
    this.#project = project;
    this.#mapper = mapper;
  }

  get #checker(): Project['checker'] {
    return this.#project.checker;
  }

  #call(type: Type | undefined): Signature | undefined {
    return type
      ? this.#checker.getSignaturesOfType(type, this.#ts.SignatureKind.Call)[0]
      : undefined;
  }

  /** The one non-undefined member of a property's type: `files?: FileDialogService`. */
  #value(property: TsSymbol): Type | undefined {
    const type = this.#mapper.declaredType(property);
    const members = type ? this.#mapper.withoutUndefined(type) : [];
    return members.length === 1 ? members[0] : type;
  }

  /** An object with something to call is a service; anything else is a value. */
  #isService(type: Type | undefined): type is Type {
    if (!type?.isObjectType() || this.#call(type)) return false;
    return this.#checker
      .getPropertiesOfType(type)
      .some((member) => this.#call(this.#value(member)));
  }

  /** Every service under the root interface, in declaration order. */
  read(packageName: string, root: TsSymbol): ServiceSpec[] {
    const services: ServiceSpec[] = [];
    const type = this.#checker.getDeclaredTypeOfSymbol(root);
    for (const property of this.#checker.getPropertiesOfType(type))
      this.#read(packageName, property, property.name, services);
    return services;
  }

  #read(packageName: string, property: TsSymbol, name: string, services: ServiceSpec[]): void {
    const checker = this.#checker;
    const type = this.#value(property);
    if (!type) return;
    const optional = (property.flags & this.#ts.SymbolFlags.Optional) !== 0;
    const doc = checker.getDocumentationCommentOfSymbol(property);
    const properties: Field[] = [];
    const methods: MethodSpec[] = [];
    const subscriptions: SubscriptionSpec[] = [];
    const typescriptOnly: TypeScriptOnly[] = [];
    const nested: [TsSymbol, string][] = [];
    const isService = this.#isService(type);
    const members = isService ? checker.getPropertiesOfType(type) : [property];
    for (const member of members) {
      const memberOptional = (member.flags & this.#ts.SymbolFlags.Optional) !== 0;
      const value = this.#value(member);
      if (isService && this.#isService(value)) {
        nested.push([member, `${name}.${member.name}`]);
        continue;
      }
      const call = isService ? this.#call(value) : undefined;
      const memberDoc = checker.getDocumentationCommentOfSymbol(member);
      const described = memberDoc ? { doc: memberDoc } : {};
      if (!call) {
        // A value service (`platform`) lists its record's fields as its properties.
        const field = this.#mapper.field(member);
        if ('unsupported' in field)
          typescriptOnly.push({
            name: member.name,
            reason: field.unsupported,
            optional: memberOptional,
          });
        else if (!isService && field.type.kind === 'ref') properties.push(...this.#fields(value));
        else properties.push(field);
        continue;
      }
      const only = (reason: string) =>
        typescriptOnly.push({ name: member.name, reason, optional: memberOptional });
      const subscription = this.#subscription(call);
      if (subscription) {
        if ('unsupported' in subscription) only(subscription.unsupported);
        else subscriptions.push({ name: member.name, ...subscription, ...described });
        continue;
      }
      const params = this.#mapper.parameters(call);
      const returns = this.#mapper.returns(call);
      if ('unsupported' in params) only(params.unsupported);
      else if ('unsupported' in returns) only(returns.unsupported);
      else if (params.omitted) only('a call that takes an event object');
      else
        methods.push({
          name: member.name,
          params: params.payload,
          returns: returns.type,
          async: returns.async,
          ...described,
        });
    }
    services.push({
      name,
      package: packageName,
      interface: (type.getAliasSymbol() ?? type.getSymbol())?.name ?? name,
      optional,
      ...(doc ? { doc } : {}),
      properties,
      methods,
      subscriptions,
      typescriptOnly,
    });
    for (const [member, path] of nested) this.#read(packageName, member, path, services);
  }

  /** The fields of a value service's record. */
  #fields(type: Type | undefined): Field[] {
    const fields: Field[] = [];
    for (const member of type ? this.#checker.getPropertiesOfType(type) : []) {
      const field = this.#mapper.field(member);
      if (!('unsupported' in field)) fields.push(field);
    }
    return fields;
  }

  /**
   * `(listener) => unsubscribe`: one callback argument and a function back. Returns the
   * listener's payload, its failure, or undefined when the call is not a subscription.
   */
  #subscription(
    call: Signature,
  ): Omit<SubscriptionSpec, 'name' | 'doc'> | { readonly unsupported: string } | undefined {
    const [parameter, ...rest] = call.getParameters();
    if (!parameter || rest.length > 0) return undefined;
    const returns = this.#checker.getReturnTypeOfSignature(call);
    const listenerType = this.#checker.getParameterType(call, 0);
    const listener = this.#call(listenerType);
    if (!listener || !this.#call(returns)) return undefined;
    const payload = this.#mapper.parameters(listener);
    if ('unsupported' in payload) return payload;
    const result = this.#mapper.returns(listener);
    if ('unsupported' in result || result.type !== null)
      return { unsupported: 'a listener that returns a value' };
    return { ...payload, awaited: result.async };
  }
}
