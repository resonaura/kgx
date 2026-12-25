/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { commandOf, localeKeys, parseEntry, type DesktopEntry, inTerminal } from '../src/entry.js';

const FILE = `# a comment
[Desktop Entry]
Type=Application
Name=Text Editor
Name[uk]=Редактор
GenericName=Editor
Keywords=write;plain\\;text;
MimeType=text/plain;text/markdown;
Exec=editor --new "%k" %U
Icon=org.example.Editor
StartupWMClass=Editor
[Desktop Action new]
Name=New Window
Exec=editor --other
`;
const at = { path: '/apps/editor.desktop' };
const parse = (text: string, more = {}): DesktopEntry | null =>
  parseEntry(text, 'editor', { ...at, ...more });

describe('a .desktop file', () => {
  it('tells the program and nothing of its actions', () => {
    expect(parse(FILE)).toEqual({
      id: 'editor',
      name: 'Text Editor',
      categories: [],
      keywords: ['Editor', 'write', 'plain;text'],
      types: ['text/plain', 'text/markdown'],
      exec: 'editor --new "%k" %U',
      icon: 'org.example.Editor',
      windowClass: 'Editor',
      terminal: false,
      path: at.path,
    });
    expect(parse(FILE, { locale: 'uk_UA.UTF-8' })?.name).toBe('Редактор');
    expect(localeKeys('sr_RS.UTF-8@latin')).toEqual(['sr_RS@latin', 'sr_RS', 'sr@latin', 'sr']);
  });

  it.each([['NoDisplay=true'], ['Hidden=true'], ['OnlyShowIn=GNOME;KDE;'], ['NotShowIn=YuzuOS;']])(
    'is not in the menus with %s',
    (line) => {
      expect(parse(FILE.replace('Icon=', `${line}\nIcon=`))).toBeNull();
    },
  );

  it('is shown where it asks for this desktop', () => {
    expect(parse(FILE.replace('Icon=', 'OnlyShowIn=YuzuOS;\nIcon='))).not.toBeNull();
  });
});

describe('the command of a program', () => {
  const command = (exec: string, files?: readonly string[]): readonly string[] =>
    commandOf({ ...parse(FILE), exec } as DesktopEntry, files);

  it.each<[string, readonly string[] | undefined, readonly string[]]>([
    ['edit %F', ['/a b', '/c'], ['edit', '/a b', '/c']],
    ['edit %u', ['/a b', '/c'], ['edit', 'file:///a%20b']],
    ['edit %U', undefined, ['edit']],
    ['edit %i -c %c', undefined, ['edit', '--icon', 'org.example.Editor', '-c', 'Text Editor']],
    ['"/opt/my app/run" --file=%f', ['/x'], ['/opt/my app/run', '--file=/x']],
    ['sh -c "echo \\"a\\" \\$HOME"', undefined, ['sh', '-c', 'echo "a" $HOME']],
    ['edit "" 100%%', undefined, ['edit', '', '100%']],
  ])('%s', (exec, files, words) => expect(command(exec, files)).toEqual(words));

  it('refuses a quote without an end', () => {
    expect(() => command('edit "a')).toThrow(SyntaxError);
  });
});

it('runs a program without a window in the terminal of the person, or in ours', () => {
  expect(inTerminal({}, ['top', '-d', '1'])).toEqual([
    'yuzuos-program',
    'terminal',
    '--',
    'top',
    '-d',
    '1',
  ]);
  expect(inTerminal({ TERMINAL: 'foot' }, ['top'])).toEqual(['foot', '-e', 'top']);
});
