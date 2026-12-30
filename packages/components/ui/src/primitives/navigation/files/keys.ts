/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import type { FileCommands } from './commands.js';
import type { FileEntry } from './filesystem.js';
import type { FileViewMode } from './model.js';

const MODES: Readonly<Record<string, FileViewMode>> = {
  '1': 'icons',
  '2': 'list',
  '3': 'columns',
  '4': 'gallery',
};

/** Does what the keys stand for, and says whether they stood for something. */
export function fileKey(
  event: HostKeyEvent,
  commands: FileCommands,
  entries: readonly FileEntry[],
  returnKey: 'open' | 'rename',
  setMode: (mode: FileViewMode) => void,
): boolean {
  const { can, destination, clipboard } = commands;
  const mod = event.metaKey === true || event.ctrlKey === true;
  const key = event.key.toLowerCase();
  const some = entries.length > 0;
  const open = some && entries.every(({ readOnly, inTrash }) => !readOnly && !inTrash);
  const thrown = some && entries.every(({ inTrash }) => inTrash);
  const act = (possible: boolean, work: () => void): boolean => {
    if (possible) work();
    return possible;
  };
  if (!mod) {
    if (key === 'f2' || (key === 'enter' && returnKey === 'rename'))
      return act(open && entries.length === 1 && can('rename'), commands.rename);
    if (key === 'f5') return act(true, commands.refresh);
    if (key === 'delete' && event.shiftKey)
      return act((open || thrown) && can('delete'), () => commands.discard('chosen'));
    if (key === 'delete') return act(open && can('trash'), () => commands.apply('trash'));
    if (key === ' ') return act(some, commands.quickView ?? commands.inspect);
    return false;
  }
  const mode = event.shiftKey || event.altKey ? undefined : MODES[key];
  if (mode) return act(true, () => setMode(mode));
  switch (key) {
    case 'n':
      return act(
        event.shiftKey === true && destination !== undefined && can('createDirectory'),
        () => commands.create('createDirectory'),
      );
    case 'v':
      return act(
        destination !== undefined &&
          (clipboard !== undefined || commands.source.readClipboard !== undefined),
        commands.paste,
      );
    case 'c':
      // With this key it means the path, which is for the program to copy.
      if (event.altKey) return false;
      return act(some && !thrown && can('copy'), () => commands.stage('copy'));
    case 'x':
      return act(open && can('move'), () => commands.stage('move'));
    case 'd':
      return act(open && can('duplicate'), () => commands.apply('duplicate'));
    case 'z':
      return act(!event.shiftKey && can('undo'), commands.undo);
    case 'i':
      return act(true, commands.inspect);
    case 'r':
      return act(true, commands.refresh);
    case 'backspace':
    case 'delete':
      if (event.shiftKey) return act(can('emptyTrash'), () => commands.discard('trash'));
      if (event.altKey)
        return act((open || thrown) && can('delete'), () => commands.discard('chosen'));
      if (thrown) return act(can('restore'), () => commands.apply('restore'));
      return act(open && can('trash'), () => commands.apply('trash'));
    default:
      return false;
  }
}
