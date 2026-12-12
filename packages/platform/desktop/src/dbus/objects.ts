/* SPDX-License-Identifier: Apache-2.0. */

import type { Message } from './message.js';
import { isObjectPath, splitSignature, Variant } from './wire.js';

/** An error reply: `type` is its D-Bus error name. */
export class DBusError extends Error {
  readonly type: string;

  constructor(type: string, message: string) {
    super(message);
    this.name = 'DBusError';
    this.type = type;
  }
}

export interface DBusMethod {
  readonly in: string;
  readonly out: string;
  call(args: readonly unknown[], sender: string): readonly unknown[] | Promise<readonly unknown[]>;
}

export interface DBusInterface {
  readonly name: string;
  readonly methods: Readonly<Record<string, DBusMethod>>;
  /** Read-only properties. */
  readonly properties?: Readonly<Record<string, { readonly signature: string; get(): unknown }>>;
  /** Signal names and signatures, for introspection. */
  readonly signals?: Readonly<Record<string, string>>;
}

export interface Reply {
  readonly signature: string;
  readonly body: readonly unknown[];
}

const ERROR = 'org.freedesktop.DBus.Error.';
const PEER = 'org.freedesktop.DBus.Peer';
const INTROSPECTABLE = 'org.freedesktop.DBus.Introspectable';
const PROPERTIES = 'org.freedesktop.DBus.Properties';

const STANDARD = `  <interface name="${PEER}">
    <method name="Ping"/>
  </interface>
  <interface name="${INTROSPECTABLE}">
    <method name="Introspect"><arg name="xml" type="s" direction="out"/></method>
  </interface>
  <interface name="${PROPERTIES}">
    <method name="Get"><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="v" direction="out"/></method>
    <method name="GetAll"><arg type="s" direction="in"/><arg type="a{sv}" direction="out"/></method>
    <method name="Set"><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="v" direction="in"/></method>
    <signal name="PropertiesChanged"><arg type="s"/><arg type="a{sv}"/><arg type="as"/></signal>
  </interface>
`;

function args(signature: string, direction?: 'in' | 'out'): string {
  const way = direction ? ` direction="${direction}"` : '';
  return splitSignature(signature)
    .map((type) => `<arg type="${type}"${way}/>`)
    .join('');
}

function describe(face: DBusInterface): string {
  const lines = [`  <interface name="${face.name}">`];
  for (const [name, method] of Object.entries(face.methods)) {
    lines.push(
      `    <method name="${name}">${args(method.in, 'in')}${args(method.out, 'out')}</method>`,
    );
  }
  for (const [name, property] of Object.entries(face.properties ?? {})) {
    lines.push(`    <property name="${name}" type="${property.signature}" access="read"/>`);
  }
  for (const [name, signature] of Object.entries(face.signals ?? {})) {
    lines.push(`    <signal name="${name}">${args(signature)}</signal>`);
  }
  lines.push('  </interface>');
  return lines.join('\n') + '\n';
}

/** The objects a connection exports, and how their method calls are answered. */
export class ObjectTree {
  readonly #objects = new Map<string, Map<string, DBusInterface>>();

  export(path: string, face: DBusInterface): () => void {
    if (!isObjectPath(path)) throw new TypeError(`Not an object path: ${path}.`);
    const object = this.#objects.get(path) ?? new Map<string, DBusInterface>();
    if (object.has(face.name)) throw new Error(`${path} already exports ${face.name}.`);
    for (const method of Object.values(face.methods)) splitSignature(method.in + method.out);
    object.set(face.name, face);
    this.#objects.set(path, object);
    return () => {
      if (object.get(face.name) !== face) return;
      object.delete(face.name);
      if (object.size === 0) this.#objects.delete(path);
    };
  }

  async handle(message: Message): Promise<Reply> {
    const path = message.path ?? '/';
    const args = message.body ?? [];
    const signature = message.signature ?? '';
    const object = this.#objects.get(path);
    switch (message.interface) {
      case PEER:
        if (message.member === 'Ping' && signature === '') return { signature: '', body: [] };
        throw new DBusError(`${ERROR}UnknownMethod`, `${PEER} has no ${message.member}.`);
      case INTROSPECTABLE:
        if (message.member === 'Introspect')
          return { signature: 's', body: [this.#introspect(path)] };
        throw new DBusError(`${ERROR}UnknownMethod`, `${INTROSPECTABLE} has no ${message.member}.`);
      case PROPERTIES:
        return this.#properties(object, message.member ?? '', signature, args);
    }
    if (!object) {
      if (message.member === 'Introspect' && this.#children(path).length) {
        return { signature: 's', body: [this.#introspect(path)] };
      }
      throw new DBusError(`${ERROR}UnknownObject`, `No object at ${path}.`);
    }
    const faces = message.interface ? [object.get(message.interface)] : [...object.values()];
    if (!faces[0])
      throw new DBusError(`${ERROR}UnknownInterface`, `${path} has no ${message.interface}.`);
    const face = faces.find(
      (candidate) => candidate && Object.hasOwn(candidate.methods, message.member ?? ''),
    );
    const method = face?.methods[message.member ?? ''];
    if (!method) throw new DBusError(`${ERROR}UnknownMethod`, `${path} has no ${message.member}.`);
    if (signature !== method.in) {
      throw new DBusError(
        `${ERROR}InvalidArgs`,
        `${message.member} takes "${method.in}", not "${signature}".`,
      );
    }
    return { signature: method.out, body: await method.call(args, message.sender ?? '') };
  }

  #properties(
    object: Map<string, DBusInterface> | undefined,
    member: string,
    signature: string,
    args: readonly unknown[],
  ): Reply {
    const [name, property] = args;
    const face = typeof name === 'string' ? object?.get(name) : undefined;
    if (member === 'Set')
      throw new DBusError(`${ERROR}PropertyReadOnly`, 'Properties here are read-only.');
    if (!face) throw new DBusError(`${ERROR}UnknownInterface`, `No interface ${String(name)}.`);
    const properties = face.properties ?? {};
    if (member === 'GetAll' && signature === 's') {
      const all = new Map<string, Variant>();
      for (const [key, value] of Object.entries(properties)) {
        all.set(key, new Variant(value.signature, value.get()));
      }
      return { signature: 'a{sv}', body: [all] };
    }
    if (member === 'Get' && signature === 'ss') {
      const found = typeof property === 'string' ? properties[property] : undefined;
      if (!found || !Object.hasOwn(properties, String(property))) {
        throw new DBusError(`${ERROR}UnknownProperty`, `${face.name} has no ${String(property)}.`);
      }
      return { signature: 'v', body: [new Variant(found.signature, found.get())] };
    }
    throw new DBusError(`${ERROR}UnknownMethod`, `${PROPERTIES}.${member} takes other arguments.`);
  }

  #children(path: string): string[] {
    const prefix = path === '/' ? '/' : `${path}/`;
    const names = new Set<string>();
    for (const exported of this.#objects.keys()) {
      if (exported.startsWith(prefix)) names.add(exported.slice(prefix.length).split('/')[0] ?? '');
    }
    names.delete('');
    return [...names].sort();
  }

  #introspect(path: string): string {
    const faces = [...(this.#objects.get(path)?.values() ?? [])].map(describe).join('');
    const children = this.#children(path)
      .map((name) => `  <node name="${name}"/>\n`)
      .join('');
    return (
      '<!DOCTYPE node PUBLIC "-//freedesktop//DTD D-BUS Object Introspection 1.0//EN"\n' +
      ' "http://www.freedesktop.org/standards/dbus/1.0/introspect.dtd">\n' +
      `<node>\n${faces ? STANDARD + faces : ''}${children}</node>\n`
    );
  }
}
