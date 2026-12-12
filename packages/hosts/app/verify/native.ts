/* SPDX-License-Identifier: Apache-2.0. */
// The application menu and launch events in a real macOS engine window: `pnpm check:native`.
// The menu bar is read back from AppKit, and an item is chosen with AppKit's own
// performActionForItemAtIndex:, the path a click takes.
import { createRequire } from 'node:module';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { KazumiGXRenderer } from '@kgx/native';
import { createNativeAppHost } from '@kgx/app/native';
import type { LaunchRequest } from '@kgx/app';

if (process.platform !== 'darwin') {
  console.log('check:native runs on macOS only; NOT VERIFIED on this system.');
  process.exit(0);
}

type Call = (...args: unknown[]) => unknown;
interface Koffi {
  load(path: string): { func(name: string, result: string, args: string[]): Call };
}
// koffi comes with @kgx/platform-desktop, which this package already depends on.
const koffi: Koffi = createRequire(import.meta.resolve('@kgx/platform-desktop'))('koffi');
const objc = koffi.load('/usr/lib/libobjc.A.dylib');
const getClass = objc.func('objc_getClass', 'void *', ['str']);
const selector = objc.func('sel_registerName', 'void *', ['str']);
const send = {
  object: objc.func('objc_msgSend', 'void *', ['void *', 'void *']),
  objectAt: objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'long']),
  count: objc.func('objc_msgSend', 'long', ['void *', 'void *']),
  mask: objc.func('objc_msgSend', 'ulong', ['void *', 'void *']),
  flag: objc.func('objc_msgSend', 'bool', ['void *', 'void *']),
  text: objc.func('objc_msgSend', 'str', ['void *', 'void *']),
  plain: objc.func('objc_msgSend', 'void', ['void *', 'void *']),
  at: objc.func('objc_msgSend', 'void', ['void *', 'void *', 'long']),
  string: objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'str']),
  objectWith: objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'void *']),
  add: objc.func('objc_msgSend', 'void', ['void *', 'void *', 'void *']),
  open: objc.func('objc_msgSend', 'void', ['void *', 'void *', 'void *', 'void *']),
};
const message = (target: unknown, name: string) => send.object(target, selector(name));
const title = (item: unknown) => String(send.text(message(item, 'title'), selector('UTF8String')));

// The actual AppKit delegate path. This does not establish LaunchServices registration.
function openUrls(urls: string[]): void {
  const array = message(getClass('NSMutableArray'), 'array');
  for (const url of urls) {
    const text = send.string(getClass('NSString'), selector('stringWithUTF8String:'), url);
    send.add(
      array,
      selector('addObject:'),
      send.objectWith(getClass('NSURL'), selector('URLWithString:'), text),
    );
  }
  const application = message(getClass('NSApplication'), 'sharedApplication');
  send.open(
    message(application, 'delegate'),
    selector('application:openURLs:'),
    application,
    array,
  );
}

interface MenuItem {
  readonly title: string;
  readonly key: string;
  readonly modifiers: number;
  readonly enabled: boolean;
  readonly items?: MenuItem[];
}

function read(menu: unknown): MenuItem[] {
  send.plain(menu, selector('update'));
  const items: MenuItem[] = [];
  for (let index = 0; index < Number(send.count(menu, selector('numberOfItems'))); index += 1) {
    const item = send.objectAt(menu, selector('itemAtIndex:'), index);
    // AppKit adds hidden copies of its own Edit items, for other shortcuts.
    if (send.flag(item, selector('isHidden'))) continue;
    const submenu = message(item, 'submenu');
    items.push({
      title: send.flag(item, selector('isSeparatorItem')) ? '-' : title(item),
      key: String(send.text(message(item, 'keyEquivalent'), selector('UTF8String'))),
      modifiers: Number(send.mask(item, selector('keyEquivalentModifierMask'))),
      enabled: Boolean(send.flag(item, selector('isEnabled'))),
      ...(submenu ? { items: read(submenu) } : {}),
    });
  }
  return items;
}

function choose(menuTitle: string, itemTitle: string): void {
  const bar = message(message(getClass('NSApplication'), 'sharedApplication'), 'mainMenu');
  for (let index = 0; index < Number(send.count(bar, selector('numberOfItems'))); index += 1) {
    const submenu = message(send.objectAt(bar, selector('itemAtIndex:'), index), 'submenu');
    if (!submenu || title(send.objectAt(bar, selector('itemAtIndex:'), index)) !== menuTitle)
      continue;
    for (let at = 0; at < Number(send.count(submenu, selector('numberOfItems'))); at += 1)
      if (title(send.objectAt(submenu, selector('itemAtIndex:'), at)) === itemTitle) {
        send.at(submenu, selector('performActionForItemAtIndex:'), at);
        return;
      }
  }
  throw new Error(`No ${menuTitle} → ${itemTitle} in the menu bar.`);
}

const COMMAND = 1 << 20;
const SHIFT = 1 << 17;
const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
const check = async (name: string, run: () => void | Promise<void>) => {
  try {
    await run();
    results.push({ name, ok: true });
  } catch (error) {
    results.push({
      name,
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }
};

const renderer = new KazumiGXRenderer(() => {});
renderer.init({ title: 'KazumiGX menu check', width: 480, height: 240, focus: false });
const frames = setInterval(() => renderer.tick(), 8);
const directory = await mkdtemp(join(tmpdir(), 'kgx-launch-native-'));
const file = join(directory, 'picked file.txt');
await writeFile(file, 'native launch probe');
openUrls(['kgx-probe://early', pathToFileURL(file).href]);
const app = createNativeAppHost({
  renderer,
  appId: 'dev.kgx.menucheck',
  exit: (code) => process.exit(code),
  launch: { argv: [], cwd: process.cwd() },
  schemes: ['kgx-probe'],
});
const opened: LaunchRequest[] = [];
const stopOpen = app.launch.support.supported
  ? app.launch.onOpen((request) => opened.push(request))
  : undefined;
const chosen: string[] = [];
app.applicationMenu.onSelect((id) => chosen.push(id));
const wait = async (until: () => boolean, label: string) => {
  for (let tries = 0; tries < 100 && !until(); tries += 1)
    await new Promise((resolve) => setTimeout(resolve, 20));
  if (!until()) throw new Error(`${label} did not happen.`);
};

await check('AppKit launch URLs and files wait for the first JavaScript listener', async () => {
  if (!app.launch.support.supported) throw new Error(app.launch.support.reason);
  await wait(() => opened.length >= 2, 'Buffered open requests');
  if (
    JSON.stringify(opened) !==
    JSON.stringify([
      { kind: 'url', url: 'kgx-probe://early' },
      { kind: 'file', path: file },
    ])
  )
    throw new Error('Buffered open requests changed order or file decoding.');
  openUrls([
    'kgx-probe://later',
    'other://ignored',
    pathToFileURL(join(directory, 'missing')).href,
  ]);
  await wait(() => opened.length >= 3, 'A later open request');
  if (opened.length !== 3 || opened[2]?.kind !== 'url' || opened[2].url !== 'kgx-probe://later')
    throw new Error('Later open requests were not filtered.');
});

await check('the native application menu is supported on macOS', () => {
  if (!app.applicationMenu.support.supported) throw new Error(app.applicationMenu.support.reason);
});
await check('the menu bar shows the roles and items it was given', async () => {
  await app.applicationMenu.set([
    { type: 'role', role: 'appMenu' },
    { type: 'role', role: 'editMenu' },
    {
      type: 'submenu',
      label: 'Conformance',
      items: [
        { id: 'conformance', label: 'Conformance item', accelerator: 'CmdOrCtrl+Shift+K' },
        { type: 'separator' },
        { id: 'off', label: 'Unavailable', enabled: false, accelerator: 'CmdOrCtrl+Shift+J' },
        {
          type: 'submenu',
          label: 'Closed submenu',
          enabled: false,
          items: [{ id: 'inner', label: 'Inner' }],
        },
      ],
    },
    { type: 'role', role: 'windowMenu' },
  ]);
  const bar = read(message(message(getClass('NSApplication'), 'sharedApplication'), 'mainMenu'));
  console.log(
    `Menu bar: ${JSON.stringify(bar.map((menu) => [menu.title, menu.items?.map((item) => item.title)]))}`,
  );
  const titles = bar.map((menu) => menu.title);
  if (JSON.stringify(titles.slice(1)) !== JSON.stringify(['Edit', 'Conformance', 'Window']))
    throw new Error(`Menus: ${titles.join(', ')}`);
  // macOS appends its own items (AutoFill, Dictation, Emoji & Symbols) to a menu named Edit.
  const edit = bar[1]?.items?.map((item) => item.title).slice(0, 7);
  if (
    JSON.stringify(edit) !==
    JSON.stringify(['Undo', 'Redo', '-', 'Cut', 'Copy', 'Paste', 'Select All'])
  )
    throw new Error(`Edit menu: ${edit?.join(', ')}`);
  const [item, , off, closed] = bar[2]?.items ?? [];
  if (item?.key !== 'k' || (item.modifiers & (COMMAND | SHIFT)) !== (COMMAND | SHIFT))
    throw new Error(`Key equivalent: ${item?.key} ${item?.modifiers}`);
  if (!item.enabled || off?.enabled !== false || off.key !== '' || closed?.enabled !== false)
    throw new Error(
      `Enabled: ${item.enabled}, ${String(off?.enabled)} (${off?.key}), ${String(closed?.enabled)}`,
    );
  if (!bar[0]?.items?.some((entry) => entry.title.startsWith('Quit ')))
    throw new Error('The app menu has no Quit item.');
});
await check('an item chosen through AppKit reaches JavaScript by its id', async () => {
  choose('Conformance', 'Conformance item');
  await wait(() => chosen.length > 0, 'The choice');
  if (JSON.stringify(chosen) !== JSON.stringify(['conformance'])) throw new Error(chosen.join());
});
await check('a replaced menu drops the old items and their shortcut', async () => {
  await app.applicationMenu.set([
    { type: 'submenu', label: 'Other', items: [{ id: 'other', label: 'Other item' }] },
  ]);
  const bar = read(message(message(getClass('NSApplication'), 'sharedApplication'), 'mainMenu'));
  if (bar.some((menu) => menu.title === 'Conformance'))
    throw new Error('The old menu is still there.');
  choose('Other', 'Other item');
  await wait(() => chosen.length > 1, 'The second choice');
  if (chosen[1] !== 'other') throw new Error(chosen.join());
});

await check('native launch unsubscribe and disposal stop later AppKit events', async () => {
  stopOpen?.();
  openUrls(['kgx-probe://pending']);
  let after = 0;
  if (app.launch.support.supported)
    app.launch.onOpen(() => {
      after += 1;
    });
  await app.dispose();
  openUrls(['kgx-probe://disposed']);
  await new Promise((resolve) => setTimeout(resolve, 50));
  if (after !== 0 || opened.length !== 3)
    throw new Error('Launch listeners leaked after disposal.');
});
clearInterval(frames);
for (const result of results)
  console.log(
    `${result.ok ? 'PASS' : 'FAIL'} ${result.name}${result.detail ? `: ${result.detail}` : ''}`,
  );
await app.dispose();
await rm(directory, { recursive: true, force: true });
process.exit(results.every((result) => result.ok) ? 0 : 1);
