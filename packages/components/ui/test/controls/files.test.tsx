/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import {
  FileBrowser,
  FolderIcon,
  WindowControls,
  KgxUiProvider,
  type FileItem,
} from '../../src/index.js';
import { sortFiles, filePath } from '../../src/primitives/navigation/files/model.js';

const file = { id: 'readme', name: 'Read me', size: 4 };
const root: FileItem = {
  id: 'root',
  name: 'Studio',
  children: [
    file,
    { id: 'empty', name: 'Folder 10', children: [] },
    {
      id: 'filled',
      name: 'Folder 2',
      children: [{ id: 'recording', name: 'Concert.wav', size: 282000 }],
    },
  ],
};
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});
function mount(element: React.ReactNode, width = 800) {
  // happy-dom has no layout engine. Supply the dimensions observed by the DOM host.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  const parent = document.createElement('div');
  document.body.append(parent);
  const client = createRoot(parent);
  act(() =>
    client.render(
      <KgxUiProvider design={mizu} mode="dark" viewport={{ reducedMotion: true }}>
        {element}
      </KgxUiProvider>,
    ),
  );
  cleanup.push(() => act(() => client.unmount()));
  return parent;
}
function button(label: string) {
  const node = document.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]');
  if (!node) throw Error('Missing button ' + label);
  return node;
}
const click = (label: string) => act(() => button(label).click());

describe('File browser', () => {
  it('opens once by two clicks, also when a busy page hears of the second one late', () => {
    const onOpen = vi.fn();
    mount(<FileBrowser root={root} defaultMode="icons" onOpen={onOpen} />);
    let time = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    const twice = (after: number) => {
      click('Read me');
      time += after;
      click('Read me');
      act(() => {
        button('Read me').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      });
      time += 5000;
    };
    twice(100);
    expect(onOpen).toHaveBeenCalledTimes(1);
    twice(900);
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('keeps folders ahead of files and resolves paths without mutating input', () => {
    const files = root.children ?? [];
    expect(sortFiles(files, { key: 'name' }).map((item) => item.id)).toEqual([
      'filled',
      'empty',
      'readme',
    ]);
    expect(sortFiles(files, { key: 'size', descending: true })[0]).toBe(file);
    expect(files[0]).toBe(file);
    expect(filePath([root], 'recording').map((item) => item.id)).toEqual([
      'root',
      'filled',
      'recording',
    ]);
    expect(filePath([root], 'gone')).toEqual([]);
  });
  it('draws vector covers with unique gradients and a sheet only when filled', () => {
    const parent = mount(
      <>
        <FolderIcon />
        <FolderIcon filled size={240} />
      </>,
    );
    expect(parent.querySelectorAll('svg')).toHaveLength(2);
    expect(parent.querySelectorAll('rect')).toHaveLength(1);
    expect(parent.querySelector('image,img')).toBeNull();
    const ids = [...parent.querySelectorAll('[id]')].map((node) => node.id);
    expect(new Set(ids).size).toBe(4);
  });
  it('handles all three window controls independently', () => {
    const commands = [vi.fn(), vi.fn(), vi.fn()];
    const parent = mount(
      <WindowControls onClose={commands[0]} onMinimize={commands[1]} onZoom={commands[2]} />,
    );
    expect(parent.querySelectorAll('button')).toHaveLength(3);
    for (const label of ['Close', 'Minimize', 'Zoom']) click(label);
    commands.forEach((command) => expect(command).toHaveBeenCalledTimes(1));
  });
  it('keeps selection across modes, expands rows and goes back and forward', () => {
    const parent = mount(<FileBrowser root={root} />);
    click('Expand Folder 2');
    expect(parent.textContent).toContain('Concert.wav');
    click('Folder 2');
    click('Columns');
    expect(button('Concert.wav')).toBeDefined();
    click('Concert.wav');
    expect(parent.textContent).toContain('282 KB');
    click('Gallery');
    expect(parent.textContent).toContain('282 KB');
    click('Icons');
    click('Folder 2');
    act(() => {
      button('Folder 2').dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }),
      );
    });
    expect(button('Back').disabled).toBe(false);
    click('Back');
    expect(button('Folder 10')).toBeDefined();
    click('Forward');
    expect(button('Concert.wav')).toBeDefined();
  });
  it('opens virtual tag results, visits real folders and returns to the same collection', () => {
    const locations = [{ items: [{ id: 'blue', label: 'Blue' }] }];
    const parent = mount(
      <FileBrowser
        locations={locations}
        root={root}
        collections={{ blue: root.children ?? [] }}
        defaultLocation="blue"
      />,
    );
    expect(parent.textContent).toContain('Blue');
    act(() => {
      button('Folder 2').dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }),
      );
    });
    expect(button('Concert.wav')).toBeDefined();
    click('Back');
    expect(button('Folder 10')).toBeDefined();
    expect(parent.querySelector('[role="toolbar"]')?.textContent).toContain('Blue');
  });
  it('keeps view and search controls available in a narrow pane', () => {
    mount(<FileBrowser root={root} />, 320);
    click('View');
    expect(document.querySelector('[role="menu"]')?.textContent).toContain('Gallery');
    click('View');
    click('Search');
    expect(document.querySelector('input[aria-label="Search files"]')).toBeTruthy();
    click('Clear search');
    expect(button('Back').disabled).toBe(true);
  });
  it('routes context actions to the clicked file and lets the user select a sort', () => {
    const action = vi.fn();
    const parent = mount(
      <FileBrowser
        root={root}
        menu={(item) => [{ label: 'Tag', onSelect: () => action(item?.id) }]}
      />,
    );
    act(() => {
      button('Folder 10').dispatchEvent(
        new MouseEvent('contextmenu', {
          clientX: 150,
          clientY: 100,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    const menu = document.querySelector('[role="menu"]');
    expect(menu?.getAttribute('aria-label')).toBe('Folder 10 actions');
    expect(parent.contains(menu)).toBe(false);
    const tag = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(
      (node) => node.textContent === 'Tag',
    );
    expect(tag).toBeDefined();
    act(() => tag?.click());
    expect(action).toHaveBeenCalledWith('empty');
    expect(document.querySelector('[role="menu"]')).toBeNull();
    click('Sort by');
    expect(
      document.querySelector('[role="menuitemcheckbox"][aria-checked="true"]')?.textContent,
    ).toBe('Name');
    const sort = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]'),
    ].find((node) => node.textContent === 'Size');
    act(() => sort?.click());
    expect(button('Sort by Size').getAttribute('aria-pressed')).toBe('true');
  });
  it('renders toolbar, sidebar, file icons, and folder badges using the selected icon pack and options', () => {
    const locations = [
      {
        title: 'Places',
        items: [
          { id: 'root', label: 'Studio', icon: 'home' },
          { id: 'filled', label: 'Folder 2', icon: 'music' },
        ],
      },
    ];
    const badgedRoot: FileItem = {
      ...root,
      icon: 'hard-drive',
      children: [
        ...(root.children ?? []),
        { id: 'utils', name: 'Utilities', badge: 'wrench', children: [] },
        { id: 'app', name: 'Books.app', icon: 'book-open' },
      ],
    };
    const renderBrowser = (
      iconPack: string,
      iconOptions?: Record<string, string | number | boolean>,
    ) => {
      const parent = mount(
        <KgxUiProvider
          design={mizu}
          mode="dark"
          iconPack={iconPack}
          iconOptions={iconOptions}
          viewport={{ reducedMotion: true }}
        >
          <FileBrowser
            root={badgedRoot}
            locations={locations}
            onShare={() => {}}
            onTag={() => {}}
          />
        </KgxUiProvider>,
      );
      const svgs = [...parent.querySelectorAll('svg')];
      expect(svgs.length).toBeGreaterThan(10);
      for (const svg of svgs) {
        expect(svg.querySelector('path,circle,rect,line,polyline,polygon')).not.toBeNull();
      }
      return parent.innerHTML;
    };

    const lucideHtml = renderBrowser('lucide');
    const msOutlineHtml = renderBrowser('material-symbols', { style: 'rounded', filled: false });
    const msSharpFilledHtml = renderBrowser('material-symbols', { style: 'sharp', filled: true });
    const phosphorDuotoneHtml = renderBrowser('phosphor', { weight: 'duotone' });

    expect(msOutlineHtml).not.toEqual(lucideHtml);
    expect(msSharpFilledHtml).not.toEqual(msOutlineHtml);
    expect(phosphorDuotoneHtml).not.toEqual(msOutlineHtml);
    expect(phosphorDuotoneHtml).toContain('opacity');
  });
});
