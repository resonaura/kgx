/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Row, Pressable, Text, TextInput } from '../../elements.js';
import { useRetroLook } from '../../../tokens/retro.js';
import { Button } from '../../kit/button.js';
import { KgxIcon } from '../../icons/lucide.js';
import type { MenuEntry } from '../../kit/menu.js';
import type { FileEntry, FileOperation, FileSystemAdapter, FileTag } from './filesystem.js';

export type Editor =
  | { type: 'createFile' | 'createDirectory' | 'rename'; id: string; name: string }
  | { type: 'emptyTrash' }
  | { type: 'setTags' | 'setShared'; entry: FileEntry };
export type ClipboardItem = { type: 'copy' | 'move'; id: string; name: string };
export type Perform = (op: FileOperation) => void;

function Tags({
  entry,
  tags,
  perform,
  dismiss,
}: {
  entry: FileEntry;
  tags: readonly FileTag[];
  perform: Perform;
  dismiss: () => void;
}) {
  return (
    <Row gapPx={8} wrap style={{ layout: { padding: insets(5, 10) } }}>
      {tags.map(({ name, color }) => {
        const values = entry.tags ?? [];
        const active = values.includes(name);
        return (
          <Pressable
            key={name}
            ariaLabel={'Tag ' + name}
            ariaPressed={active}
            onActivate={() => {
              perform({
                type: 'setTags',
                id: entry.id,
                tags: active ? values.filter((v) => v !== name) : [name, ...values],
              });
              dismiss();
            }}
            style={{
              layout: { width: px(15), height: px(15), flexShrink: 0, padding: insets(0) },
              corners: corners(7.5, 'round'),
              material: new SolidMaterial(color ?? transparentColor),
              border: {
                width: active ? 2 : 1.25,
                style: 'solid',
                color: active
                  ? colorToken('textPrimary')
                  : color
                    ? transparentColor
                    : colorToken('textSecondary'),
              },
            }}
          />
        );
      })}
    </Row>
  );
}

export function FileEditor({
  editor,
  perform,
  dismiss,
  tags,
  busy,
}: {
  editor: Editor;
  perform: Perform;
  dismiss: () => void;
  tags: readonly FileTag[];
  busy: boolean;
}) {
  const retro = useRetroLook();
  const [name, setName] = React.useState('name' in editor ? editor.name : '');
  const submit = () => {
    if (busy) return;
    if (editor.type === 'emptyTrash') perform({ type: 'emptyTrash' });
    else if (editor.type === 'setShared')
      perform({ type: 'setShared', id: editor.entry.id, shared: !editor.entry.shared });
    else if (editor.type === 'rename') perform({ type: 'rename', id: editor.id, name });
    else if ('name' in editor) perform({ type: editor.type, parentId: editor.id, name });
  };
  const title =
    editor.type === 'emptyTrash'
      ? 'Permanently empty Trash?'
      : editor.type === 'rename'
        ? 'Rename'
        : editor.type === 'createDirectory'
          ? 'New Folder'
          : editor.type === 'createFile'
            ? 'New File'
            : editor.type === 'setTags'
              ? 'Tags'
              : 'Shared';
  return (
    <Row gapPx={6} wrap paddingPx={8}>
      <Text size={12} weight={600}>
        {title}
      </Text>
      {'name' in editor && (
        <TextInput
          ariaLabel="File name"
          autoFocus
          value={name}
          disabled={busy}
          onChange={setName}
          onSubmit={submit}
          onKeyDown={(event) => {
            if (event.key === 'Escape') dismiss();
          }}
          style={
            retro
              ? {
                  layout: { height: px(24), flexGrow: 1, minWidth: px(85), padding: insets(2, 6) },
                  ...retro.fieldSurface,
                  typography: { size: 12, color: colorToken('textPrimary') },
                }
              : {
                  layout: { height: px(26), flexGrow: 1, minWidth: px(85), padding: insets(2, 6) },
                  corners: corners(6),
                  material: new SolidMaterial(colorToken('selectionHighlight')),
                  typography: { size: 13, color: colorToken('textPrimary') },
                }
          }
        />
      )}
      {editor.type === 'setTags' ? (
        <Tags tags={tags} entry={editor.entry} perform={perform} dismiss={dismiss} />
      ) : (
        <Button size="sm" isDisabled={busy} onPress={submit}>
          {editor.type === 'emptyTrash'
            ? 'Empty Trash'
            : editor.type === 'setShared'
              ? editor.entry.shared
                ? 'Remove from Shared'
                : 'Add to Shared'
              : editor.type === 'rename'
                ? 'Rename'
                : 'Create'}
        </Button>
      )}
      <Button size="sm" variant="secondary" onPress={dismiss} isDisabled={busy}>
        Cancel
      </Button>
    </Row>
  );
}

export interface FileCommands {
  source: FileSystemAdapter;
  can: (type: FileOperation['type']) => boolean;
  destination?: string;
  clipboard?: ClipboardItem;
  edit: (value: Editor) => void;
  perform: Perform;
  stage: (value: ClipboardItem) => void;
  inspect: (entry: FileEntry) => void;
  quickView?: (entry: FileEntry) => void;
  refresh: () => void;
}

export function fileCommands(ctx: FileCommands, item?: FileEntry): MenuEntry[] {
  const { can, edit, source, perform, destination, clipboard, stage, inspect, quickView } = ctx;
  const list: MenuEntry[] = [];
  if (destination) {
    if (can('createDirectory'))
      list.push({
        label: 'New Folder',
        icon: <KgxIcon name="folder" size={14} />,
        shortcut: '⇧⌘N',
        onSelect: () => edit({ type: 'createDirectory', id: destination, name: '' }),
      });
    if (can('createFile'))
      list.push({
        label: 'New File',
        onSelect: () => edit({ type: 'createFile', id: destination, name: '' }),
      });
    if (can('copy') || can('move'))
      list.push({
        label: 'Paste Item',
        shortcut: '⌘V',
        disabled: !clipboard || !can(clipboard.type),
        onSelect: () => {
          if (clipboard) perform({ type: clipboard.type, id: clipboard.id, parentId: destination });
        },
      });
  }
  if (item) {
    if (list.length) list.push('separator');
    if (item.parentId === source.trashId && can('restore'))
      list.push({ label: 'Put Back', onSelect: () => perform({ type: 'restore', id: item.id }) });
    if (!item.readOnly && !item.inTrash) {
      if (can('trash'))
        list.push(
          {
            label: 'Move to Trash',
            icon: <KgxIcon name="trash" size={14} />,
            onSelect: () => perform({ type: 'trash', id: item.id }),
          },
          'separator',
        );
      if (can('rename'))
        list.push({
          label: 'Rename',
          onSelect: () => edit({ type: 'rename', id: item.id, name: item.name }),
        });
      if (can('duplicate'))
        list.push({
          label: 'Duplicate',
          shortcut: '⌘D',
          onSelect: () => perform({ type: 'duplicate', id: item.id }),
        });
      if (can('copy'))
        list.push({
          label: 'Copy',
          shortcut: '⌘C',
          onSelect: () => stage({ type: 'copy', id: item.id, name: item.name }),
        });
      if (can('move'))
        list.push({
          label: 'Cut',
          shortcut: '⌘X',
          onSelect: () => stage({ type: 'move', id: item.id, name: item.name }),
        });
    }
    if (quickView)
      list.push({
        label: 'Quick Look',
        icon: <KgxIcon name="eye" size={14} />,
        shortcut: 'Space',
        onSelect: () => quickView(item),
      });
    list.push({ label: 'Get Info', shortcut: '⌘I', onSelect: () => inspect(item) });
    if (can('setTags') && source.tags?.length && !item.readOnly && !item.inTrash)
      list.push('separator', {
        type: 'custom',
        render: (dismiss) => (
          <Tags entry={item} tags={source.tags ?? []} perform={perform} dismiss={dismiss} />
        ),
      });
  }
  if (list.length) list.push('separator');
  list.push({ label: 'Refresh', onSelect: ctx.refresh });
  return list;
}
