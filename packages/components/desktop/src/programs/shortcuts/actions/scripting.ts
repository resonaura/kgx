/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { contentOf, joined, jsonOf, numberOf, readJson } from '../engine/items.js';
import { workedOut } from '../engine/sum.js';
import { phrase } from '../../../locale/phrase.js';
import { Halt, Trouble, type Action } from './types.js';

export const CHECKS = [
  ['is', 'is'],
  ['is-not', 'is not'],
  ['contains', 'contains'],
  ['lacks', 'does not contain'],
  ['begins', 'begins with'],
  ['ends', 'ends with'],
  ['above', 'is greater than'],
  ['below', 'is less than'],
  ['any', 'has any value'],
  ['none', 'does not have any value'],
] as const;

export const rest = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((done, fail) => {
    const stop = (): void => {
      clearTimeout(timer);
      fail(new Halt());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      done();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });

const base = { category: 'scripting' } as const;

export const SCRIPTING: readonly Action[] = [
  {
    ...base,
    id: 'if',
    name: 'If',
    glyph: 'branch',
    hue: 'gray',
    block: 'if',
    line: 'If {input} {check} {value}',
    about: 'Runs its actions only when a condition is true, and others when it is not.',
    gives: 'If Result',
    params: [
      { id: 'input', name: 'Input', kind: 'flow' },
      { id: 'check', name: 'Condition', kind: 'choice', choices: CHECKS, initial: 'is' },
      { id: 'value', name: 'Value', kind: 'text', unless: { param: 'check', is: ['any', 'none'] } },
    ],
  },
  {
    ...base,
    id: 'repeat',
    name: 'Repeat',
    glyph: 'repeat',
    hue: 'gray',
    block: 'repeat',
    line: 'Repeat {count} times',
    about: 'Runs its actions again and again, as often as you say.',
    gives: 'Repeat Results',
    params: [{ id: 'count', name: 'Count', kind: 'number', initial: '2', least: 0, most: 10_000 }],
  },
  {
    ...base,
    id: 'each',
    name: 'Repeat with Each',
    glyph: 'repeat',
    hue: 'gray',
    block: 'each',
    line: 'Repeat with each item in {input}',
    about: 'Runs its actions once for every item of a list.',
    gives: 'Repeat Results',
    params: [{ id: 'input', name: 'Items', kind: 'flow' }],
  },
  {
    ...base,
    id: 'menu',
    name: 'Choose from Menu',
    glyph: 'menu',
    hue: 'gray',
    block: 'menu',
    line: 'Choose from menu with {prompt}',
    about: 'Shows a menu, and runs the actions of what is chosen in it.',
    gives: 'Menu Result',
    params: [{ id: 'prompt', name: 'Prompt', kind: 'text' }],
  },
  {
    ...base,
    id: 'pick',
    name: 'Choose from List',
    glyph: 'list',
    hue: 'gray',
    line: 'Choose from {input}',
    about: 'Shows a list and goes on with what is chosen in it.',
    gives: 'Chosen Item',
    params: [
      { id: 'input', name: 'Items', kind: 'flow' },
      { id: 'prompt', name: 'Prompt', kind: 'text' },
    ],
    run: async (given, { host, t, locale, signal, name }) => {
      const items = given.content('input');
      if (items.length === 0) throw new Trouble('There is nothing to choose from.');
      const { action } = await host.ask(
        {
          title: given.text('prompt') || name,
          choices: items.map((item, at) => ({
            id: String(at),
            label: joined([item], locale).slice(0, 200),
          })),
          actions: [{ id: 'cancel', label: t('Cancel'), variant: 'secondary' }],
        },
        signal,
      );
      const chosen = action === null ? undefined : items[Number(action)];
      if (chosen === undefined) throw new Halt();
      return [chosen];
    },
  },
  {
    ...base,
    id: 'ask',
    name: 'Ask for Input',
    glyph: 'ask',
    hue: 'blue',
    line: 'Ask for {kind} with {prompt}',
    about: 'Asks you for a text or a number while the shortcut runs.',
    gives: 'Provided Input',
    params: [
      {
        id: 'kind',
        name: 'Input Type',
        kind: 'choice',
        initial: 'text',
        choices: [
          ['text', 'Text'],
          ['number', 'Number'],
          ['url', 'URL'],
        ],
      },
      { id: 'prompt', name: 'Prompt', kind: 'text' },
      { id: 'answer', name: 'Default Answer', kind: 'text' },
    ],
    run: async (given, { host, t, signal, name }) => {
      const { action, values } = await host.ask(
        {
          title: given.text('prompt') || name,
          fields: [{ id: 'answer', defaultValue: given.text('answer') }],
          actions: [
            { id: 'cancel', label: t('Cancel'), variant: 'secondary' },
            { id: 'done', label: t('Done'), variant: 'primary' },
          ],
        },
        signal,
      );
      if (action !== 'done') throw new Halt();
      const answer = values.answer ?? '';
      if (given.choice('kind') !== 'number') return [answer];
      const value = numberOf([answer]);
      if (value === null) throw new Trouble(phrase('“{text}” is not a number.', { text: answer }));
      return [value];
    },
  },
  {
    ...base,
    id: 'set',
    name: 'Set Variable',
    glyph: 'variable',
    hue: 'orange',
    line: 'Set variable {name} to {input}',
    about: 'Keeps a value under a name, for the actions after it.',
    params: [
      { id: 'name', name: 'Variable Name', kind: 'text' },
      { id: 'input', name: 'Value', kind: 'flow' },
    ],
    run: (given, { variables }) => {
      const name = given.text('name').trim();
      if (name === '') throw new Trouble('The variable has no name.');
      variables.set(name, given.content('input'));
      return given.content('input');
    },
  },
  {
    ...base,
    id: 'add',
    name: 'Add to Variable',
    glyph: 'variable',
    hue: 'orange',
    line: 'Add {input} to {name}',
    about: 'Puts a value at the end of the list that a variable keeps.',
    params: [
      { id: 'name', name: 'Variable Name', kind: 'text' },
      { id: 'input', name: 'Value', kind: 'flow' },
    ],
    run: (given, { variables }) => {
      const name = given.text('name').trim();
      if (name === '') throw new Trouble('The variable has no name.');
      const all = [...(variables.get(name) ?? []), ...given.content('input')];
      variables.set(name, all);
      return all;
    },
  },
  {
    ...base,
    id: 'get',
    name: 'Get Variable',
    glyph: 'variable',
    hue: 'orange',
    line: 'Get {name}',
    about: 'Gives the value that is kept under a name.',
    gives: 'Variable',
    params: [{ id: 'name', name: 'Variable Name', kind: 'from', source: 'variables' }],
    run: (given, { variables }) => {
      const name = given.text('name').trim();
      const found = variables.get(name);
      if (!found) throw new Trouble(phrase('There is no variable “{name}” yet.', { name }));
      return found;
    },
  },
  {
    ...base,
    id: 'calculate',
    name: 'Calculate',
    glyph: 'sum',
    hue: 'gray',
    line: 'Calculate {sum}',
    about: 'Works out a sum, as (3 + 4) × 2.',
    gives: 'Calculation Result',
    params: [{ id: 'sum', name: 'Expression', kind: 'text' }],
    run: (given) => {
      const text = given.text('sum');
      const value = workedOut(text);
      if (value === null || !Number.isFinite(value))
        throw new Trouble(phrase('“{text}” cannot be worked out.', { text }));
      return [value];
    },
  },
  {
    ...base,
    id: 'wait',
    name: 'Wait',
    glyph: 'clock',
    hue: 'gray',
    line: 'Wait {seconds} seconds',
    about: 'Does nothing for a while.',
    params: [
      { id: 'seconds', name: 'Seconds', kind: 'number', initial: '1', least: 0, most: 86_400 },
    ],
    run: (given, { signal }) => rest(given.number('seconds') * 1000, signal),
  },
  {
    ...base,
    id: 'notify',
    name: 'Show Notification',
    glyph: 'bell',
    hue: 'red',
    line: 'Show notification {body}',
    about: 'Tells you something in the corner of the screen.',
    params: [
      { id: 'body', name: 'Text', kind: 'text' },
      { id: 'title', name: 'Title', kind: 'text' },
    ],
    run: async (given, { host, name }) => {
      await host.order({
        do: 'notify',
        title: given.text('title') || name,
        body: given.text('body'),
      });
    },
  },
  {
    ...base,
    id: 'alert',
    name: 'Show Alert',
    glyph: 'alert',
    hue: 'yellow',
    line: 'Show alert {text}',
    about: 'Shows a message and waits until you have read it.',
    params: [
      { id: 'text', name: 'Text', kind: 'text' },
      { id: 'title', name: 'Title', kind: 'text' },
      {
        id: 'cancel',
        name: 'Cancel Button',
        kind: 'choice',
        initial: 'yes',
        choices: [
          ['yes', 'Shown'],
          ['no', 'Hidden'],
        ],
      },
    ],
    run: async (given, { host, t, signal, name }) => {
      const { action } = await host.ask(
        {
          title: given.text('title') || name,
          description: given.text('text'),
          actions: [
            ...(given.choice('cancel') === 'yes'
              ? [{ id: 'cancel', label: t('Cancel'), variant: 'secondary' } as const]
              : []),
            { id: 'ok', label: t('OK'), variant: 'primary' },
          ],
        },
        signal,
      );
      if (action !== 'ok' && given.choice('cancel') === 'yes') throw new Halt();
    },
  },
  {
    ...base,
    id: 'javascript',
    name: 'Run JavaScript',
    glyph: 'code',
    hue: 'yellow',
    line: 'Run JavaScript with {input}',
    about:
      'Runs a script of yours. “input” is what it is given, and “return” ends it with a value.',
    gives: 'JavaScript Result',
    params: [
      { id: 'input', name: 'Input', kind: 'flow' },
      { id: 'code', name: 'Script', kind: 'code', initial: 'return input;' },
    ],
    run: async (given, { host, scripts, signal }) => {
      if (!scripts)
        throw new Trouble('Scripts are switched off. Allow them in the settings of Shortcuts.');
      if (!host.javascript) throw new Trouble('Scripts cannot run here.');
      const made = await host.javascript(
        given.text('code'),
        JSON.stringify(jsonOf(given.content('input'))),
        signal,
      );
      const read = readJson(made);
      return read ? contentOf(read.value) : [made];
    },
  },
  {
    ...base,
    id: 'command',
    name: 'Run Shell Script',
    glyph: 'terminal',
    hue: 'gray',
    line: 'Run shell script with {input}',
    about: 'Runs a line of the shell. What it is given comes in as the standard input.',
    gives: 'Shell Script Result',
    params: [
      { id: 'input', name: 'Input', kind: 'flow' },
      { id: 'code', name: 'Script', kind: 'code', initial: 'date' },
    ],
    run: async (given, { host, scripts, signal, locale }) => {
      if (!scripts)
        throw new Trouble('Scripts are switched off. Allow them in the settings of Shortcuts.');
      if (!host.command) throw new Trouble('Scripts cannot run here.');
      const said = await host.command(
        given.text('code'),
        joined(given.content('input'), locale),
        signal,
      );
      const text = said.replace(/\n$/, '');
      return text === '' ? [] : [text];
    },
  },
  {
    ...base,
    id: 'run',
    name: 'Run Shortcut',
    glyph: 'play',
    hue: 'violet',
    line: 'Run {shortcut} with {input}',
    about: 'Runs another shortcut and goes on with what it gives.',
    gives: 'Shortcut Result',
    params: [
      { id: 'shortcut', name: 'Shortcut', kind: 'from', source: 'shortcuts' },
      { id: 'input', name: 'Input', kind: 'flow' },
    ],
    run: (given, { run }) => run(given.text('shortcut'), given.content('input')),
  },
  {
    ...base,
    id: 'stop',
    name: 'Stop Shortcut',
    glyph: 'stop',
    hue: 'red',
    line: 'Stop and give {output}',
    about: 'Ends the shortcut here.',
    params: [{ id: 'output', name: 'Result', kind: 'flow' }],
    run: (given) => {
      throw new Halt(given.content('output'), true);
    },
  },
];
