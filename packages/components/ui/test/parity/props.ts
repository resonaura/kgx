/* SPDX-License-Identifier: Apache-2.0. */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { rgba, SolidMaterial } from '@kgx/ir';
import { createMemoryFileSystem } from '../../src/index.js';

/** The generated description of every public component: `pnpm catalogue` writes it. */
export interface CatalogueType {
  readonly kind: string;
  readonly name?: string;
  readonly values?: readonly unknown[];
  readonly value?: unknown;
  readonly item?: CatalogueType;
  readonly items?: readonly CatalogueType[];
  readonly members?: readonly CatalogueType[];
  readonly fields?: readonly CatalogueField[];
}
export interface CatalogueField {
  readonly name: string;
  readonly type: CatalogueType;
  readonly optional?: boolean;
}
export interface CatalogueComponent {
  readonly name: string;
  readonly package: string;
  readonly aliases: readonly string[];
  readonly props: readonly CatalogueField[];
  readonly events: readonly { readonly name: string; readonly optional?: boolean }[];
  readonly slots: readonly { readonly name: string; readonly optional?: boolean }[];
  readonly typescriptOnly: readonly {
    readonly name: string;
    readonly reason: string;
    readonly optional?: boolean;
  }[];
}
export interface Catalogue {
  readonly components: readonly CatalogueComponent[];
  readonly types: Readonly<Record<string, CatalogueType>>;
}

export const catalogue = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../../../../bindings/catalogue.json'), 'utf8'),
) as Catalogue;

/** A plausible value for a prop, from its declared type. */
function sample(type: CatalogueType, name: string, depth = 0): unknown {
  if (depth > 6) return undefined;
  switch (type.kind) {
    case 'string':
      return /src|url|href/i.test(name) ? 'https://example.test/item.png' : `${name} text`;
    case 'number':
      return /max/i.test(name) ? 100 : /min/i.test(name) ? 0 : /step/i.test(name) ? 1 : 20;
    case 'boolean':
      return false;
    case 'enum':
      return type.values?.[0];
    case 'literal':
      return type.value;
    case 'list':
      return type.item ? [0, 1].map(() => sample(type.item as CatalogueType, name, depth + 1)) : [];
    case 'tuple':
      return (type.items ?? []).map((item) => sample(item, name, depth + 1));
    case 'union': {
      const member = type.members?.find((option) => option.kind !== 'null');
      return member ? sample(member, name, depth + 1) : null;
    }
    case 'ref': {
      const target = type.name ? catalogue.types[type.name] : undefined;
      return target ? sample(target, name, depth + 1) : undefined;
    }
    case 'record':
      return Object.fromEntries(
        (type.fields ?? [])
          .filter((field) => !field.optional)
          .map((field) => [field.name, sample(field.type, field.name, depth + 1)]),
      );
    case 'map':
    case 'json':
      return {};
    case 'event':
      return () => {};
    case 'node':
      return 'Content';
    default:
      return undefined;
  }
}

/** The smallest props a component accepts, with unique ids inside collections. */
export function minimalProps(component: CatalogueComponent): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const field of component.props) {
    if (!field.optional) props[field.name] = sample(field.type, field.name);
  }
  for (const event of component.events) if (!event.optional) props[event.name] = () => {};
  for (const slot of component.slots) {
    if (!slot.optional || slot.name === 'children') props[slot.name] = 'Content';
  }
  let next = 0;
  const identify = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(identify);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        /^(id|key|value)$/.test(key) && typeof inner === 'string'
          ? `item-${(next += 1)}`
          : identify(inner),
      ]),
    );
  };
  return identify(props) as Record<string, unknown>;
}

const draws = () => 'Content';

const fileSystem = createMemoryFileSystem({
  id: 'home',
  name: 'Home',
  children: [
    { id: 'plans', name: 'Plans', children: [{ id: 'hall', name: 'Hall.txt', size: 3 }] },
    { id: 'notes', name: 'Notes.txt', size: 12 },
  ],
});

/** Props the catalogue cannot describe, because only TypeScript can pass them. */
const TYPESCRIPT_ONLY: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  Canvas: { onDraw: draws },
  CustomScrollFrame: { renderViewport: draws },
  DataGrid: {
    'aria-label': 'Devices',
    data: [
      { name: 'Lamp', room: 'Hall' },
      { name: 'Blind', room: 'Bedroom' },
    ],
    columns: [
      { id: 'name', header: 'Name', accessorKey: 'name' },
      { id: 'room', header: 'Room', accessorKey: 'room' },
    ],
    selectionMode: 'multiple',
  },
  EditableTextBlock: {
    block: {
      type: 'paragraph',
      text: 'Tea',
      id: 'tea',
      runs: [{ text: 'Tea', marks: {} }],
      startLine: 1,
      endLine: 1,
    },
  },
  FileChooser: { fileSystem },
  FileManager: { fileSystem },
  ForEach: { children: draws },
  GeometryReader: { children: draws },
  KeyframeAnimator: { children: draws },
  MediaComposition: { picture: draws },
  PhaseAnimator: { children: draws },
  ScrollViewReader: { children: draws },
  TimelineView: { children: draws },
  VirtualList: {
    items: ['Tea'],
    getKey: (item: string) => item,
    renderItem: () => null,
    rowHeight: 24,
  },
  WallpaperSurface: {
    wallpaper: {
      fit: 'fill',
      backdropMaterial: new SolidMaterial(rgba(20, 60, 120)),
      primaryImage: { src: '/hills.png', opacity: 1 },
      secondaryImage: { src: '/hills-at-night.png', opacity: 0.4 },
    },
  },
};

export function fixtureProps(component: CatalogueComponent): Record<string, unknown> {
  return { ...minimalProps(component), ...TYPESCRIPT_ONLY[component.name] };
}
