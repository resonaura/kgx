/* SPDX-License-Identifier: Apache-2.0. */
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { coverageReport } from '../src/catalogue/coverage.js';
import { extractCatalogue } from '../src/catalogue/extract.js';
import type { Catalogue, ComponentSpec } from '../src/catalogue/schema.js';
import { run } from '../src/command.js';

const fixture = fileURLToPath(new URL('fixtures/catalogue', import.meta.url));
const root = fileURLToPath(new URL('../../..', import.meta.url));

let catalogue: Catalogue;
let card: ComponentSpec;
beforeAll(async () => {
  catalogue = await extractCatalogue({ packages: [fixture] });
  const found = catalogue.components.find((component) => component.name === 'Card');
  if (!found) throw new Error('Card is missing from the catalogue.');
  card = found;
});

const prop = (name: string) => card.props.find((entry) => entry.name === name);

describe('kgx catalogue', () => {
  it('finds the components a package exports, once each, with their other names', () => {
    expect(catalogue.packages).toEqual([{ name: '@fixture/kit', version: '1.2.3' }]);
    expect(catalogue.components.map((component) => component.name)).toEqual([
      'CallbackView',
      'Card',
      'EngineView',
      'VariantView',
    ]);
    expect(card.aliases).toEqual(['KgxCard']);
    expect(card.doc).toBe('A card.');
  });

  it('preserves branch data and requirements for union component props', () => {
    const component = catalogue.components.find((entry) => entry.name === 'VariantView');
    expect(component?.props.find((field) => field.name === 'series')).toMatchObject({
      optional: true,
      type: { kind: 'list' },
    });
    expect(component?.props.find((field) => field.name === 'circular')).toMatchObject({
      optional: true,
    });
    expect(component?.props.find((field) => field.name === 'title')).toMatchObject({
      optional: false,
    });
    expect(component?.variants).toHaveLength(3);
    const line = component?.variants?.find((variant) =>
      variant.props.some(
        (field) =>
          field.name === 'kind' && field.type.kind === 'literal' && field.type.value === 'line',
      ),
    );
    expect(line?.props.find((field) => field.name === 'series')).toMatchObject({ optional: false });
    expect(line?.props.some((field) => field.name === 'circular')).toBe(false);
    expect(line?.events.map((event) => event.name)).toEqual(['onSelect']);
    expect(component?.available).toBe(false);
    expect(component?.variants?.filter((variant) => !variant.available)).toHaveLength(1);
    expect(coverageReport(catalogue)).toContain(
      '| VariantView | @fixture/kit | `engine`: an instance of the class Engine |',
    );
  });

  it('preserves conflicting callback payloads in their branches without misclassifying functions as value props', () => {
    const component = catalogue.components.find((entry) => entry.name === 'CallbackView');
    expect(component?.props.some((field) => field.name === 'onChange')).toBe(false);
    expect(component?.events.some((event) => event.name === 'onChange')).toBe(false);
    expect(component?.available).toBe(true);
    expect(component?.variants).toHaveLength(2);
    expect(
      component?.variants?.map((variant) => variant.events[0]?.payload[0]?.type.kind).sort(),
    ).toEqual(['number', 'string']);
  });

  it('describes values with named types, literal defaults and docs', () => {
    expect(prop('title')).toEqual({
      name: 'title',
      type: { kind: 'string' },
      optional: false,
      doc: 'The heading.',
    });
    expect(prop('size')).toMatchObject({
      type: { kind: 'ref', name: 'Size' },
      optional: true,
      default: 'md',
    });
    // TypeScript 7 orders a union's members itself; the order is stable, not the written one.
    expect(catalogue.types.Size).toEqual({ kind: 'enum', values: ['lg', 'md', 'sm'] });
    expect(prop('tint')).toMatchObject({
      type: { kind: 'union', members: [{ kind: 'string' }, { kind: 'ref', name: 'Point' }] },
      default: 'blue',
    });
    expect(prop('points')).toMatchObject({
      type: { kind: 'list', item: { kind: 'ref', name: 'Point' } },
      default: [],
    });
    expect(prop('data')?.type).toEqual({ kind: 'bytes' });
    expect(prop('tags')?.type).toEqual({ kind: 'map', value: { kind: 'number' } });
  });

  it('keeps recursive types finite through a named reference', () => {
    expect(prop('tree')?.type).toEqual({ kind: 'ref', name: 'Tree' });
    expect(catalogue.types.Tree).toEqual({
      kind: 'record',
      fields: [
        { name: 'label', type: { kind: 'string' }, optional: false },
        {
          name: 'children',
          type: { kind: 'list', item: { kind: 'ref', name: 'Tree' } },
          optional: true,
        },
      ],
    });
  });

  it('turns subtrees into slots and nodes, callbacks into events, and leaves event objects behind', () => {
    expect(card.slots.map((slot) => slot.name)).toEqual(['icon', 'children']);
    expect(prop('items')?.type).toEqual({
      kind: 'list',
      item: {
        kind: 'record',
        fields: [
          { name: 'label', type: { kind: 'node' }, optional: false },
          {
            name: 'onSelect',
            type: {
              kind: 'event',
              payload: [{ name: 'id', type: { kind: 'string' }, optional: false }],
            },
            optional: true,
          },
        ],
      },
    });
    expect(card.events).toEqual([
      { name: 'onPress', payload: [], optional: true },
      {
        name: 'onMove',
        payload: [{ name: 'point', type: { kind: 'ref', name: 'Point' }, optional: false }],
        omitted: ['event'],
        optional: true,
      },
    ]);
  });

  it('lists ref methods and what only TypeScript can set, with the reason', () => {
    expect(card.methods).toEqual([
      { name: 'focus', params: [], returns: null, async: false, doc: 'Moves focus into the card.' },
      {
        name: 'scrollTo',
        params: [{ name: 'offset', type: { kind: 'number' }, optional: false }],
        returns: { kind: 'boolean' },
        async: true,
      },
    ]);
    expect(card.typescriptOnly).toEqual([
      { name: 'renderRow', reason: 'a function that returns a value', optional: true },
      { name: 'engine', reason: 'an instance of the class Engine', optional: true },
      { name: 'anchorRef', reason: 'a React RefObject', optional: true },
    ]);
    expect(card.available).toBe(true);
    const view = catalogue.components.find((component) => component.name === 'EngineView');
    expect(view?.available).toBe(false);
    expect(coverageReport(catalogue)).toContain(
      '| EngineView | @fixture/kit | `engine`: an instance of the class Engine |',
    );
  });
});

describe('services in the catalogue', () => {
  const service = (name: string) => catalogue.services.find((entry) => entry.name === name);

  it("lists the service root's members, nested services dotted, and values as properties", () => {
    expect(
      catalogue.services.map((entry) => [entry.name, entry.interface, entry.optional]),
    ).toEqual([
      ['platform', 'PlatformInfo', false],
      ['store', 'StoreService', false],
      ['store.files', 'FileService', true],
    ]);
    expect(service('platform')?.properties).toEqual([
      { name: 'os', type: { kind: 'enum', values: ['linux', 'macos'] }, optional: false },
      { name: 'version', type: { kind: 'string' }, optional: true },
    ]);
    expect(service('store')?.properties).toEqual([
      { name: 'support', type: { kind: 'ref', name: 'Support' }, optional: false },
    ]);
    expect(service('store.files')?.methods).toEqual([
      {
        name: 'open',
        params: [],
        returns: { kind: 'union', members: [{ kind: 'null' }, { kind: 'bytes' }] },
        async: true,
      },
    ]);
  });

  it('tells calls from subscriptions by shape, and keeps callbacks with results in TypeScript', () => {
    const store = service('store');
    expect(store?.methods.map((method) => [method.name, method.async])).toEqual([
      ['get', true],
      ['size', false],
      ['onBattery', true],
    ]);
    expect(store?.methods[0]).toMatchObject({
      params: [{ name: 'key', type: { kind: 'string' }, optional: false }],
      doc: 'Reads a value.',
    });
    expect(store?.subscriptions).toEqual([
      {
        name: 'onChange',
        payload: [{ name: 'key', type: { kind: 'string' }, optional: false }],
        awaited: false,
      },
      { name: 'onBeforeClose', payload: [], awaited: true },
    ]);
    expect(store?.typescriptOnly).toEqual([
      {
        name: 'transform',
        reason: 'the argument fn is a function that returns a value',
        optional: false,
      },
    ]);
    expect(coverageReport(catalogue)).toContain(
      '| store | StoreService | `get`, `size`, `onBattery` | `onChange`, `onBeforeClose` |',
    );
  });
});

describe('the KazumiGX catalogue', () => {
  it('matches the component sources (pnpm catalogue regenerates it)', async () => {
    let output = '';
    const status = await run(
      [
        'catalogue',
        ...['components/ui', 'components/charts', 'components/terminal', 'hosts/app'].flatMap(
          (name) => ['--package', `packages/${name}`],
        ),
        '--out',
        'bindings/catalogue.json',
        '--coverage',
        'bindings/coverage.md',
        '--check',
      ],
      { cwd: root, userAgent: undefined, output: (text) => (output += text) },
    );
    expect(output).toMatch(/^Catalogue up to date: \d+ components\.\n$/);
    expect(status).toBe(0);
  });
});
