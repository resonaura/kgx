/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import {
  createMemoryFileSystem,
  FileManager,
  type FileManagerHandle,
  KeyStyleScope,
  KgxUiProvider,
  type FileEntry,
  type FileItem,
  type FileManagerProps,
  type FileRights,
  type FileSystemAdapter,
  type FileWatch,
  fillText,
  UiLanguageProvider,
} from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
const file = (id: string, name: string): FileItem => ({ id, name, size: 1 });
const tree: FileItem = {
  id: 'root',
  name: 'Home',
  children: [
    { id: 'docs', name: 'Docs', children: [file('old', 'a.txt')] },
    { id: 'work', name: 'Work', children: [] },
    file('a', 'a.txt'),
    file('b', 'b.txt'),
    file('c', 'c.txt'),
    { id: 'Trash', name: 'Trash', children: [] },
  ],
};
const disk = (): FileSystemAdapter =>
  createMemoryFileSystem(tree, { trashId: 'Trash', pinned: ['Trash'] });
const signal = new AbortController().signal;
const names = async (fs: FileSystemAdapter, id = 'root') =>
  (await fs.list(id, { signal })).entries.map(({ name }) => name).toSorted();

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** Mounted with `words`, the manager is in another language. */
async function mount(
  fs: FileSystemAdapter,
  props: Partial<FileManagerProps> = {},
  words: Readonly<Record<string, string>> = {},
) {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  const parent = document.createElement('div');
  document.body.append(parent);
  const root = createRoot(parent);
  await act(async () =>
    root.render(
      <KgxUiProvider design={mizu} mode="dark" viewport={{ reducedMotion: true }}>
        <UiLanguageProvider
          value={{ locale: 'de', say: (text, values) => fillText(words[text] ?? text, values) }}
        >
          <KeyStyleScope style="command">
            <FileManager fileSystem={fs} defaultMode="icons" {...props} />
          </KeyStyleScope>
        </UiLanguageProvider>
      </KgxUiProvider>,
    ),
  );
  cleanup.push(() => act(() => root.unmount()));
}
const entry = (name: string): HTMLButtonElement => {
  const node = document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
  if (!node) throw new Error(`Missing ${name}`);
  return node;
};
const chosen = () =>
  [...document.querySelectorAll('[aria-label="Files"] button[aria-pressed="true"]')].map((node) =>
    node.getAttribute('aria-label'),
  );
const pointer = (type: string, x: number, y: number, held: PointerEventInit = {}) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: x,
    clientY: y,
    ...held,
  });
async function click(name: string, held: PointerEventInit = {}) {
  await act(async () => {
    entry(name).dispatchEvent(pointer('pointerdown', 0, 0, held));
    entry(name).dispatchEvent(pointer('pointerup', 0, 0, held));
    entry(name).click();
  });
}
async function press(key: string, held: KeyboardEventInit = {}) {
  const field = document.querySelector('[aria-label="Files"]');
  await act(async () => {
    field?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...held }),
    );
  });
}
async function command(name: string) {
  // With nested submenus, all open levels stay in the DOM; click in the innermost menu first.
  const menus = [...document.querySelectorAll('[role="menu"]')];
  const scope = menus.at(-1) ?? document;
  const node = [...scope.querySelectorAll<HTMLElement>('button')].find((button) =>
    button.textContent?.startsWith(name),
  );
  if (!node) throw new Error(`Missing command ${name}`);
  await act(async () => node.click());
}
async function menu(target: Element | null) {
  await act(async () => {
    target?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }),
    );
  });
}

it('chooses several with the keys for it, and throws them away and takes them back', async () => {
  const fs = disk();
  await mount(fs);
  await click('a.txt');
  await click('c.txt', { shiftKey: true });
  expect(chosen()).toEqual(['a.txt', 'b.txt', 'c.txt']);
  await click('b.txt', { metaKey: true });
  expect(chosen()).toEqual(['a.txt', 'c.txt']);
  await press('Backspace', { metaKey: true });
  expect(await names(fs)).toEqual(['b.txt', 'Docs', 'Trash', 'Work'].toSorted());
  await press('z', { metaKey: true });
  await press('z', { metaKey: true });
  expect(await names(fs)).toEqual(['Docs', 'Trash', 'Work', 'a.txt', 'b.txt', 'c.txt']);
  await press('a', { metaKey: true });
  expect(chosen()).toHaveLength(6);
});

it('makes a folder from the menu of the ground, and lets its name be written', async () => {
  const fs = disk();
  await mount(fs);
  await menu(document.querySelector('[aria-label="Files"]'));
  await command('New Folder');
  const field = document.querySelector<HTMLInputElement>('input[aria-label="File name"]');
  expect(field?.value).toBe('New Folder');
  await act(async () => {
    if (!field) return;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    set?.call(field, 'Plans');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  expect(await names(fs)).toContain('Plans');
  expect(chosen()).toEqual(['Plans']);
});

it('asks when a name is taken, and does as the person says', async () => {
  const fs = disk();
  await mount(fs);
  await click('a.txt');
  await press('c', { metaKey: true });
  await click('Docs');
  await click('Docs');
  await press('v', { metaKey: true });
  expect(document.body.textContent).toContain('“a.txt” is already there');
  await command('Keep Both');
  expect(await names(fs, 'docs')).toEqual(['a copy.txt', 'a.txt']);
  await press('v', { metaKey: true });
  await command('Stop');
  expect(await names(fs, 'docs')).toHaveLength(2);
});

it('takes what is chosen to a folder by hand, and copies with the key for it', async () => {
  const fs = disk();
  await mount(fs);
  await click('b.txt');
  await click('c.txt', { metaKey: true });
  // Six columns of 131 in 800: folders come first, so `Work` is the third and `b.txt` the fifth.
  const at = (column: number) => 4 + 131 * column + 40;
  const drag = async (held: PointerEventInit) => {
    await act(async () => {
      entry('b.txt').dispatchEvent(pointer('pointerdown', at(4), 40, held));
      entry('b.txt').dispatchEvent(pointer('pointermove', at(3), 40, held));
      entry('b.txt').dispatchEvent(pointer('pointermove', at(2), 40, held));
    });
    expect(document.querySelector('[data-kgx-kind="file-target"]')).not.toBeNull();
    await act(async () => {
      entry('b.txt').dispatchEvent(pointer('pointerup', at(2), 40, held));
    });
  };
  await drag({ altKey: true });
  expect(await names(fs, 'work')).toEqual(['b.txt', 'c.txt']);
  expect(await names(fs)).toContain('b.txt');
});

it('lets something beside it take what is dragged, and then moves nothing', async () => {
  const fs = disk();
  const seen = vi.fn();
  await mount(fs, {
    onDragOut: (entries, at, dropped) => {
      seen(entries.map(({ name }) => name).join(), at?.x ?? null, dropped);
      return at !== null && at.x > 700;
    },
  });
  await act(async () => {
    entry('b.txt').dispatchEvent(pointer('pointerdown', 568, 40));
    entry('b.txt').dispatchEvent(pointer('pointermove', 500, 40));
    entry('b.txt').dispatchEvent(pointer('pointermove', 306, 40));
  });
  expect(document.querySelector('[data-kgx-kind="file-target"]')).not.toBeNull();
  await act(async () => {
    entry('b.txt').dispatchEvent(pointer('pointermove', 790, 40));
  });
  expect(document.querySelector('[data-kgx-kind="file-target"]')).toBeNull();
  await act(async () => {
    entry('b.txt').dispatchEvent(pointer('pointerup', 790, 40));
  });
  expect(seen.mock.calls).toEqual([
    ['b.txt', 306, false],
    ['b.txt', 790, false],
    ['b.txt', 790, true],
    ['b.txt', null, false],
  ]);
  expect(await names(fs, 'work')).toEqual([]);
  expect(await names(fs)).toContain('b.txt');
});

describe('a folder that something is held over', () => {
  // Folders come first: `Docs`, `Trash`, `Work`, and then the files from the fourth column on.
  const at = (column: number) => 4 + 131 * column + 40;
  const ground = () => document.querySelector('[aria-label="Files"] [data-kgx-kind="file-field"]');
  const hold = async () => {
    await act(async () => {
      entry('b.txt').dispatchEvent(pointer('pointerdown', at(4), 40));
      entry('b.txt').dispatchEvent(pointer('pointermove', at(3), 40));
      entry('b.txt').dispatchEvent(pointer('pointermove', at(2), 40));
    });
    await act(async () => vi.advanceTimersByTime(1000));
  };
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('opens, and takes what is let go beside its entries', async () => {
    const fs = disk();
    const onLocationChange = vi.fn();
    await mount(fs, { onLocationChange });
    await hold();
    expect(onLocationChange).toHaveBeenLastCalledWith('work');
    await act(async () => {
      ground()?.dispatchEvent(pointer('pointermove', 500, 200));
      ground()?.dispatchEvent(pointer('pointerup', 500, 200));
    });
    expect(await names(fs, 'work')).toEqual(['b.txt']);
    expect(await names(fs)).not.toContain('b.txt');
  });

  it('lets the person come back when it is let go nowhere', async () => {
    const fs = disk();
    const onLocationChange = vi.fn();
    await mount(fs, { onLocationChange });
    await hold();
    await act(async () => {
      ground()?.dispatchEvent(pointer('pointermove', 900, 200));
      ground()?.dispatchEvent(pointer('pointerup', 900, 200));
    });
    expect(onLocationChange).toHaveBeenLastCalledWith('root');
    expect(await names(fs)).toContain('b.txt');
  });
});

it('draws a band around entries', async () => {
  await mount(disk());
  const ground = entry('Docs').parentElement?.parentElement?.parentElement;
  await act(async () => {
    ground?.dispatchEvent(pointer('pointerdown', 790, 300));
    ground?.dispatchEvent(pointer('pointermove', 700, 100));
    ground?.dispatchEvent(pointer('pointermove', 560, 60));
  });
  expect(document.querySelector('[data-kgx-kind="file-band"]')).not.toBeNull();
  await act(async () => {
    ground?.dispatchEvent(pointer('pointerup', 560, 60));
  });
  expect(chosen()).toEqual(['b.txt', 'c.txt']);
  expect(document.querySelector('[data-kgx-kind="file-band"]')).toBeNull();
});

it('opens with the program that is chosen, once or always', async () => {
  const open = vi.fn(async () => undefined);
  const setOpener = vi.fn(async () => undefined);
  const openers = async () => [
    { id: 'edit', name: 'Editor' },
    { id: 'notes', name: 'Notes' },
  ];
  await mount({ ...disk(), open, openers, setOpener });
  await menu(entry('a.txt'));
  await command('Open With');
  await command('Notes');
  expect(open).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'a' }),
    expect.anything(),
    'notes',
  );
  await menu(entry('a.txt'));
  await command('Open With');
  await command('Always Open With');
  await command('Notes');
  expect(setOpener).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), 'notes');
  await click('b.txt');
  await click('b.txt');
  // As the system does: on a busy machine the second click can come too late without it.
  await act(async () => {
    entry('b.txt').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  });
  expect(open).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'b' }),
    expect.anything(),
    undefined,
  );
});

it('asks before anything goes for good', async () => {
  const fs = disk();
  await mount(fs);
  await click('a.txt');
  await press('Backspace', { metaKey: true, altKey: true });
  await command('Cancel');
  expect(await names(fs)).toContain('a.txt');
  await press('Backspace', { metaKey: true, altKey: true });
  await command('Delete');
  expect(await names(fs)).not.toContain('a.txt');
  expect(await names(fs, 'Trash')).toEqual([]);
});

it('finds a name by its first letters, and hides endings where asked to', async () => {
  await mount(disk(), { endings: false, returnKey: 'rename' });
  await press('b');
  expect(chosen()).toEqual(['b.txt']);
  expect(entry('b.txt').textContent).toBe('b');
  await press('Enter');
  expect(document.querySelector<HTMLInputElement>('input[aria-label="File name"]')?.value).toBe(
    'b.txt',
  );
});

it('gives the keys back to the list when a name is written', async () => {
  const fs = disk();
  const handle = React.createRef<FileManagerHandle>();
  await mount(fs, { handle });
  await act(async () => handle.current?.commands.create('createDirectory'));
  const field = document.querySelector<HTMLInputElement>('input[aria-label="File name"]');
  expect(document.activeElement).toBe(field);
  await act(async () =>
    field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
  );
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Files');
});

describe('a change that takes long', () => {
  /** Copies only when the test says so. */
  function slow() {
    const fs = disk();
    const runs: { readonly watch: FileWatch | undefined; readonly end: () => void }[] = [];
    const execute: FileSystemAdapter['execute'] = async (operation, aborted, watch) => {
      if (operation.type === 'duplicate')
        await new Promise<void>((resolve, reject) => {
          runs.push({ watch, end: resolve });
          watch?.stop.addEventListener('abort', () => reject(new Error('stopped')));
        });
      return (await fs.execute?.(operation, aborted)) ?? null;
    };
    return { fs: { ...fs, execute }, runs };
  }
  const bar = () => document.querySelector('[role="progressbar"]');
  const tell = (watch: FileWatch | undefined, done: number) =>
    act(async () => watch?.onProgress(done, 4_000_000));

  it('is shown with its way to stop it, and other things go on', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(0);
    const { fs, runs } = slow();
    await mount(fs);
    await click('a.txt');
    await click('b.txt', { metaKey: true });
    await press('d', { metaKey: true });
    await tell(runs[0]?.watch, 1);
    expect(bar()).toBeNull();
    now.mockReturnValue(1000);
    await tell(runs[0]?.watch, 1_000_000);
    expect(bar()?.getAttribute('aria-valuenow')).toBe('1000000');
    expect(document.body.textContent).toContain('Copying “a.txt” and 1 more');
    // Something else meanwhile.
    await click('c.txt');
    await press('Backspace', { metaKey: true });
    expect(await names(fs)).not.toContain('c.txt');
    await command('Stop');
    expect(bar()).toBeNull();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(runs).toHaveLength(1);
    expect(await names(fs)).toEqual(['Docs', 'Trash', 'Work', 'a.txt', 'b.txt']);
  });

  it('comes to its end also when the window is closed', async () => {
    const { fs, runs } = slow();
    await mount(fs);
    await click('a.txt');
    await click('b.txt', { metaKey: true });
    await press('d', { metaKey: true });
    cleanup.pop()?.();
    runs[0]?.end();
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    runs[1]?.end();
    await vi.waitFor(async () => expect(await names(fs)).toHaveLength(8));
  });
});

it('says how large a folder is, and stops counting when nobody looks', async () => {
  let watched: AbortSignal | undefined;
  let end = (): void => undefined;
  const measure: FileSystemAdapter['measure'] = (_entry, aborted, tell) => {
    watched = aborted;
    tell(2048, 3);
    return new Promise((resolve) => (end = resolve));
  };
  await mount({ ...disk(), measure });
  await click('Docs');
  await press('i', { metaKey: true });
  expect(document.body.textContent).toMatch(/3 items…/);
  await act(async () => end());
  expect(document.body.textContent).toMatch(/3 items(?!…)/);
  // The keys are those of the dialog, not of the files behind it.
  const dialog = document.querySelector('[role="dialog"]');
  expect(document.activeElement).toBe(dialog);
  await act(async () => {
    dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(chosen()).toEqual(['Docs']);
  expect(watched?.aborted).toBe(true);
});

it('shows who may use an entry, and changes that, or says why not', async () => {
  let rights: FileRights = { owner: 'write', group: 'read', others: 'none', runs: false };
  const setAccess = vi.fn(async (_entry: FileEntry, next: FileRights) => {
    if (next.runs) throw new Error('This disk has no programs.');
    rights = next;
  });
  const access = async () => ({ ...rights, user: 'yuzu', team: 'staff', mayChange: true });
  await mount({ ...disk(), access, setAccess });
  const text = () => document.body.textContent ?? '';
  await click('a.txt');
  await press('i', { metaKey: true });
  expect(text()).toContain('yuzu');
  expect(text()).toContain('staff (group)');
  await act(async () => document.querySelector<HTMLElement>('[role="checkbox"]')?.click());
  expect(setAccess).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'a' }),
    expect.objectContaining({ owner: 'write', runs: true }),
    false,
  );
  expect(document.querySelector('[role="alert"]')?.textContent).toBe('This disk has no programs.');
  await command('Done');

  await click('Docs');
  await press('i', { metaKey: true });
  await command('Apply to What Is Inside');
  expect(setAccess).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'docs' }),
    expect.objectContaining({ group: 'read', others: 'none' }),
    true,
  );
});

it('speaks the language of the application, and leaves the names of files', async () => {
  const words = { '{count} items': '{count} Objekte', 'New Folder': 'Neuer Ordner' };
  await mount(disk(), {}, words);
  const text = () => document.body.textContent ?? '';
  expect(text()).toContain('6 Objekte');
  expect(text()).not.toContain('6 items');
  expect(entry('a.txt')).toBeTruthy();
});
