/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { createMemoryFileSystem, KgxUiProvider } from '@kgx/ui';
import { createValue, type Volume, type VolumesPort } from '../src/index.js';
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

async function mount(session: FilesSession, volumes?: VolumesPort): Promise<void> {
  const parent = document.createElement('div');
  document.body.append(parent);
  const root = createRoot(parent);
  unmount = () => act(() => root.unmount());
  await act(async () =>
    root.render(
      <KgxUiProvider design={mizu} mode="dark" viewport={{ reducedMotion: true }}>
        <FilesApp
          window={{ height: 480 }}
          disk={disk()}
          places={PLACES}
          first="root"
          session={session}
          {...(volumes ? { volumes } : {})}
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
