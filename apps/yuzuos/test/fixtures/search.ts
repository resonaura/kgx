/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { DesktopShell, type SearchHit } from '@kgx/desktop';
import { EMPTY, firstCalendar, firstReminders, textBlock, type Note } from '@kgx/desktop/data';
import { createMemoryStore, createMockSystem } from '@kgx/desktop/mocks';
import { connectCalendar, connectNotes, connectReminders } from '@kgx/yuzu-data/client';
import { LocalFiles } from '@kgx/yuzu-host/node';
import { openAssociations } from '../../src/apps/mime.js';
import { openSearch } from '../../src/services/search.js';

const folder = process.argv.at(-1) ?? '';
const home = join(folder, 'home');
const put = (path: string, text: string): void => {
  mkdirSync(dirname(join(home, path)), { recursive: true });
  writeFileSync(join(home, path), text);
};
put('Documents/Letter.txt', 'Dear Hana, the tree has its first fruit.');
put('Private/Diary.txt', 'I ate the fruit.');

const note = (id: string, title: string, text: string, more: Partial<Note> = {}): Note => ({
  id,
  folder: 'notes',
  created: 1,
  edited: 2,
  pinned: false,
  blocks: [textBlock('title', title), textBlock('body', text)],
  ...more,
});
const notesFile = join(folder, 'notes.db');
const calendarFile = join(folder, 'calendar.db');
const remindersFile = join(folder, 'reminders.db');
const notes = await connectNotes({ file: notesFile });
await notes.save({
  folders: EMPTY.folders,
  notes: [
    note('tea', 'Fruit tea', 'Slice the orchard fruit thinly.'),
    note('safe', 'Fruit safe', '', { sealed: { salt: 'a', iv: 'b', text: 'c' } }),
  ],
});
const calendar = await connectCalendar({ file: calendarFile });
await calendar.save(firstCalendar(Date.now()));
const reminders = await connectReminders({ file: remindersFile });
await reminders.save(firstReminders());

/** Speaks as a server of the assistant, and keeps what it was sent. */
const sent: { readonly body: string; readonly key: string | undefined }[] = [];
const server = createServer((request, response) => {
  let body = '';
  request.on('data', (part: Buffer) => (body += part.toString()));
  request.on('end', () => {
    sent.push({ body, key: request.headers.authorization });
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const content of ['In ', 'autumn.'])
      response.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
    response.end('data: [DONE]\n\n');
  });
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const place = server.address();
const address = `http://127.0.0.1:${typeof place === 'object' && place ? place.port : 0}/v1`;

const opened: string[] = [];
const start = (app: string, what: readonly string[]): void =>
  void opened.push(`${app} ${decodeURIComponent(what.join(' ')).replaceAll(home, '~')}`);
const reports: string[] = [];
const fs = new LocalFiles({
  home,
  data: join(folder, 'data'),
  report: (text) => reports.push(text),
});
const env = { HOME: home, XDG_DATA_HOME: join(folder, 'data'), XDG_DATA_DIRS: folder };
const search = openSearch({
  fs,
  opening: openAssociations({
    env,
    apps: () => [
      { id: 'notes', name: 'Notes', opens: ['text/plain'], categories: [], system: true },
    ],
    launch: async (app, what) => start(app, what),
  }),
  open: start,
  appOf: (program) => program,
  pathOf: () => undefined,
  copy: (text) => opened.push(`copy ${text}`),
  openLink: () => undefined,
  ring: () => undefined,
  secret: { get: async () => 'key', set: async () => undefined },
  files: {
    notes: notesFile,
    calendar: calendarFile,
    reminders: remindersFile,
    index: join(folder, 'files.db'),
  },
  stores: { habits: createMemoryStore(), timers: createMemoryStore(), rates: createMemoryStore() },
  report: (text) => reports.push(text),
  freshMs: 0,
});
const shell = new DesktopShell(createMockSystem({ content: () => null }).ports, [
  {
    id: 'main',
    frame: { x: 0, y: 0, width: 1280, height: 800 },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    scale: 1,
  },
]);
const wishes = { without: ['Private'], rates: false, address: '', model: 'small', notesTo: '' };
shell.wish({ search: wishes });
search.begin(shell);
const port = search.port(shell);
const find = async (query: string): Promise<readonly SearchHit[]> => {
  let hits: readonly SearchHit[] = [];
  await port.find(query, new AbortController().signal, (found) => {
    hits = found;
  });
  return hits;
};
const of = async (query: string, group: string): Promise<readonly SearchHit[]> =>
  (await find(query)).filter((hit) => hit.group === group);
const titles = (hits: readonly SearchHit[]) => hits.map(({ title }) => title);
const until = async (query: string, group: string): Promise<readonly SearchHit[]> => {
  for (let count = 0; count < 100; count += 1) {
    const hits = await of(query, group);
    if (hits.length > 0) return hits;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return [];
};
const textOf = async (hit: SearchHit | undefined): Promise<string | undefined> => {
  const { preview } = hit ?? {};
  const made =
    typeof preview === 'function'
      ? await preview(new AbortController().signal, () => undefined)
      : preview;
  return made?.text;
};

const files = await until('fruit', 'Files');
await files[0]?.actions[0].run();
files[0]?.actions.find(({ id }) => id === 'reveal')?.run();
const found = await of('fruit', 'Notes');
const locked = await textOf(found.find(({ title }) => title === 'Fruit safe'));
const off = await of('? when is the orchard ripe', 'Assistant');

const ask = async (notesTo: string): Promise<string | undefined> => {
  shell.wish({ search: { ...wishes, address, notesTo } });
  const question = `? when is the orchard ripe ${notesTo === '' ? 'here' : 'there'}`;
  const [first] = await of(question, 'Assistant');
  await first?.actions[0].run();
  const [second] = await of(question, 'Assistant');
  return textOf(second);
};
const before = sent.length;
const answers = [await ask(''), await ask(address)];
const event = titles(await of('today', 'Calendar')).length;
const reminder = titles(await of('milk', 'Reminders'));

await search.stop();
await notes.close();
await calendar.close();
await reminders.close();
server.close();
console.log(
  JSON.stringify({
    files: titles(files),
    opened,
    notes: titles(found).toSorted(),
    locked,
    reminder,
    off: off.length,
    before,
    answers,
    keys: sent.map(({ key }) => key),
    orchard: sent.map(({ body }) => body.includes('thinly')),
    event: event > 0,
    reports,
  }),
);
process.exit(0);
