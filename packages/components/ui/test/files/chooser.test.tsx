/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import {
  createMemoryFileSystem,
  FileChooser,
  KgxUiProvider,
  type FileChoice,
  type FileChooserProps,
} from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
const file = (id: string, name: string) => ({ id, name, size: 1 });
const tree = {
  id: 'root',
  name: 'Home',
  children: [
    { id: 'docs', name: 'Docs', children: [file('old', 'old.txt')] },
    file('a', 'a.txt'),
    file('b', 'b.txt'),
    file('p', 'p.png'),
  ],
};
const text = { name: 'Texts', accepts: ({ name }: { name: string }) => name.endsWith('.txt') };
const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

async function mount(props: Partial<FileChooserProps>) {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  const parent = document.createElement('div');
  document.body.append(parent);
  const root = createRoot(parent);
  const fileSystem = createMemoryFileSystem(tree);
  const done = vi.fn<(choice: FileChoice | null) => void>();
  await act(async () =>
    root.render(
      <KgxUiProvider design={mizu} mode="light" viewport={{ reducedMotion: true }}>
        <FileChooser fileSystem={fileSystem} onDone={done} {...props} />
      </KgxUiProvider>,
    ),
  );
  cleanup.push(() => act(() => root.unmount()));
  return { done, fileSystem };
}
const button = (name: string): HTMLButtonElement => {
  const node = [...document.querySelectorAll('button')].find(
    (one) => one.getAttribute('aria-label') === name || one.textContent === name,
  );
  if (!node) throw new Error(`Missing ${name}`);
  return node;
};
const has = (name: string): boolean => document.querySelector(`[aria-label="${name}"]`) !== null;
const press = (name: string, init: MouseEventInit = {}) =>
  act(async () => {
    button(name).dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
  });
const names = (choice: FileChoice | null | undefined) => choice?.entries.map(({ name }) => name);

describe('a dialog that opens files', () => {
  it('shows only the kinds it was asked for, and gives what is chosen', async () => {
    const { done } = await mount({ filters: [text] });
    expect(has('p.png')).toBe(false);
    expect(button('Open').disabled).toBe(true);
    await press('a.txt');
    await press('Open');
    expect(names(done.mock.lastCall?.[0])).toEqual(['a.txt']);
    expect(done.mock.lastCall?.[0]).toMatchObject({ directoryId: 'root', filter: 0 });
  });

  it('goes into a folder and does not give it', async () => {
    const { done } = await mount({});
    await press('Docs');
    await press('Open');
    expect(done).not.toHaveBeenCalled();
    expect(has('old.txt')).toBe(true);
  });

  it('gives a folder, or the one that is shown, where one is wanted', async () => {
    const { done } = await mount({ purpose: 'folder' });
    expect(has('a.txt')).toBe(false);
    await press('Choose');
    expect(done.mock.lastCall?.[0]?.entries.map(({ id }) => id)).toEqual(['root']);
    await press('Docs');
    await press('Choose');
    expect(names(done.mock.lastCall?.[0])).toEqual(['Docs']);
  });

  it('gives nothing when it is cancelled', async () => {
    const { done } = await mount({});
    await press('Cancel');
    expect(done).toHaveBeenCalledWith(null);
  });
});

describe('a dialog that saves', () => {
  it('gives a place and a name', async () => {
    const { done } = await mount({ purpose: 'save', defaultName: 'new.txt' });
    await press('Save');
    expect(done).toHaveBeenCalledWith({ directoryId: 'root', entries: [], name: 'new.txt' });
  });

  it('puts files into a folder that cannot be renamed, as Documents cannot', async () => {
    const disk = createMemoryFileSystem(tree);
    const fileSystem: typeof disk = {
      ...disk,
      list: async (id, options) => {
        const { path, entries } = await disk.list(id, options);
        return { path: path.map((part) => ({ ...part, readOnly: true })), entries };
      },
    };
    const { done } = await mount({ purpose: 'save', defaultName: 'new.txt', fileSystem });
    await press('Save');
    expect(done.mock.lastCall?.[0]).toMatchObject({ directoryId: 'root', name: 'new.txt' });
  });

  it('asks before it writes over a file', async () => {
    const { done } = await mount({ purpose: 'save', defaultName: 'a.txt' });
    await press('Save');
    expect(done).not.toHaveBeenCalled();
    await press('Replace');
    expect(done.mock.lastCall?.[0]).toMatchObject({ name: 'a.txt' });
    expect(names(done.mock.lastCall?.[0])).toEqual(['a.txt']);
  });

  it('takes no name that leads elsewhere', async () => {
    const { done } = await mount({ purpose: 'save', defaultName: '../a.txt' });
    await press('Save');
    expect(done).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('path');
  });

  it('makes a folder and goes into it', async () => {
    const { done } = await mount({ purpose: 'save', defaultName: 'a.txt' });
    await press('New Folder');
    await press('Save');
    expect(done.mock.lastCall?.[0]?.entries).toEqual([]);
    expect(done.mock.lastCall?.[0]?.directoryId).not.toBe('root');
  });
});
