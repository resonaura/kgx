/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readZip, writeZip } from '../../editor/formats/zip.js';
import { phrase } from '../../../locale/phrase.js';
import {
  contentOf,
  fieldsOf,
  fileOf,
  filesOf,
  readJson,
  textOf,
  valueAt,
} from '../engine/items.js';
import { Halt, Trouble, type Action } from './types.js';

const base = { category: 'web' } as const;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
const NOT_WEB = 'This address does not begin with http or https.';

const lastOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

export const WEB: readonly Action[] = [
  {
    ...base,
    id: 'fetch',
    name: 'Get Contents of URL',
    glyph: 'globe',
    hue: 'green',
    line: 'Get contents of {url}',
    about: 'Asks a server on the web and gives its answer: a text, a dictionary or a file.',
    gives: 'Contents of URL',
    params: [
      { id: 'url', name: 'URL', kind: 'text' },
      {
        id: 'method',
        name: 'Method',
        kind: 'choice',
        initial: 'GET',
        choices: METHODS.map((id) => [id, id] as const),
      },
      { id: 'headers', name: 'Headers', kind: 'lines' },
      { id: 'body', name: 'Request Body', kind: 'lines', unless: { param: 'method', is: ['GET'] } },
    ],
    run: async (given, { host, signal }) => {
      const url = given.text('url').trim();
      if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) throw new Trouble(NOT_WEB);
      const headers = Object.fromEntries(
        given
          .text('headers')
          .split('\n')
          .flatMap((line) => {
            const at = line.indexOf(':');
            return at < 1 ? [] : [[line.slice(0, at).trim(), line.slice(at + 1).trim()] as const];
          }),
      );
      const method = given.choice('method');
      const body = given.text('body');
      const answer = await host.web(
        { url, method, headers, ...(method === 'GET' || body === '' ? {} : { body }) },
        signal,
      );
      if (answer.status >= 400)
        throw new Trouble(phrase('The server answered with {status}.', { status: answer.status }));
      const kind = answer.mime.split(';')[0]?.trim() ?? '';
      if (/json|^text\/|xml/.test(kind)) {
        const text = new TextDecoder().decode(answer.bytes);
        const read = kind.includes('json') ? readJson(text) : null;
        return read ? contentOf(read.value) : [text];
      }
      return [
        {
          type: 'file',
          name: decodeURIComponent(lastOf(new URL(url).pathname)) || 'File',
          mime: kind,
          bytes: answer.bytes,
        },
      ];
    },
  },
  {
    ...base,
    id: 'url',
    name: 'Open URL',
    glyph: 'globe',
    hue: 'blue',
    line: 'Open {url}',
    about: 'Opens a page in the browser.',
    params: [{ id: 'url', name: 'URL', kind: 'text' }],
    run: (given, { host }) => {
      const url = given.text('url').trim();
      if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) throw new Trouble(NOT_WEB);
      host.openLink(url);
    },
  },
  {
    ...base,
    id: 'dictionary',
    name: 'Dictionary',
    glyph: 'book',
    hue: 'orange',
    line: 'Dictionary',
    about: 'Several values, each under its key, written as JSON.',
    gives: 'Dictionary',
    params: [{ id: 'json', name: 'Dictionary', kind: 'code', initial: '{\n  "key": "value"\n}' }],
    run: (given) => {
      const read = readJson(given.text('json'));
      if (!read) throw new Trouble('This is no JSON.');
      return contentOf(read.value);
    },
  },
  {
    ...base,
    id: 'value',
    name: 'Get Dictionary Value',
    glyph: 'book',
    hue: 'orange',
    line: 'Get the value for {key} in {input}',
    about: 'Takes one value out of a dictionary. Dots lead inside: weather.temperature.',
    gives: 'Dictionary Value',
    params: [
      { id: 'key', name: 'Key', kind: 'text' },
      { id: 'input', name: 'Dictionary', kind: 'flow' },
    ],
    run: (given) => {
      const input = given.content('input');
      if (input.length === 0) return [];
      if (!fieldsOf(input) && !readJson(textOf(input[0] ?? '')))
        throw new Trouble('This is no dictionary.');
      return valueAt(input, given.text('key').trim());
    },
  },
  {
    ...base,
    id: 'choose-file',
    name: 'Select File',
    glyph: 'file',
    hue: 'blue',
    line: 'Select {many}',
    about: 'Asks which file to use.',
    gives: 'File',
    params: [
      {
        id: 'many',
        name: 'Select',
        kind: 'choice',
        initial: 'one',
        choices: [
          ['one', 'one file'],
          ['many', 'several files'],
        ],
      },
    ],
    run: async (given, { host }) => {
      const paths = await host.files.pick(given.choice('many') === 'many');
      if (paths.length === 0) throw new Halt();
      return Promise.all(
        paths.map(async (path) => fileOf(lastOf(path), await host.files.read(path), path)),
      );
    },
  },
  {
    ...base,
    id: 'read',
    name: 'Read File',
    glyph: 'file',
    hue: 'blue',
    line: 'Read the file {path}',
    about: 'Gives the file at a path. “~” is your home folder.',
    gives: 'File',
    params: [{ id: 'path', name: 'Path', kind: 'text' }],
    run: async (given, { host }) => {
      const path = given.text('path').trim();
      if (path === '') throw new Trouble('No file is chosen.');
      return [fileOf(lastOf(path), await host.files.read(path), path)];
    },
  },
  {
    ...base,
    id: 'write',
    name: 'Save File',
    glyph: 'file',
    hue: 'blue',
    line: 'Save {input} to {path}',
    about: 'Writes what it is given to a file. Without a path it asks where to.',
    gives: 'Saved File',
    params: [
      { id: 'input', name: 'File', kind: 'flow' },
      { id: 'path', name: 'Path', kind: 'text' },
    ],
    run: async (given, { host }) => {
      const files = filesOf(given.content('input'));
      if (files.length === 0) throw new Trouble('There is nothing to save.');
      const wanted = given.text('path').trim();
      const made = [];
      for (const file of files) {
        let path: string | null;
        if (wanted === '') path = await host.files.save(file.name, file.bytes);
        else {
          // Several files, or a path that ends as a folder does, keep their names.
          const folder = files.length > 1 || wanted.endsWith('/');
          path = await host.files.write(
            folder ? `${wanted.replace(/\/$/, '')}/${file.name}` : wanted,
            file.bytes,
          );
        }
        if (path === null) throw new Halt();
        made.push(fileOf(lastOf(path), file.bytes, path));
      }
      return made;
    },
  },
  {
    ...base,
    id: 'archive',
    name: 'Make Archive',
    glyph: 'archive',
    hue: 'amber',
    line: 'Make archive {name} from {input}',
    about: 'Puts files into one ZIP file.',
    gives: 'Archive',
    params: [
      { id: 'name', name: 'Name', kind: 'text', initial: 'Archive' },
      { id: 'input', name: 'Files', kind: 'flow' },
    ],
    run: async (given) => {
      const files = filesOf(given.content('input'));
      if (files.length === 0) throw new Trouble('No file is chosen.');
      const taken = new Set<string>();
      const entries = files.map(({ name, bytes: data }) => {
        let free = name;
        for (let count = 2; taken.has(free); count += 1)
          free = name.replace(/(\.[^.]*)?$/, ` ${count}$1`);
        taken.add(free);
        return { name: free, data };
      });
      const name = given.text('name').trim().replaceAll('/', '-') || 'Archive';
      return [fileOf(name.endsWith('.zip') ? name : `${name}.zip`, await writeZip(entries))];
    },
  },
  {
    ...base,
    id: 'unarchive',
    name: 'Extract Archive',
    glyph: 'archive',
    hue: 'amber',
    line: 'Extract {input}',
    about: 'Takes the files out of a ZIP file.',
    gives: 'Files',
    params: [{ id: 'input', name: 'Archive', kind: 'flow' }],
    run: async (given) => {
      const files = await Promise.all(
        filesOf(given.content('input')).map(({ bytes }) => readZip(bytes)),
      );
      return files.flatMap((all) => [...all].map(([name, bytes]) => fileOf(lastOf(name), bytes)));
    },
  },
];
