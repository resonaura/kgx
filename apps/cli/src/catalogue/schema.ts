/* SPDX-License-Identifier: Apache-2.0. */
// The catalogue: KazumiGX components described for other languages (ADR 0006). Bindings are
// generated from it, so its shape is a contract; a breaking change raises CATALOGUE_FORMAT.

export const CATALOGUE_FORMAT = 1;

export type JsonValue =
  string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/** A value that can cross the UI protocol, in terms every target language has. */
export type IdlType =
  | { readonly kind: 'string' | 'number' | 'boolean' | 'null' | 'json' | 'bytes' }
  | { readonly kind: 'literal'; readonly value: string | number | boolean }
  | { readonly kind: 'enum'; readonly values: readonly (string | number)[] }
  | { readonly kind: 'list'; readonly item: IdlType }
  | { readonly kind: 'tuple'; readonly items: readonly IdlType[] }
  | { readonly kind: 'map'; readonly value: IdlType }
  | { readonly kind: 'record'; readonly fields: readonly Field[] }
  | { readonly kind: 'union'; readonly members: readonly IdlType[] }
  | { readonly kind: 'ref'; readonly name: string }
  /** A subtree the host describes, as in a slot, inside a value (a menu item's icon). */
  | { readonly kind: 'node' }
  /** A callback inside a value (a menu item's `onSelect`): the host is told when it fires. */
  | {
      readonly kind: 'event';
      readonly payload: readonly Field[];
      readonly omitted?: readonly string[];
    };

export interface Field {
  readonly name: string;
  readonly type: IdlType;
  readonly optional: boolean;
  readonly doc?: string;
  /** A literal default from the component's own parameter destructuring. */
  readonly default?: JsonValue;
}

/** A callback prop whose arguments serialize; the host is told when it fires. */
export interface EventSpec {
  readonly name: string;
  readonly payload: readonly Field[];
  /** React or DOM event objects among the arguments: they stay in the runtime. */
  readonly omitted?: readonly string[];
  readonly optional: boolean;
  readonly doc?: string;
}

/** A `ReactNode` prop, or `children`: the host passes a subtree. */
export interface SlotSpec {
  readonly name: string;
  readonly optional: boolean;
  readonly doc?: string;
}

/** A method on the handle a `ref` prop receives. */
export interface MethodSpec {
  readonly name: string;
  readonly params: readonly Field[];
  readonly returns: IdlType | null;
  readonly async: boolean;
  readonly doc?: string;
}

/** A prop other languages cannot set, and why: render functions, class instances, … */
export interface TypeScriptOnly {
  readonly name: string;
  readonly reason: string;
  readonly optional: boolean;
}

/** A complete alternative of a union props type, including its own required fields. */
export interface ComponentVariant {
  readonly props: readonly Field[];
  readonly events: readonly EventSpec[];
  readonly slots: readonly SlotSpec[];
  readonly methods: readonly MethodSpec[];
  readonly typescriptOnly: readonly TypeScriptOnly[];
  readonly available: boolean;
}

export interface ComponentSpec {
  readonly name: string;
  readonly package: string;
  /** Other exported names for the same component. */
  readonly aliases: readonly string[];
  readonly doc?: string;
  readonly props: readonly Field[];
  readonly events: readonly EventSpec[];
  readonly slots: readonly SlotSpec[];
  readonly methods: readonly MethodSpec[];
  readonly typescriptOnly: readonly TypeScriptOnly[];
  /** Union alternatives; the flat view includes conditional fields as optional. */
  readonly variants?: readonly ComponentVariant[];
  /** False when a required prop in any declared variant is TypeScript-only. */
  readonly available: boolean;
}

/** `onChange(listener) → unsubscribe`: the host subscribes, and is told each time. */
export interface SubscriptionSpec {
  readonly name: string;
  readonly payload: readonly Field[];
  readonly omitted?: readonly string[];
  /** The listener may return a promise the service waits for (`onBeforeQuit`). */
  readonly awaited: boolean;
  readonly doc?: string;
}

/** A platform service (`clipboard`, `dialogs.files`): calls, subscriptions and values. */
export interface ServiceSpec {
  /** Its path from the package's service root, dotted for nested services. */
  readonly name: string;
  readonly package: string;
  /** The TypeScript interface, as bindings name their types after it. */
  readonly interface: string;
  readonly optional: boolean;
  readonly doc?: string;
  readonly properties: readonly Field[];
  readonly methods: readonly MethodSpec[];
  readonly subscriptions: readonly SubscriptionSpec[];
  readonly typescriptOnly: readonly TypeScriptOnly[];
}

export interface CataloguePackage {
  readonly name: string;
  readonly version: string;
}

export interface Catalogue {
  readonly format: typeof CATALOGUE_FORMAT;
  readonly packages: readonly CataloguePackage[];
  readonly components: readonly ComponentSpec[];
  /** From packages that name a service root (`"kgx": { "services": "AppHost" }`). */
  readonly services: readonly ServiceSpec[];
  /** Named records, enums and unions that props refer to with `{ kind: 'ref' }`. */
  readonly types: Readonly<Record<string, IdlType>>;
}
