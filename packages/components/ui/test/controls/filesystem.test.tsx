// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, it, expect, vi } from 'vitest';
import { mizu, mizuAccentSelection } from '@kgx/theme-mizu';
import { rgba, colorToken, Theme } from '@kgx/ir';
import { resolveColorToSrgb } from '@kgx/host';
import {
  createMemoryFileSystem,
  FileManager,
  KgxUiProvider,
  KgxUiThemeScope,
  ScrollShadow,
  SidebarLayout,
  contrastWindowTheme,
  fileTagColors,
  useKgxUi,
  resolveWindowColors,
  tintWindowTheme,
  type FileSystemAdapter,
  type FileListing,
  type FileOperation,
} from '../../src/index.js';

const tree = {
  id: 'root',
  name: 'Home',
  children: [
    {
      id: 'docs',
      name: 'Documents',
      children: [{ id: 'music', name: 'Music', children: [{ id: 'song', name: 'Track.wav' }] }],
    },
    { id: 'empty', name: 'Empty', children: [] },
    { id: 'trash', name: 'Trash', children: [] },
  ],
};
const create = () =>
  createMemoryFileSystem(tree, {
    trashId: 'trash',
    tags: [
      ...Object.entries(fileTagColors).map(([name, color]) => ({ name, color })),
      { name: 'Important' },
    ],
    collections: { red: { name: 'Red', filter: (item) => !!item.tags?.includes('Red') } },
  });
const signal = new AbortController().signal;
function volume() {
  const fs = create();
  const run = (op: FileOperation) => {
    if (!fs.execute) throw Error('Missing operations');
    return fs.execute(op, signal);
  };
  const list = (id: string, query?: string) => fs.list(id, { signal, query });
  return { fs, run, list };
}
it('copies folders recursively with fresh identities, rejects cycles and protects originals', async () => {
  const { run, list } = volume();
  await expect(run({ type: 'move', id: 'docs', parentId: 'music' })).rejects.toMatchObject({
    code: 'invalidDestination',
  });
  await expect(run({ type: 'copy', id: 'docs', parentId: 'docs' })).rejects.toMatchObject({
    code: 'invalidDestination',
  });
  const duplicate = await run({ type: 'duplicate', id: 'docs' });
  expect(duplicate?.name).toBe('Documents copy');
  const nested = (await list(duplicate?.id ?? '', 'Track')).entries[0];
  expect(nested?.id).not.toBe('song');
  await run({ type: 'rename', id: nested?.id ?? '', name: 'Copy.wav' });
  expect((await list('docs', 'Track')).entries[0]?.name).toBe('Track.wav');
  const moved = await run({ type: 'move', id: 'music', parentId: 'empty' });
  expect(moved?.id).toBe('music');
  expect((await list('music')).path.map((x) => x.id)).toEqual(['root', 'empty', 'music']);
});
it('validates names, updates virtual collections, puts items back, and empties only the trash', async () => {
  const { run, list } = volume();
  for (const name of ['..', 'a/b', 'a\\b', '  '])
    await expect(run({ type: 'createFile', parentId: 'root', name })).rejects.toMatchObject({
      code: 'invalidName',
    });
  await expect(
    run({ type: 'createDirectory', parentId: 'root', name: 'documents' }),
  ).rejects.toMatchObject({ code: 'conflict' });
  const entry = await run({ type: 'createDirectory', parentId: 'root', name: 'Work' });
  const id = entry?.id ?? '';
  await run({ type: 'setTags', id, tags: ['Orange', 'Red'] });
  const tagged = (await list('red')).entries[0];
  expect(tagged?.color).toEqual(fileTagColors.Orange);
  expect(tagged?.tagColors).toEqual([fileTagColors.Orange, fileTagColors.Red]);
  await run({ type: 'setTags', id, tags: ['Important', 'Orange', 'Red'] });
  expect((await list('red')).entries[0]?.tagColors).toEqual([
    null,
    fileTagColors.Orange,
    fileTagColors.Red,
  ]);
  expect((await list('red')).entries[0]?.color).toEqual(fileTagColors.Orange);
  await run({ type: 'setTags', id, tags: ['Red'] });
  expect((await list('red')).entries[0]?.color).toEqual(fileTagColors.Red);
  await run({ type: 'trash', id });
  expect((await list('red')).entries).toHaveLength(0);
  await run({ type: 'restore', id });
  expect((await list('red')).entries[0]?.parentId).toBe('root');
  await run({ type: 'trash', id: 'docs' });
  await run({ type: 'emptyTrash' });
  await expect(list('music')).rejects.toMatchObject({ code: 'notFound' });
  expect((await list('root')).entries.some((x) => x.id === id)).toBe(true);
});

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
const dispose: (() => void)[] = [];
afterEach(() => {
  dispose.splice(0).forEach((fn) => fn());
  vi.restoreAllMocks();
  document.body.replaceChildren();
});
async function mount(element: React.ReactNode) {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  const parent = document.createElement('div');
  document.body.append(parent);
  const root = createRoot(parent);
  await act(async () =>
    root.render(
      <KgxUiProvider
        design={mizu}
        designSelection={mizuAccentSelection(mizu, 'Neutral', true)}
        mode="dark"
        viewport={{ reducedMotion: true }}
      >
        {element}
      </KgxUiProvider>,
    ),
  );
  dispose.push(() => act(() => root.unmount()));
  return parent;
}
function button(name: string) {
  const node = document.querySelector<HTMLButtonElement>('button[aria-label="' + name + '"]');
  if (!node) throw Error('Missing ' + name);
  return node;
}
async function command(name: string) {
  const node = [...document.querySelectorAll<HTMLButtonElement>('button')].find((node) =>
    node.textContent?.startsWith(name),
  );
  if (!node) throw Error('Missing command ' + name);
  await act(async () => node.click());
}
it('keeps global tag tokens and explicit overrides when mounting an existing tree', async () => {
  const custom = colorToken('hueTeal');
  const volume = createMemoryFileSystem({
    ...tree,
    children: [
      { id: 'album', name: 'Album', children: [], tags: ['Important', 'Orange'] },
      { id: 'notes', name: 'Notes', tags: ['Blue'], tagColors: [custom] },
    ],
  });
  const { entries } = await volume.list('root', { signal });
  expect(entries[0]?.tagColors).toEqual([null, fileTagColors.Orange]);
  expect(entries[0]?.color).toEqual(fileTagColors.Orange);
  expect(entries[1]?.tagColors).toEqual([custom]);
  expect(createMemoryFileSystem(tree, { tags: [] }).operations).not.toContain('setTags');
});

it('moves keyboard focus with selection and targets the focused entry for rename', async () => {
  await mount(<FileManager fileSystem={create()} />);
  await act(async () => button('Documents').click());
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
  });
  expect(document.activeElement).toBe(button('Empty'));
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'F2', bubbles: true }),
    );
  });
  expect(document.querySelector<HTMLInputElement>('input[aria-label="File name"]')?.value).toBe(
    'Empty',
  );
});

it('defers listing until expansion, tags a folder and tints the icon and dot together', async () => {
  const fs = create();
  const spy = vi.spyOn(fs, 'list');
  const parent = await mount(<FileManager fileSystem={fs} />);
  expect(spy.mock.calls.map(([id]) => id)).toEqual(['root']);
  await act(async () => button('Expand Documents').click());
  expect(spy.mock.calls.map(([id]) => id)).toEqual(['root', 'docs']);
  expect(button('Music')).toBeDefined();
  await act(async () => {
    button('Documents').dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 150,
        clientY: 150,
      }),
    );
  });
  await act(async () => button('Tag Orange').click());
  expect(button('Music')).toBeDefined();
  const row = button('Documents');
  expect(row.querySelector('[data-kgx-kind="file-tag"]')).toBeTruthy();
  expect(row.querySelector('stop')?.getAttribute('stop-color')).toMatch(/rgb\(255,/);
  expect(row.querySelector('stop')?.getAttribute('stop-color')).toBe('rgb(255,177,106)');
  expect(parent.textContent).toContain('Documents');
  await act(async () => button('More').click());
  await command('Duplicate');
  expect(button('Documents copy')).toBeDefined();
});
it('cancels stale loads, rejects late responses and retries failed reads', async () => {
  let finish: ((data: FileListing) => void) | undefined;
  let first: AbortSignal | undefined;
  let attempts = 0;
  const fs = create();
  const remote: FileSystemAdapter = {
    rootId: 'root',
    list(id, options) {
      if (id === 'root') {
        first = options.signal;
        return new Promise((resolve) => {
          finish = resolve;
        });
      }
      if (++attempts === 1) return Promise.reject(new Error('No access'));
      return fs.list(id, options);
    },
  };
  const parent = await mount(
    <FileManager
      fileSystem={remote}
      locations={[{ items: [{ id: 'docs', label: 'Go to Documents' }] }]}
    />,
  );
  await command('Go to Documents');
  expect(first?.aborted).toBe(true);
  expect(parent.textContent).toContain('No access');
  await command('Retry');
  expect(button('Music')).toBeDefined();
  await act(async () => finish?.(await fs.list('root', { signal })));
  expect(parent.textContent).not.toContain('Empty');
  expect(button('Music')).toBeDefined();
});

it('applies a progressive mask only above the scrolled content', async () => {
  const changed = vi.fn();
  const parent = await mount(
    <ScrollShadow
      variant="blur"
      maxRadius={5}
      fade
      edges={['top']}
      size={60}
      onVisibilityChange={changed}
    >
      Rows
    </ScrollShadow>,
  );
  const node = parent.querySelector<HTMLElement>('[data-kgx-scroll-shadow="true"]');
  if (!node) throw Error('Expected a fade mask');
  Object.defineProperties(node, { scrollHeight: { value: 400 }, clientHeight: { value: 120 } });
  await act(async () => {
    node.scrollTop = 78;
    node.dispatchEvent(new Event('scroll'));
  });
  expect(changed).toHaveBeenLastCalledWith('top');
  expect(parent.querySelectorAll('[style*="backdrop-filter"]')).toHaveLength(3);
  await act(async () => {
    node.scrollTop = 0;
    node.dispatchEvent(new Event('scroll'));
  });
  expect(changed).toHaveBeenLastCalledWith('none');
  expect(parent.querySelectorAll('[style*="backdrop-filter"]')).toHaveLength(0);
});
it('updates a host sidebar material and releases it on unmount', async () => {
  const backdrop = {
    update: vi.fn(),
    dispose: vi.fn(),
    getSnapshot: () => true,
    subscribe: () => () => {},
  };
  await mount(<SidebarLayout sidebar={{ backdrop, width: 195 }} />);
  expect(backdrop.update).toHaveBeenLastCalledWith(195, true);
  dispose.pop()?.();
  expect(backdrop.dispose).toHaveBeenCalledOnce();
});

it('animates sidebar collapse and expand with spring width and respects reducedMotion', async () => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  const backdrop = {
    update: vi.fn(),
    dispose: vi.fn(),
    getSnapshot: () => true,
    subscribe: () => () => {},
  };
  let setOpen!: React.Dispatch<React.SetStateAction<boolean>>;
  function Harness({ reducedMotion }: { readonly reducedMotion: boolean }) {
    const [open, updateOpen] = React.useState(true);
    setOpen = updateOpen;
    return (
      <KgxUiProvider viewport={{ reducedMotion }}>
        <SidebarLayout sidebarOpen={open} sidebar={{ backdrop, width: 220 }}>
          <div>Detail</div>
        </SidebarLayout>
      </KgxUiProvider>
    );
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  dispose.push(() => {
    act(() => root.unmount());
    host.remove();
  });

  await act(async () => root.render(<Harness reducedMotion={false} />));
  expect(host.querySelector('[data-slot="sidebar-layout-track"]')).not.toBeNull();
  expect(backdrop.update).toHaveBeenLastCalledWith(220, true);

  await act(async () => setOpen(false));
  // Still mounted while spring slides closed; unmounts once settled.
  expect(host.querySelector('[data-slot="sidebar-layout-track"]')).not.toBeNull();
  await act(async () => new Promise((r) => setTimeout(r, 420)));
  expect(host.querySelector('[data-slot="sidebar-layout-track"]')).toBeNull();
  const collapseWidths = backdrop.update.mock.calls.map(([w]) => w as number);
  expect(collapseWidths.some((w) => w > 0 && w < 220)).toBe(true);
  expect(backdrop.update).toHaveBeenLastCalledWith(0, true);

  backdrop.update.mockClear();
  await act(async () => setOpen(true));
  expect(host.querySelector('[data-slot="sidebar-layout-track"]')).not.toBeNull();
  await act(async () => new Promise((r) => setTimeout(r, 420)));
  const expandWidths = backdrop.update.mock.calls.map(([w]) => w as number);
  expect(expandWidths.every((w) => w > 0)).toBe(true);
  expect(backdrop.update).toHaveBeenLastCalledWith(220, true);

  // Reduced motion collapses immediately without waiting for spring ticks.
  await act(async () => root.render(<Harness reducedMotion={true} />));
  await act(async () => setOpen(false));
  expect(host.querySelector('[data-slot="sidebar-layout-track"]')).toBeNull();
  expect(backdrop.update).toHaveBeenLastCalledWith(0, true);
});

it('uses fade instead of progressive backdrop blur inside NavigationSidebar over a system backdrop', async () => {
  const sections = [
    { items: Array.from({ length: 12 }, (_, i) => ({ id: `item-${i}`, label: `Item ${i}` })) },
  ];
  const scrollAndCountBlurs = async (backdrop: boolean) => {
    const parent = await mount(
      <SidebarLayout sidebar={{ backdrop, header: <div>Header</div>, sections }} />,
    );
    const node = parent.querySelector<HTMLElement>('[data-kgx-scroll-shadow="true"]');
    if (!node) throw Error('Expected a sidebar scroll shadow');
    Object.defineProperties(node, { scrollHeight: { value: 420 }, clientHeight: { value: 140 } });
    await act(async () => {
      node.scrollTop = 64;
      node.dispatchEvent(new Event('scroll'));
    });
    const frame = node.closest('[data-kgx-kind="scroll-frame"]');
    if (!frame) throw Error('Expected a sidebar scroll frame');
    const blurs = frame.querySelectorAll('[style*="backdrop-filter"]').length;
    dispose.pop()?.();
    return blurs;
  };
  expect(await scrollAndCountBlurs(true)).toBe(0);
  expect(await scrollAndCountBlurs(false)).toBe(3);
});

it('places a round tag before the grid name, after list and column names and in the gallery inspector', async () => {
  const { fs, run } = volume();
  await run({ type: 'setTags', id: 'docs', tags: ['Red'] });
  const parent = await mount(<FileManager fileSystem={fs} defaultLocation="red" />);
  const order = () => {
    const row = button('Documents');
    const marker = row.querySelector('[data-kgx-kind="file-tag"]');
    const text = [...row.querySelectorAll('*')].find(
      (node) => node.childElementCount === 0 && node.textContent === 'Documents',
    );
    if (!text || !marker) throw new Error('Missing name or marker');
    return !!(text.compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_FOLLOWING);
  };
  expect(button('Sort by Date Last Opened').getAttribute('aria-pressed')).toBe('true');
  expect(order()).toBe(true);
  await act(async () => button('Columns').click());
  expect(order()).toBe(true);
  await act(async () => button('Icons').click());
  expect(order()).toBe(false);
  await act(async () => button('Gallery').click());
  expect(parent.querySelector('[data-kgx-kind="file-tag-label"]')?.textContent).toBe('Red');
  expect(parent.querySelector('[aria-label="Path"]')?.textContent).toContain('Home');
  await act(async () => button('Add Tag').click());
  await act(async () => button('Tag Important').click());
  expect(parent.querySelectorAll('[data-kgx-kind="file-tag-label"]')).toHaveLength(2);
});

it('tints backgrounds across theme scopes and preserves accent, tags and high contrast', async () => {
  expect(tintWindowTheme(Theme.default, false)).toBe(Theme.default);
  const tint = colorToken('hueOrange');
  const palette = mizuAccentSelection(mizu, 'Blue', true);
  function Probe() {
    const { theme, design } = useKgxUi();
    const roles = resolveWindowColors(theme);
    const color = theme.color('surface');
    expect(color).toEqual(design?.resolved.palette.colors.surface);
    expect(theme.color('hueOrange')).toEqual(
      rgba(255, theme.mode === 'light' ? 141 : 146, theme.mode === 'light' ? 40 : 48),
    );
    expect(theme.color('accent')).toEqual(theme.color('hueBlue'));
    const [red, , blue] = resolveColorToSrgb(roles.content, theme);
    return <span>{red - blue}</span>;
  }
  const parent = await mount(
    <>
      <KgxUiProvider design={mizu} designSelection={palette} mode="light" windowTint={tint}>
        <Probe />
      </KgxUiProvider>
      <KgxUiProvider design={mizu} designSelection={palette} mode="dark" windowTint={tint}>
        <Probe />
      </KgxUiProvider>
      <KgxUiProvider
        design={mizu}
        designSelection={palette}
        mode="dark"
        windowTint={tint}
        viewport={{ highContrast: true }}
      >
        <Probe />
      </KgxUiProvider>
    </>,
  );
  const redBias = [...parent.querySelectorAll('span')].map((x) => Number(x.textContent));
  expect(redBias[0]).toBeGreaterThan(0);
  expect(redBias[1]).toBeGreaterThan(0);
  expect(redBias[2]).toBe(0);
});

it('lowers the dark surface floor with subtle dark-only sidebar/window hairlines and leaves light mode untouched', async () => {
  expect(contrastWindowTheme(Theme.default, 0)).toBe(Theme.default);
  const tint = colorToken('hueOrange');
  const palette = mizuAccentSelection(mizu, 'Blue', true);
  function Probe({ id }: { readonly id: string }) {
    const { theme } = useKgxUi();
    const roles = resolveWindowColors(theme);
    const content = resolveColorToSrgb(roles.content, theme);
    const surface = resolveColorToSrgb(theme.color('surface'), theme);
    const secondary = resolveColorToSrgb(theme.color('surfaceSecondary'), theme);
    const elevated = resolveColorToSrgb(theme.color('surfaceElevated'), theme);
    const edge = resolveColorToSrgb(theme.color('borderSubtle'), theme);
    const sidebarEdge = resolveColorToSrgb(roles.sidebarBorder, theme);
    const windowEdge = resolveColorToSrgb(roles.windowBorder, theme);
    return (
      <span
        data-probe={id}
        data-content={`${content[0]},${content[1]},${content[2]}`}
        data-surface={`${surface[0]},${surface[1]},${surface[2]}`}
        data-secondary={`${secondary[0]},${secondary[1]},${secondary[2]}`}
        data-elevated={`${elevated[0]},${elevated[1]},${elevated[2]}`}
        data-edge={edge[3].toFixed(3)}
        data-sidebar-edge={sidebarEdge[3].toFixed(3)}
        data-window-edge={windowEdge[3].toFixed(3)}
      />
    );
  }
  const parent = await mount(
    <KgxUiProvider design={mizu} designSelection={palette} mode="dark" windowTint={tint}>
      <KgxUiThemeScope mode="dark" windowTint={tint} contrast={0}>
        <Probe id="dark-0" />
      </KgxUiThemeScope>
      <KgxUiThemeScope mode="dark" windowTint={tint} contrast={0.5}>
        <Probe id="dark-50" />
      </KgxUiThemeScope>
      <KgxUiThemeScope mode="dark" windowTint={tint} contrast={1}>
        <Probe id="dark-100" />
      </KgxUiThemeScope>
      <KgxUiThemeScope mode="light" windowTint={tint} contrast={0}>
        <Probe id="light-0" />
      </KgxUiThemeScope>
      <KgxUiThemeScope mode="light" windowTint={tint} contrast={1}>
        <Probe id="light-100" />
      </KgxUiThemeScope>
    </KgxUiProvider>,
  );
  const read = (id: string) => {
    const el = parent.querySelector<HTMLElement>(`[data-probe="${id}"]`);
    if (!el) throw new Error(`missing probe ${id}`);
    return {
      content: el.dataset.content,
      surface: el.dataset.surface,
      secondary: el.dataset.secondary,
      elevated: el.dataset.elevated,
      edge: Number(el.dataset.edge),
      sidebarEdge: Number(el.dataset.sidebarEdge),
      windowEdge: Number(el.dataset.windowEdge),
    };
  };
  const luma = (rgb: string | undefined) =>
    (rgb ?? '0,0,0').split(',').reduce((sum, n) => sum + Number(n), 0);
  const saturation = (rgb: string | undefined) => {
    const ch = (rgb ?? '0,0,0').split(',').map(Number);
    const hi = Math.max(...ch);
    const lo = Math.min(...ch);
    return hi > 0 ? (hi - lo) / hi : 0;
  };

  const d0 = read('dark-0');
  const d50 = read('dark-50');
  const d100 = read('dark-100');
  const l0 = read('light-0');
  const l100 = read('light-100');

  // Explorer/window floor reaches pure black, while secondary/elevated layers stay distinct.
  expect(d100.content).toBe('0,0,0');
  expect(d100.surface).toBe('0,0,0');
  expect(luma(d100.secondary)).toBeGreaterThan(0);
  expect(luma(d100.secondary)).toBeLessThan(luma(d0.secondary));
  expect(luma(d100.elevated)).toBeGreaterThan(luma(d100.secondary));
  // Lowering brightness scales RGB proportionally so tinted surfaces never oversaturate.
  expect(saturation(d100.secondary)).toBeLessThanOrEqual(saturation(d0.secondary) + 0.05);
  // Generic borders stay untouched; sidebar & window hairlines fade in subtly with contrast.
  expect(d100.edge).toBe(d0.edge);
  expect(d0.sidebarEdge).toBe(0);
  expect(d50.sidebarEdge).toBeGreaterThan(0);
  expect(d100.sidebarEdge).toBeGreaterThan(d50.sidebarEdge);
  expect(d100.sidebarEdge).toBeLessThanOrEqual(0.1);
  expect(d50.windowEdge).toBeGreaterThan(d0.windowEdge);
  expect(d100.windowEdge).toBeGreaterThan(d50.windowEdge);
  expect(d100.windowEdge).toBeLessThanOrEqual(0.15);

  // Light mode is completely unaffected by contrast.
  expect(l100).toEqual(l0);
  expect(l100.sidebarEdge).toBe(0);
});
