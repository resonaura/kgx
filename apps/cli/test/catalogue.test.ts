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
    expect(catalogue.components.map((component) => component.name)).toEqual(['Card', 'EngineView']);
    expect(card.aliases).toEqual(['KgxCard']);
    expect(card.doc).toBe('A card.');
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

describe('the KazumiGX catalogue', () => {
  it('matches the component sources (pnpm catalogue regenerates it)', async () => {
    let output = '';
    const status = await run(
      [
        'catalogue',
        ...['ui', 'charts', 'terminal'].flatMap((name) => [
          '--package',
          `packages/components/${name}`,
        ]),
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
