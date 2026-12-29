/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, expect, test } from 'vitest';
import type { PrintTicket } from '@kgx/desktop/programs';
import { field, OP, readIpp, writeIpp } from '../../src/services/printing/ipp.js';
import { printersNear, queueName } from '../../src/services/printing/near.js';
import { CupsPrinting } from '../../src/services/printing/port.js';
import { PrintServer } from '../../src/services/printing/server.js';
import { fakeCups } from './cups.js';

const TICKET: PrintTicket = { copies: 2, paper: 'iso_a4_210x297mm', sides: 'long', color: false };
const PAPER = { name: 'Звіт 🍋.pdf', data: new Uint8Array(5000).fill(37), sheets: 3 };

let cups: Awaited<ReturnType<typeof fakeCups>>;
let tools: (readonly string[])[];
let port: CupsPrinting;
beforeEach(async () => {
  cups = await fakeCups();
  tools = [];
  port = new CupsPrinting({
    server: new PrintServer('yuzu', cups.socket),
    run: (tool, args) => {
      tools.push([tool, ...args]);
      return Promise.resolve('');
    },
    own: () => Promise.resolve(null),
    report: () => undefined,
  });
});
afterEach(() => {
  port.stop();
  cups.stop();
});

test('what is asked comes out as it went in, and broken answers are refused', () => {
  const bytes = writeIpp(
    {
      op: OP.print,
      fields: [field('name', 'job-name', 'Ы'.repeat(300)), field('integer', 'n', -7, 8)],
    },
    3,
  );
  const facts = readIpp(bytes).groups[0]?.facts;
  expect(facts?.text('job-name')).toBe('Ы'.repeat(127));
  expect(facts?.numbers('n')).toEqual([-7, 8]);
  for (let end = 0; end < bytes.length; end += 7)
    expect(() => readIpp(bytes.subarray(0, end))).toThrow('not understood');
});

test('a printer is read with what it needs, and without the password in its address', async () => {
  await port.refresh();
  expect(port.state().printers).toEqual([
    {
      id: 'Office_Laser',
      name: 'Office Laser',
      model: 'Laser 400',
      place: '2nd floor',
      address: 'ipp://printer.local/ipp/print',
      kind: 'laser',
      state: 'idle',
      trouble: 'The printer is out of paper.',
      standard: true,
      color: false,
      duplex: true,
      papers: ['iso_a4_210x297mm', 'na_letter_8.5x11in'],
      supplies: [{ name: 'Black Toner', hue: 'black', level: 41 }],
    },
  ]);
});

test('a document goes to the printer with its ticket', async () => {
  const id = await port.submit('Office_Laser', PAPER, TICKET);
  const sent = cups.asked.find(({ op }) => op === OP.print);
  expect(sent?.path).toBe('/printers/Office_Laser');
  expect(sent?.rest).toBeGreaterThan(5000);
  const ticket = sent?.answer.groups[1]?.facts;
  expect(ticket?.number('copies')).toBe(2);
  expect(ticket?.text('sides')).toBe('two-sided-long-edge');
  expect(ticket?.text('print-scaling')).toBe('none');
  expect(ticket?.text('print-color-mode')).toBe('monochrome');
  expect(port.state().jobs).toMatchObject([
    { id, name: PAPER.name, user: 'yuzu', state: 'waiting', pages: 6, printed: 0, again: false },
  ]);
});

test('jobs are held, let go, canceled, printed again and taken out of the list', async () => {
  const id = await port.submit('Office_Laser', PAPER, TICKET);
  const now = (): string | undefined => port.state().jobs[0]?.state;
  await port.hold(id);
  expect(now()).toBe('held');
  await port.release(id);
  expect(now()).toBe('waiting');
  await port.cancel(id);
  expect(port.state().jobs[0]).toMatchObject({ state: 'canceled', again: true });
  await port.again(id);
  expect(now()).toBe('waiting');
  await port.cancel(id);
  await port.cancel(id);
  expect(port.state().jobs).toEqual([]);
  await expect(port.hold(id)).rejects.toThrow('not there any more');
});

test('a job goes before another one, and the others keep their order', async () => {
  const ids: string[] = [];
  for (const name of ['a', 'b', 'c', 'd'])
    ids.push(await port.submit('Office_Laser', { ...PAPER, name }, TICKET));
  const names = (): string =>
    port
      .state()
      .jobs.map(({ name }) => name)
      .join('');
  const [a = '', b = '', c = '', d = ''] = ids;
  await port.before(d, b);
  expect(names()).toBe('adbc');
  await port.before(c, a);
  expect(names()).toBe('cadb');
  await port.before(b, d);
  expect(names()).toBe('cabd');
});

test('a printer is paused by those who may, and the others are told', async () => {
  await port.pause('Office_Laser');
  expect(port.state().printers[0]?.state).toBe('paused');
  await port.resume('Office_Laser');
  expect(port.state().printers[0]?.state).toBe('idle');
  cups.state.forbidden = true;
  await expect(port.pause('Office_Laser')).rejects.toThrow('not allowed');
  cups.state.reasons = ['offline-report'];
  await port.refresh();
  expect(port.state().printers[0]?.state).toBe('offline');
});

test('a computer without the service says so', async () => {
  const none = new CupsPrinting({
    server: new PrintServer('yuzu', '/nowhere/s'),
    run: () => Promise.resolve(''),
    own: () => Promise.resolve(null),
    report: () => undefined,
  });
  await none.refresh();
  expect(none.state().trouble).toBe('This computer has no printing service.');
});

test('printers near are read from what the network says, and only sound addresses are taken', async () => {
  const row = (name: string, kind: string, host: string, path: string): string =>
    `=;eth0;IPv4;${name};${kind};local;${host};192.168.1.9;631;"ty=Photo \\195\\169" "rp=${path}"`;
  expect(
    printersNear(
      [
        row('Pocket\\032Photo', '_ipps._tcp', 'pocket.local', 'ipp/print'),
        row('Pocket\\032Photo', '_ipp._tcp', 'pocket.local', 'ipp/print'),
        row('Bad', '_ipp._tcp', 'x@y', 'ipp/print'),
        row('Worse', '_ipp._tcp', 'x.local', 'a b;c'),
      ].join('\n'),
    ),
  ).toEqual([
    { name: 'Pocket Photo', model: 'Photo é', address: 'ipps://pocket.local:631/ipp/print' },
  ]);
  expect(queueName('Кафе / -x', new Set(['x']))).toBe('x_2');
  await port.add({ name: '-E evil', model: '', address: 'ipp://a.local:631/ipp' });
  expect(tools[0]?.slice(0, 7)).toEqual([
    'lpadmin',
    '-p',
    'E_evil',
    '-D',
    '-E evil',
    '-v',
    'ipp://a.local:631/ipp',
  ]);
});
