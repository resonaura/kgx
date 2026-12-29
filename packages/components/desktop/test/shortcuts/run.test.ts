/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { say } from '../../src/locale/messages.js';
import type { Tell } from '../../src/locale/phrase.js';
import { workedOut } from '../../src/programs/shortcuts/engine/sum.js';
import { runShortcut, type RunOptions } from '../../src/programs/shortcuts/engine/run.js';
import { Haus, hubAddress } from '../../src/programs/shortcuts/haus.js';
import { firstShortcuts, type ShortcutsHost } from '../../src/programs/shortcuts/index.js';
import type { Shortcut, Step } from '../../src/programs/shortcuts/library/types.js';
import { computer, step } from './host.js';

const t: Tell = (text, values) => say(['en-US'], text, values);
const shortcut = (steps: readonly Step[], id = 'one'): Shortcut => {
  const [first] = firstShortcuts(t, () => 0).shortcuts;
  if (!first) throw new Error('There are no first shortcuts.');
  return { ...first, id, name: id, steps };
};
const run = (
  steps: readonly Step[],
  host: ShortcutsHost = computer().host,
  more: Partial<RunOptions> = {},
) =>
  runShortcut(shortcut(steps), {
    host,
    haus: new Haus(host, () => ''),
    t,
    locale: 'en-US',
    signal: new AbortController().signal,
    scripts: false,
    find: () => undefined,
    ...more,
  });

it('works out sums as people write them', () => {
  expect(workedOut('2 + 3 * 4')).toBe(14);
  expect(workedOut('(2 + 3) × 4')).toBe(20);
  expect(workedOut('sqrt(16) - -1')).toBe(5);
  expect(workedOut('10 / 4')).toBe(2.5);
  expect(workedOut('two and two')).toBeNull();
  expect(workedOut('')).toBeNull();
});

it('hands values from one action to the next, also inside of a text', async () => {
  const { host, orders } = computer();
  const { status } = await run(
    [
      step('sum', 'calculate', { sum: ['6 * 7'] }),
      step('note', 'text', { text: ['The answer is ', { of: 'step', id: 'sum' }, '.'] }),
      step('tell', 'notify', { body: [{ of: 'step', id: 'note' }], title: ['Sum'] }),
    ],
    host,
  );

  expect(status).toBe('completed');
  expect(orders).toEqual([{ do: 'notify', title: 'Sum', body: 'The answer is 42.' }]);
});

it('runs the part of an If that is meant, and gives what it gave', async () => {
  const steps = (left: string): readonly Step[] => [
    step('if', 'if', { input: [left], check: ['above'], value: ['10'] }, { block: 'b' }),
    step('yes', 'text', { text: ['much'] }),
    step('else', 'if', {}, { block: 'b', part: 'else' }),
    step('no', 'text', { text: ['little'] }),
    step('end', 'if', {}, { block: 'b', part: 'end' }),
  ];
  expect((await run(steps('11'))).output).toEqual(['much']);
  expect((await run(steps('9'))).output).toEqual(['little']);
});

it('repeats, counts, and gathers what every turn gave', async () => {
  const each = await run([
    step('list', 'list', { items: ['a\nb\nc'] }),
    step('each', 'each', { input: [{ of: 'step', id: 'list' }] }, { block: 'b' }),
    step('text', 'text', {
      text: [
        { of: 'index', id: 'each' },
        { of: 'item', id: 'each' },
      ],
    }),
    step('end', 'each', {}, { block: 'b', part: 'end' }),
  ]);
  expect(each.output).toEqual(['1a', '2b', '3c']);
});

it('says where it went wrong, and does nothing after it', async () => {
  const { host, orders } = computer();
  const outcome = await run(
    [
      step('good', 'number', { number: ['1'] }),
      step('bad', 'calculate', { sum: ['no sum'] }),
      step('after', 'lock'),
    ],
    host,
  );
  expect(outcome).toMatchObject({ status: 'failed', step: 'bad' });
  expect(orders).toEqual([]);
});

it('stops in the middle of a wait', async () => {
  const stop = new AbortController();
  const { host, orders } = computer();
  const going = run([step('wait', 'wait', { seconds: ['60'] }), step('lock', 'lock')], host, {
    signal: stop.signal,
  });
  stop.abort();
  expect((await going).status).toBe('cancelled');
  expect(orders).toEqual([]);
});

it('ends shortcuts that run each other for ever', async () => {
  const circle = shortcut([step('again', 'run', { shortcut: ['one'] })]);
  const { status } = await run(circle.steps, undefined, { find: () => circle });
  expect(status).toBe('failed');
});

it('runs no script before the person has allowed it', async () => {
  const asked: string[] = [];
  const { host } = computer({
    javascript: async (code) => {
      asked.push(code);
      return '7';
    },
  });
  const steps = [step('js', 'javascript', { code: ['return 7'] })];

  expect((await run(steps, host)).status).toBe('failed');
  expect(asked).toEqual([]);
  expect(await run(steps, host, { scripts: true })).toMatchObject({
    status: 'completed',
    output: [7],
  });
});

it('gives the key of a hub to no address that others could listen to', () => {
  expect(hubAddress('haus.local:8080')).toBe('http://haus.local:8080');
  expect(hubAddress('192.168.1.4')).toBe('http://192.168.1.4');
  expect(hubAddress('https://haus.example.com/app')).toBe('https://haus.example.com');
  expect(hubAddress('http://haus.example.com')).toBeNull();
  expect(hubAddress('http://192.168.1.4.example.com')).toBeNull();
  expect(hubAddress('https://me:secret@haus.example.com')).toBeNull();
});
