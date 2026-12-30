/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { part, setup, text } from './screen.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const wait = (): Promise<unknown> => vi.advanceTimersByTimeAsync(700);

function notes() {
  const save = part('button', { label: 'Save', focuses: true, presses: true });
  const bold = part('switch', { label: 'Bold', states: { checked: false } });
  const size = part('slider', { label: 'Size', value: '12' });
  const off = part('button', { label: 'Share', states: { disabled: true } });
  const group = part('group', { label: 'Format' }, bold, size);
  const window = part(
    null,
    { mark: 'kgx-window-1', label: 'Notes' },
    part('heading', { label: 'Groceries', level: 1 }),
    save,
    group,
    off,
  );
  const other = part(null, { mark: 'kgx-window-2', label: 'Behind' }, text('Not to be heard'));
  const root = part(
    null,
    {},
    part('menubar', {}, part('menuitem', { label: 'File' })),
    window,
    other,
  );
  return { root, save, bold, size, off, group, window };
}

describe('the reader', () => {
  it('greets, tells the window in front, and goes through it alone', async () => {
    const { root } = notes();
    const { reader, said, line } = setup(root);
    reader.start();
    await wait();
    const words = said.map(({ text: one }) => one);
    expect(words[0]).toBe('Welcome to VoiceOver.');
    expect(words[1]).toBe('Notes, window');
    expect(words[2]).toContain('Groceries');
    expect(reader.items.map(({ name }) => name)).toEqual([
      'Groceries',
      'Save',
      'Bold',
      'Size',
      'Share',
    ]);

    reader.hear('next');
    await wait();
    expect(line()).toBe('Save, button, 2 of 5');
    reader.hear('next');
    await wait();
    expect(line()).toBe('Format, group, Bold, off, switch, 3 of 5');
    reader.hear('next');
    await wait();
    expect(line(), 'the group is known by now').toBe('Size, 12, slider, 4 of 5');
  });

  it('takes the keyboard along, and follows it', async () => {
    const { root, save } = notes();
    const { reader, did, screen, line } = setup(root);
    reader.start();
    await wait();
    reader.hear('next');
    expect(did).toEqual([`focus ${save.id}`]);
    reader.hear('first');
    await wait();
    expect(line()).toContain('Groceries');
    screen.focused = null;
    await wait();
    screen.focused = save.id;
    await wait();
    expect(line()).toContain('Save');
  });

  it('presses, changes and says what is dimmed', async () => {
    const { root, save, size } = notes();
    const { reader, did, cues, line } = setup(root, { takesFocus: false });
    reader.start();
    await wait();
    reader.hear('next');
    reader.hear('press');
    expect(did).toContain(`press ${save.id}`);
    expect(cues.at(-1)?.cue).toBe('press');
    reader.hear('next');
    reader.hear('next');
    reader.hear('more');
    expect(did.at(-1)).toBe(`adjust ${size.id} 1`);
    reader.hear('last');
    const before = did.length;
    reader.hear('press');
    await wait();
    expect(line()).toBe('dimmed');
    expect(did).toHaveLength(before);
    reader.hear('next');
    expect(cues.at(-1)?.cue, 'nothing is beyond the last one').toBe('edge');
  });

  it('tells what changes under the cursor', async () => {
    const { root, bold, window } = notes();
    const { reader, screen, line } = setup(root);
    reader.start();
    await wait();
    reader.hear('next');
    reader.hear('next');
    await wait();
    const next = { ...bold, states: { checked: true } };
    const swap = (node: typeof root): typeof root =>
      node.id === bold.id ? next : { ...node, children: node.children.map(swap) };
    screen.root = swap(root);
    await wait();
    expect(line()).toBe('on');
    expect(window.children).toHaveLength(4);
  });

  it('enters a group that is one item, and leaves it', async () => {
    const { root } = notes();
    const { reader, line } = setup(root, { grouping: 'enter' });
    reader.start();
    await wait();
    reader.hear('next');
    reader.hear('next');
    await wait();
    expect(line()).toBe('Format, group, 2 items, 3 of 4');
    reader.hear('enter');
    await wait();
    expect(line()).toContain('Bold');
    reader.hear('leave');
    await wait();
    expect(line()).toContain('Format');
  });

  it('puts what is in front first: a dialog, then a menu over it', async () => {
    const { root } = notes();
    const { reader, screen, said } = setup(root);
    reader.start();
    await wait();
    screen.root = {
      ...root,
      children: [
        ...root.children,
        part('dialog', { label: 'Delete this note?' }, part('button', { label: 'Delete' })),
      ],
    };
    await wait();
    expect(said.map((one) => one.text)).toContain('Delete this note?, dialog');
    expect(reader.items.map(({ name }) => name)).toEqual(['Delete']);
  });

  it('opens the rotor, goes through its lists, and jumps', async () => {
    const { root } = notes();
    const { reader, line } = setup(root);
    reader.start();
    await wait();
    reader.hear('rotor');
    expect(reader.state.state().lists?.lists.map(({ id }) => id)).toEqual([
      'headings',
      'controls',
      'landmarks',
    ]);
    expect(reader.keys.get('down')).toBe('list:down');
    reader.hear('list:right');
    reader.hear('list:down');
    reader.hear('list:go');
    await wait();
    expect(line()).toContain('Bold');
    expect(reader.state.state().lists).toBeNull();
    expect(reader.keys.has('down')).toBe(false);
  });

  it('hears the arrows alone with Quick Nav, but not while something is written', async () => {
    const field = part('textbox', { label: 'Title', value: 'a', focuses: true });
    const window = part(null, { mark: 'kgx-window-1', label: 'Notes' }, field);
    const root = part(null, {}, window);
    const { reader, screen, line } = setup(root, { quick: true, text: 'high' });
    reader.start();
    await wait();
    expect(reader.keys.get('right')).toBe('next');
    screen.focused = field.id;
    await wait();
    expect(reader.keys.has('right')).toBe(false);
    screen.root = {
      ...root,
      children: [{ ...window, children: [{ ...field, value: 'ab' }] }],
    };
    await wait();
    expect(line()).toBe('b');
  });

  it('does not tell what is written in a secret field', async () => {
    const field = part('textbox', { label: 'Password', focuses: true, states: { secret: true } });
    const root = part(null, {}, part(null, { mark: 'kgx-window-1', label: 'Sign In' }, field));
    const { reader, said, screen } = setup(root, { text: 'high' });
    screen.focused = field.id;
    reader.start();
    await wait();
    screen.root = {
      ...root,
      children: [
        part(null, { mark: 'kgx-window-1', label: 'Sign In' }, { ...field, value: 'hunter2' }),
      ],
    };
    await wait();
    expect(said.map((one) => one.text).join(' ')).not.toContain('hunter2');
    expect(said.map((one) => one.text).join(' ')).toContain('secure text field');
  });

  it('changes how it speaks for the programs of an activity', async () => {
    const { root } = notes();
    const { reader, screen, store } = setup(root, {
      activities: [{ id: 'a', name: 'Code', apps: ['terminal'], speech: 'low', rate: 80 }],
    });
    reader.start();
    expect(reader.settings.speech).toBe('high');
    screen.app = 'terminal';
    expect(reader.settings).toMatchObject({ speech: 'low', rate: 80, volume: 100 });
    expect(store.state().rate).toBe(50);
  });

  it('opens programs with keys of the person, and is quiet after it is turned off', async () => {
    const { root } = notes();
    const { reader, did, said, store } = setup(root, { commander: true });
    reader.start();
    await wait();
    expect(reader.keys.get('alt-n')).toBe('app:notes');
    reader.hear('app:notes');
    expect(did).toContain('open notes');
    store.toggle();
    reader.stop();
    await wait();
    expect(said.at(-1)?.text).toBe('VoiceOver is off.');
    const count = said.length;
    reader.hear('next');
    await wait();
    expect(said).toHaveLength(count);
  });

  it('plays its sounds from the side where the thing is', async () => {
    const left = part('button', { label: 'A', box: { x: 0, y: 0, width: 20, height: 20 } });
    const right = part('button', { label: 'B', box: { x: 980, y: 0, width: 20, height: 20 } });
    const root = part(null, {}, part(null, { mark: 'kgx-window-1', label: 'W' }, left, right));
    const { reader, cues, store } = setup(root);
    reader.start();
    await wait();
    reader.hear('next');
    expect(cues.at(-1)?.pan).toBeGreaterThan(0.8);
    reader.hear('previous');
    expect(cues.at(-1)?.pan).toBeLessThan(-0.8);
    store.change({ spatial: false });
    reader.hear('next');
    expect(cues.at(-1)?.pan).toBe(0);
    store.change({ effects: false });
    const count = cues.length;
    reader.hear('previous');
    expect(cues).toHaveLength(count);
  });
});
