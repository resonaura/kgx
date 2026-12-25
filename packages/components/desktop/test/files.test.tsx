/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { createMemoryFileSystem, KgxUiProvider } from '@kgx/ui';
import { createValue, StrangeServerError, type Volume, type VolumesPort } from '../src/index.js';
import { FilesApp, filesMenus, FilesSession } from '../src/programs/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
const PLACES = [{ title: 'Places', items: [{ id: 'root', label: 'Home' }] }];

const disk = () => ({
  ...createMemoryFileSystem({
    id: 'root',
    name: 'Home',
    children: [
      { id: 'a', name: 'a.txt', size: 1 },
      { id: 'stick', name: 'Stick', children: [{ id: 'b', name: 'b.txt', size: 1 }] },
    ],
  }),
  tags: [{ name: 'Red' }],
  tagOf: () => undefined,
});

let unmount = (): void => undefined;
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
});
afterEach(() => {
  unmount();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

async function mount(
  session: FilesSession,
  volumes?: VolumesPort,
  more: Partial<React.ComponentProps<typeof FilesApp>> = {},
): Promise<void> {
  const parent = document.createElement('div');
  document.body.append(parent);
  const root = createRoot(parent);
  unmount = () => act(() => root.unmount());
  await act(async () =>
    root.render(
      <KgxUiProvider design={mizu} mode="dark" viewport={{ reducedMotion: true }}>
        <FilesApp
          window={{ width: 860, height: 480 }}
          disk={disk()}
          places={PLACES}
          first="root"
          session={session}
          {...(volumes ? { volumes } : {})}
          {...more}
        />
      </KgxUiProvider>,
    ),
  );
}
const labelled = (label: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const click = (element: Element | null | undefined) =>
  act(async () => element?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
const button = (text: string) =>
  [...document.querySelectorAll('button,[role="button"]')].find(
    ({ textContent }) => textContent === text,
  );

it('keeps the wishes of the person, and passes by what it cannot read', () => {
  let saved: string | null = null;
  const store = { load: () => saved, save: (text: string) => void (saved = text) };
  new FilesSession(store).change({ hidden: true, mode: 'list', without: ['root'] });
  expect(new FilesSession(store).wishes.state()).toMatchObject({
    hidden: true,
    mode: 'list',
    without: ['root'],
    endings: true,
  });
  saved = '{"mode":"none","hidden":3,"sort":{"key":"size","descending":true}}';
  expect(new FilesSession(store).wishes.state()).toMatchObject({
    hidden: false,
    mode: 'icons',
    sort: { key: 'size', descending: true },
  });
  saved = '{';
  expect(new FilesSession(store).wishes.state().mode).toBe('icons');
});

it('has menus that speak to the window in front', async () => {
  const session = new FilesSession();
  const entry = (menu: string, label: string) => {
    const found = filesMenus(session, PLACES)
      .find(({ id }) => id === menu)
      ?.items.find((item) => item !== 'separator' && 'label' in item && item.label === label);
    if (!found || found === 'separator' || !('onSelect' in found)) throw new Error(label);
    return found;
  };
  expect(entry('file', 'New Folder').disabled).toBe(true);
  await mount(session);
  await act(async () => entry('file', 'New Folder').onSelect?.());
  expect(document.querySelector('input[aria-label="File name"]')).not.toBeNull();
  await act(async () => entry('view', 'as List').onSelect?.());
  expect(entry('view', 'as List').checked).toBe(true);
  await act(async () => entry('file', 'Files Settings…').onSelect?.());
  expect(document.body.textContent).toContain('Ask before the Trash is emptied');
});

it('shows a file in its folder, in the window that is open and in the next one', async () => {
  const session = new FilesSession();
  session.visit('stick', ['b']);
  await mount(session);
  const chosen = () =>
    [...document.querySelectorAll('[aria-label="Files"] button[aria-pressed="true"]')].map((one) =>
      one.getAttribute('aria-label'),
    );
  expect(chosen()).toEqual(['b.txt']);
  await act(async () => session.visit('root', ['a']));
  expect(chosen()).toEqual(['a.txt']);
});

it('opens a disk that was closed, ejects it, and says why it could not', async () => {
  const volume = { id: 'stick', name: 'Stick', kind: 'removable', ejectable: true } as const;
  const value = createValue<readonly Volume[]>([volume]);
  const eject = vi.fn(async () => {
    throw new Error('A program still uses this disk.');
  });
  await mount(new FilesSession(), {
    ...value,
    mount: async () => {
      value.set(() => [{ ...volume, path: 'stick' }]);
      return 'stick';
    },
    eject,
    connect: async () => 'stick',
  });
  expect(labelled('Eject Stick')).toBeNull();
  await click(button('Stick'));
  expect(labelled('b.txt')).not.toBeNull();
  await click(labelled('Eject Stick'));
  expect(eject).toHaveBeenCalledWith('stick');
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('still uses');
  expect(labelled('a.txt')).not.toBeNull();
});

const press = (key: string, init: KeyboardEventInit = {}) =>
  act(async () =>
    labelled('a.txt')?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    ),
  );
const tabs = () =>
  [...(document.querySelector('[role="tablist"]')?.querySelectorAll('[role="tab"]') ?? [])].map(
    (tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`,
  );

it('has tabs, each at a place of its own', async () => {
  const session = new FilesSession();
  await mount(session);
  expect(tabs()).toEqual([]);
  await press('t', { metaKey: true });
  expect(tabs()).toEqual(['Home', 'Home*']);
  await act(async () => session.front?.manager()?.navigate('stick'));
  expect(tabs()).toEqual(['Home', 'stick*']);
  await act(async () => session.front?.tab('next'));
  expect(tabs()).toEqual(['Home*', 'stick']);
  await press('w', { metaKey: true });
  expect(tabs()).toEqual([]);
  expect(labelled('b.txt')).not.toBeNull();
  // The last one is closed with the window, by the shell.
  await act(async () => session.front?.tab('close'));
  expect(labelled('b.txt')).not.toBeNull();
});

const write = (label: string, text: string) =>
  act(async () => {
    const field = labelled(label);
    if (!(field instanceof HTMLInputElement)) throw new Error(label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });

it('asks for the password of a locked disk, and whether to trust a server', async () => {
  const volume = {
    id: 'stick',
    name: 'Safe',
    kind: 'disk',
    ejectable: true,
    locked: true,
  } as const;
  const value = createValue<readonly Volume[]>([volume]);
  const open = vi.fn(async (_id: string, password?: string) => {
    if (password !== 'tea') throw new Error('This is not the password of the disk.');
    return 'stick';
  });
  const connect = vi.fn(async (_address: string, _login?: unknown, trusted?: boolean) => {
    if (trusted !== true) throw new StrangeServerError('The key of nas is ab:cd.');
    return 'stick';
  });
  await mount(new FilesSession(), {
    ...value,
    mount: open,
    eject: async () => undefined,
    connect,
  });
  await click(button('Safe'));
  expect(open).not.toHaveBeenCalled();
  await write('Password', 'milk');
  await click(button('Unlock'));
  expect(document.body.textContent).toContain('not the password');
  await write('Password', 'tea');
  await click(button('Unlock'));
  expect(labelled('b.txt')).not.toBeNull();

  await press('k', { metaKey: true });
  await act(async () =>
    labelled('b.txt')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }),
    ),
  );
  await click(button('Connect'));
  expect(document.body.textContent).toContain('ab:cd');
  await click(button('Connect Anyway'));
  expect(connect).toHaveBeenLastCalledWith('smb://', undefined, true);
});

it('copies the way to what is chosen and not the files, and keeps a folder at the side', async () => {
  const session = new FilesSession();
  const onCopy = vi.fn();
  const files = createMemoryFileSystem({
    id: '/',
    name: 'Home',
    children: [
      { id: '/a.txt', name: 'a.txt', size: 1, kind: 'Text' },
      { id: '/Tea', name: 'Tea', children: [] },
    ],
  });
  await mount(session, undefined, {
    disk: { ...files, space: async () => 34e9 },
    onCopy,
    first: '/',
  });
  expect(document.querySelector('[role="status"]')?.textContent).toBe('2 items, 34 GB available');
  await click(labelled('a.txt'));
  await press('ç', { metaKey: true, altKey: true });
  expect(onCopy).toHaveBeenCalledWith('/a.txt');
  await press('=', { metaKey: true });
  expect(session.wishes.state().iconSize).toBe(76);
  await act(async () => session.change({ groupBy: 'kind' }));
  expect(document.body.textContent).toContain('Folders');
  await act(async () => session.keep('/Tea', true));
  expect(session.wishes.state().own).toEqual(['/Tea']);
  await click(button('Tea'));
  expect(labelled('a.txt')).toBeNull();
  await act(async () => session.keep('/Tea', false));
  expect(session.wishes.state().own).toEqual([]);
});

it('opens another window with its key and from the menu', async () => {
  const onNewWindow = vi.fn();
  const session = new FilesSession();
  const window = { width: 860, height: 480, controls: { active: true } };
  await mount(session, undefined, { onNewWindow, window });
  const field = document.activeElement;
  expect(field?.getAttribute('aria-label')).toBe('Files');
  const press = (held: KeyboardEventInit) =>
    act(async () =>
      field?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true, ...held }),
      ),
    );
  await press({ metaKey: true });
  expect(onNewWindow).toHaveBeenCalledTimes(1);
  await press({ metaKey: true, shiftKey: true });
  expect(onNewWindow).toHaveBeenCalledTimes(1);
  const labels = (menus: ReturnType<typeof filesMenus>) =>
    menus[0]?.items.flatMap((item) => (item !== 'separator' && 'label' in item ? item.label : []));
  expect(labels(filesMenus(session, PLACES, onNewWindow))?.[0]).toBe('New Window');
  expect(labels(filesMenus(session, PLACES))).not.toContain('New Window');
});
