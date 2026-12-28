/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientWindowState, CompositorState } from '@kgx/spaces';
import type { Registry } from '@kgx/yuzu-registry/node';
import { programsAt } from './fixtures/programs.js';
import { createApps, ownerOf, programEnv, type Apps } from '../src/apps/port.js';
import { IconThemes } from '../src/apps/theme.js';
import { openStore } from '../src/services/store.js';

let home: string;
const put = async (file: string, text = ''): Promise<string> => {
  const path = join(home, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
  return path;
};
const entry = (name: string, exec: string, more = ''): string =>
  `[Desktop Entry]\nType=Application\nName=${name}\nExec=${exec}\n${more}`;
const env = () => ({ HOME: home, XDG_DATA_DIRS: `${home}/share`, PATH: process.env.PATH });

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'yuzuos-'));
});
afterEach(() => rm(home, { recursive: true, force: true }));

const LOOK = { appearance: 'default', tint: 'blue', dark: false } as const;
const WINDOW: ClientWindowState = {
  id: 7,
  kind: 'wayland',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  focused: false,
  minimized: false,
  maximized: false,
  fullscreen: false,
  wantsFrame: false,
};

function compositorOf(state: Partial<CompositorState> = { socket: 'wayland-9', display: 3 }) {
  let now: CompositorState = { windows: [], ...state };
  const listeners = new Set<() => void>();
  const close = vi.fn();
  return {
    state: () => now,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    close,
    set: (windows: readonly ClientWindowState[]) => {
      now = { ...now, windows };
      for (const listener of listeners) listener();
    },
  };
}

describe('the programs of the system', () => {
  it('finds icons by theme, its parents, hicolor, then the old folder', async () => {
    const theme = (inherits: string): string =>
      `[Icon Theme]\nInherits=${inherits}\nDirectories=48/apps,512/apps,scalable/apps,16/actions\n` +
      '[48/apps]\nSize=48\nContext=Applications\n[512/apps]\nSize=512\nContext=Applications\n' +
      '[scalable/apps]\nSize=64\nType=Scalable\nContext=Applications\n[16/actions]\nSize=16\nContext=Actions\n';
    await put('share/icons/Fancy/index.theme', theme('Base'));
    await put('share/icons/Base/index.theme', theme(''));
    await put('share/icons/hicolor/index.theme', theme(''));
    const small = await put('share/icons/hicolor/48/apps/one.png');
    const large = await put('share/icons/hicolor/512/apps/one.png');
    const base = await put('share/icons/Base/48/apps/two.png');
    await put('share/icons/hicolor/scalable/apps/two.svg');
    const old = await put('share/pixmaps/three.png');
    const themes = new IconThemes(env(), 'Fancy');
    expect(await themes.find('one')).toBe(large);
    expect(await themes.find('two')).toBe(base);
    expect(await themes.find('three.png')).toBe(old);
    expect(await themes.find(small)).toBe(small);
    expect(await themes.find('nothing')).toBeUndefined();
  });

  it('knows whose a window is', async () => {
    await put('share/applications/org.example.Editor.desktop', entry('Editor', 'x'));
    await put('share/applications/web.desktop', entry('Web', 'x', 'StartupWMClass=Navigator'));
    const registry = await programsAt(home, { env: env() });
    await registry.close();
    const entries = registry.state().programs;
    const owner = (appId?: string) => ownerOf(entries, { ...WINDOW, appId });
    expect(owner('org.example.Editor')).toBe('org.example.Editor');
    expect(owner('org.example.Editor.dialog')).toBe('org.example.Editor');
    expect(owner('navigator')).toBe('web');
    expect(owner('editor')).toBe('org.example.Editor');
    expect(owner('stranger')).toBe('stranger');
    expect(owner()).toBe('window-7');
  });
});

describe('running programs', () => {
  let apps: Apps;
  let registry: Registry;
  const report = vi.fn();
  const icon = vi.fn(async () => ({
    appearance: 'default' as const,
    variation: 'light' as const,
    png: Buffer.from('PNG'),
  }));

  async function open(compositor = compositorOf()) {
    await put(
      'share/applications/tell.desktop',
      entry('Tell', `sh -c "echo \\$WAYLAND_DISPLAY \\$DISPLAY > ${home}/told"`),
    );
    await put(
      'share/applications/stay.desktop',
      entry('Stay', 'sleep 60', `Icon=${home}/stay.png`),
    );
    await put('share/applications/none.desktop', entry('None', 'yuzuos-no-such-program'));
    await put('stay.png');
    registry = await programsAt(home, { env: env() });
    apps = createApps({
      registry,
      compositor,
      icons: { icon },
      themes: new IconThemes(env()),
      env: { ...env(), WAYLAND_DISPLAY: 'another', DISPLAY: ':0' },
      report,
    });
    return compositor;
  }
  afterEach(async () => {
    for (const id of apps.state().running) apps.quit(id);
    apps.stop();
    await registry.close();
    vi.clearAllMocks();
  });

  it('starts them on this compositor and not on the one around it', async () => {
    await open();
    apps.launch('tell');
    expect(apps.state().running).toEqual(['tell']);
    await vi.waitFor(async () =>
      expect(await readFile(join(home, 'told'), 'utf8')).toBe('wayland-9 :3\n'),
    );
    await vi.waitFor(() => expect(apps.state().running).toEqual([]));
    expect(programEnv({ DISPLAY: ':0' }, 'wayland-9')).not.toHaveProperty('DISPLAY');
  });

  it('tells of a program that does not start', async () => {
    await open();
    apps.launch('none');
    await vi.waitFor(() => expect(report).toHaveBeenCalledWith(expect.stringContaining('ENOENT')));
    expect(apps.state().running).toEqual([]);
    expect(apps.state().question?.title).toBe('“None” does not start.');
    apps.answer?.(false);
    expect(apps.state().question).toBeUndefined();
  });

  it('asks before the first start of a program from elsewhere, and only then', async () => {
    const image = Buffer.alloc(64);
    image.write('\x7fELF', 0, 'latin1');
    image.write('AI\x02', 8, 'latin1');
    const folder = join(home, 'Downloads');
    await mkdir(folder);
    await writeFile(join(folder, 'Draw.AppImage'), image);
    await open();
    const path = join(folder, 'Draw.AppImage');
    apps.launch(path);
    await vi.waitFor(() => expect(apps.state().question?.title).toBe('Open “Draw”?'));
    apps.answer?.(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await registry.trusts(await registry.at(path))).toBe(false);
    apps.launch(path);
    await vi.waitFor(() => expect(apps.state().question).toBeDefined());
    apps.answer?.(true);
    await vi.waitFor(async () => expect(await registry.trusts(await registry.at(path))).toBe(true));
  });

  it('removes a program after a question, and the list follows', async () => {
    await put('.local/share/applications/page.desktop', entry('Page', 'x'));
    await open();
    const has = () => apps.state().installed.some(({ id }) => id === 'page');
    expect(has()).toBe(true);
    expect(apps.state().installed.find(({ id }) => id === 'stay')?.removable).toBe(false);
    apps.remove?.('page');
    expect(apps.state().question).toMatchObject({ title: 'Remove “Page”?', action: 'Remove' });
    apps.answer?.(true);
    await vi.waitFor(() => expect(has()).toBe(false));
  });

  it('asks the windows of a program to close, and ends one that has none', async () => {
    const compositor = await open();
    apps.launch('stay');
    compositor.set([{ ...WINDOW, appId: 'stay' }]);
    apps.quit('stay');
    expect(compositor.close).toHaveBeenCalledWith(7);
    expect(apps.state().running).toEqual(['stay']);
    compositor.set([]);
    apps.quit('stay');
    await vi.waitFor(() => expect(apps.state().running).toEqual([]));
  });

  it('draws an icon once for each look and tells when it is there', async () => {
    await open();
    const changed = vi.fn();
    apps.subscribe(changed);
    expect(apps.icon('stay', LOOK)).toBeUndefined();
    expect(apps.icon('stay', LOOK)).toBeUndefined();
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());
    expect(apps.icon('stay', LOOK)).toBe('data:image/png;base64,UE5H');
    expect(icon).toHaveBeenCalledOnce();
    apps.icon('stay', { ...LOOK, dark: true });
    await vi.waitFor(() => expect(icon).toHaveBeenCalledTimes(2));
  });
});

describe('the arrangement on disk', () => {
  it('comes back, and nothing is there at first', async () => {
    const report = vi.fn();
    const store = openStore(join(home, 'state/yuzuos/desktop.json'), report);
    expect(store.load()).toBeNull();
    store.save('{"a":1}');
    store.save('{"a":2}');
    expect(store.load()).toBe('{"a":2}');
    expect(report).not.toHaveBeenCalled();
  });

  it('tells when it cannot be written', async () => {
    const report = vi.fn();
    openStore(join(await put('file'), 'desktop.json'), report).save('x');
    expect(report).toHaveBeenCalledOnce();
  });
});
