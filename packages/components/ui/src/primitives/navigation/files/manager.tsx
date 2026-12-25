/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { Row, Stack, Text, Box } from '../../elements.js';
import { Button } from '../../kit/button.js';
import { useControllable } from '../../kit/controllable.js';
import { FileBrowser, type FileBrowserProps } from './browser.js';
import type { FileItem, FileViewMode } from './model.js';
import { useDirectory } from './directory.js';
import {
  FileEditor,
  FileNotices,
  fileCommands,
  namesOf,
  type Editor,
  type ClipboardItem,
  type FileCommands,
} from './commands.js';
import { ConflictDialog, DeleteDialog, InfoDialog } from './dialogs.js';
import { useChosen, useOpeners, useSpace, useWork } from './work.js';
import { fileKey } from './keys.js';
import type { FileEntry, FileOperation, FileSystemAdapter } from './filesystem.js';

export interface FileManagerHandle {
  readonly commands: FileCommands;
  readonly navigate: (id: string) => void;
  /** Opens what is chosen. */
  readonly open: () => void;
  readonly chooseAll: () => void;
  readonly choose: (ids: readonly string[]) => void;
  readonly chosen: () => readonly FileEntry[];
  /** Takes the keys, as after a dialog. */
  readonly focus: () => void;
}

export interface FileManagerProps extends Pick<
  FileBrowserProps,
  | 'locations'
  | 'height'
  | 'style'
  | 'sidebarWidth'
  | 'windowControls'
  | 'backdrop'
  | 'selection'
  | 'onSelectionChange'
  | 'location'
  | 'onLocationChange'
  | 'defaultLocation'
  | 'mode'
  | 'defaultMode'
  | 'onModeChange'
  | 'sort'
  | 'onSortChange'
  | 'preview'
  | 'empty'
  | 'banner'
  | 'menu'
  | 'foldersFirst'
  | 'endings'
  | 'pathBar'
  | 'groupBy'
  | 'onGroupByChange'
  | 'iconSize'
  | 'onIconSizeChange'
> {
  readonly fileSystem: FileSystemAdapter;
  /** For menus that are drawn outside of the manager. */
  readonly handle?: React.Ref<FileManagerHandle>;
  /** Asks before the trash is emptied. */
  readonly confirmEmpty?: boolean;
  /** What the Return key does with an entry. */
  readonly returnKey?: 'open' | 'rename';
  /** Shows what is in an entry; the others are those that lie beside it. */
  readonly onQuickView?: (entry: FileEntry, beside: readonly FileEntry[]) => void;
  readonly onError?: (error: unknown) => void;
  readonly onOperation?: (operation: FileOperation, result: FileEntry | null) => void;
  /** As `onDragOut` of a view, with the entries themselves. */
  readonly onDragOut?: (
    entries: readonly FileEntry[],
    ...rest: Tail<Parameters<NonNullable<FileBrowserProps['onDragOut']>>>
  ) => boolean;
}

type Tail<List extends readonly unknown[]> = List extends readonly [unknown, ...infer Rest]
  ? Rest
  : never;

/** Commands always address stable ids. The host owns permissions, file content and external launches. */
export function FileManager({
  fileSystem: source,
  onQuickView,
  onOperation,
  onError,
  onDragOut,
  handle,
  confirmEmpty = true,
  returnKey = 'open',
  selection: controlled,
  onSelectionChange,
  ...props
}: FileManagerProps) {
  const [location, navigate] = useControllable(
    props.location,
    props.defaultLocation ?? source.rootId,
    props.onLocationChange,
  );
  const { lead: selection, selected, choose } = useChosen(controlled, onSelectionChange);
  const [mode, setMode] = useControllable<FileViewMode>(
    props.mode,
    props.defaultMode ?? 'list',
    props.onModeChange,
  );
  const [query, search] = React.useState('');
  const { index, path, directory, current, loading, reading, refresh, error, expand } =
    useDirectory(source, location, query);
  const note = useSpace(source, location, directory.children?.length, onError);
  const [editor, edit] = React.useState<Editor>();
  const [renaming, setRenaming] = React.useState<string | null>(null);
  const [unnamed, setUnnamed] = React.useState(false);
  const rename = (id: string | null, fresh = false): void => {
    setRenaming(id);
    setUnnamed(fresh);
  };
  const [clipboard, stage] = React.useState<ClipboardItem>();
  const [deleting, discard] = React.useState<'chosen' | 'trash' | null>(null);
  const [info, inspect] = React.useState<FileEntry | null>(null);
  const work = useWork({ source, onOperation, onError });
  const { busy, failure, fail } = work;
  const locationRef = React.useRef(location);
  locationRef.current = location;
  const lead = selection ? index.get(selection) : undefined;
  const entries = selected.flatMap((id) => index.get(id) ?? []);
  const can = (type: FileOperation['type']): boolean =>
    work.can(type) && entries.every((entry) => entry.can?.includes(type) !== false);
  const { openers, again } = useOpeners(source, info ?? lead, onError);
  React.useEffect(() => {
    edit(undefined);
    fail(undefined);
    rename(null);
  }, [location, query, fail]);
  React.useEffect(() => {
    stage(undefined);
    edit(undefined);
    inspect(null);
    discard(null);
  }, [source]);
  const target = mode === 'columns' && lead?.type === 'directory' ? lead : current;
  const destination =
    target &&
    !target.virtual &&
    !target.fixed &&
    !target.inTrash &&
    target.id !== source.trashId &&
    !query
      ? target.id
      : undefined;
  const dismiss = () => {
    edit(undefined);
    fail(undefined);
  };
  /** What is dragged, also when another folder has opened under it. */
  const carried = React.useRef<ReadonlyMap<string, FileEntry>>(new Map());
  // What was copied elsewhere is asked about by its name as well.
  const known = new Map([...carried.current, ...index]);
  for (const entry of clipboard?.entries ?? []) known.set(entry.id, entry);
  const perform = (operations: readonly FileOperation[], after?: (made: string[]) => void) =>
    void work.perform(operations, known, (made, long) => {
      if (locationRef.current === location && !long) {
        edit(undefined);
        const gone = operations.some(({ type }) => type === 'trash' || type === 'delete');
        const ids = made.map(({ id }) => id);
        if (after) after(ids);
        else if (operations[0]?.type !== 'setTags' && operations[0]?.type !== 'setShared')
          choose(gone ? [] : ids);
      }
      refresh();
    });
  const each = (
    type: 'trash' | 'duplicate' | 'restore' | 'delete',
    list: readonly FileEntry[] = entries,
  ) => perform(list.map(({ id }) => ({ type, id })));
  /** A name that nothing here has: `New Folder 2`. */
  const free = (stem: string, end = ''): string => {
    const names = new Set([...index.values()].map(({ name }) => name.toLowerCase()));
    for (let count = 1; ; count += 1) {
      const name = `${stem}${count === 1 ? '' : ` ${count}`}${end}`;
      if (!names.has(name.toLowerCase())) return name;
    }
  };
  const begin = (ids: readonly string[]) => {
    choose(ids);
    rename(ids[0] ?? null, true);
  };
  const create = (type: 'createDirectory' | 'createFile') => {
    if (!destination) return;
    const name = type === 'createFile' ? free('New File', '.txt') : free('New Folder');
    perform([{ type, parentId: destination, name }], begin);
  };
  const gather = () => {
    if (!destination) return;
    const moved = entries;
    void work.run(async (signal) => {
      const name = free('New Folder With Items');
      const made = await work.execute(
        { type: 'createDirectory', parentId: destination, name },
        signal,
      );
      if (!made) return;
      for (const { id } of moved)
        await work.execute({ type: 'move', id, parentId: made.id }, signal);
      begin([made.id]);
      refresh();
    });
  };
  const entryOf = (id: string) => index.get(id) ?? carried.current.get(id);
  const carry = (type: 'move' | 'copy', ids: readonly string[], parentId: string) =>
    perform(
      ids.flatMap((id): FileOperation[] => {
        const beside = entryOf(id)?.parentId === parentId;
        if (beside) return type === 'move' ? [] : [{ type: 'duplicate', id }];
        return [{ type, id, parentId }];
      }),
    );
  const paste = () => {
    if (!destination || !clipboard || !can(clipboard.type)) return;
    carry(
      clipboard.type,
      clipboard.entries.map(({ id }) => id),
      destination,
    );
    if (clipboard.type === 'move') stage(undefined);
  };
  const onTags = (name: string, list: readonly FileEntry[] = entries) => {
    const all = list.every(({ tags }) => tags?.includes(name));
    perform(
      list.map(({ id, tags = [] }) => {
        const rest = tags.filter((tag) => tag !== name);
        return { type: 'setTags', id, tags: all ? rest : [name, ...rest] };
      }),
    );
  };
  const drop = (ids: readonly string[], to: string, copy: boolean) => {
    const list = ids.flatMap((id) => entryOf(id) ?? []);
    if (source.dropped?.(list, to)) return;
    const tag = source.tagOf?.(to);
    if (tag !== undefined) {
      const without = list.filter(({ tags }) => !tags?.includes(tag));
      if (without.length > 0) onTags(tag, without);
    } else if (to === source.trashId) each('trash', list);
    else carry(copy ? 'copy' : 'move', ids, to);
  };
  const open = (item: FileItem, opener?: string) => {
    const entry = index.get(item.id);
    if (!entry) return;
    if (source.open) void work.run(async (signal) => source.open?.(entry, signal, opener));
    else inspect(entry);
  };
  const always = (entry: FileEntry | undefined) => (opener: string) => {
    if (!entry) return;
    void work.run(async () => {
      await source.setOpener?.(entry, opener);
      again();
    });
  };
  const commands: FileCommands = {
    source,
    can,
    destination,
    clipboard,
    openers,
    create,
    gather,
    paste,
    rename: () => rename(selection),
    compress: () => {
      if (destination)
        perform([{ type: 'compress', ids: entries.map(({ id }) => id), parentId: destination }]);
    },
    extract: () => {
      if (destination)
        perform(entries.map(({ id }) => ({ type: 'extract', id, parentId: destination })));
    },
    apply: each,
    discard: (what) => {
      if (what === 'trash' && !confirmEmpty) perform([{ type: 'emptyTrash' }]);
      else discard(what);
    },
    stage: (type) => stage({ type, entries }),
    onTags,
    openWith: (opener) => {
      for (const entry of entries) open({ ...entry, children: undefined }, opener);
    },
    setOpener: always(lead),
    inspect: () => inspect(lead ?? current ?? null),
    quickView:
      onQuickView && lead && !lead.inTrash
        ? () =>
            onQuickView(
              lead,
              (directory.children ?? []).flatMap(({ id }) => index.get(id) ?? []),
            )
        : undefined,
    undo: () => perform([{ type: 'undo' }], () => undefined),
    refresh,
  };
  const ground = React.useRef<unknown>(null);
  const focus = (): void => {
    const node = ground.current;
    if (typeof node !== 'object' || node === null) return;
    if ('focus' in node && typeof node.focus === 'function') node.focus();
  };
  const [listed, setListed] = React.useState(false);
  // A field, a menu or a dialog that goes away would leave the keys to nobody.
  const asks =
    listed || renaming !== null || deleting !== null || info !== null || work.conflict !== null;
  const asked = React.useRef(false);
  React.useEffect(() => {
    if (asked.current && !asks) focus();
    asked.current = asks;
  }, [asks]);
  React.useImperativeHandle(handle, () => ({
    focus,
    commands,
    navigate,
    open: () => {
      if (lead?.type === 'directory') navigate(lead.id);
      else if (lead) open({ ...lead, ancestors: undefined });
    },
    choose: (ids) => choose(ids),
    chosen: () => entries,
    chooseAll: () => choose((directory.children ?? []).map(({ id }) => id)),
  }));
  const key = (event: HostKeyEvent): boolean => {
    if (busy || editor || renaming !== null) return false;
    const done = fileKey(event, commands, entries, returnKey, setMode);
    if (!done) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };
  const canEdit = entries.every(({ readOnly, inTrash }) => !readOnly && !inTrash);
  const show = (type: Editor['type']) => (item: FileItem) => {
    if (!selected.includes(item.id)) choose([item.id]);
    edit({ type });
  };
  return (
    <>
      <FileBrowser
        {...props}
        note={note}
        root={directory}
        directoryPath={path}
        location={location}
        onLocationChange={navigate}
        selection={selection}
        selected={selected}
        onSelectedChange={(ids, id) => {
          choose(ids, id);
          dismiss();
        }}
        onSelectionChange={(id) => {
          choose(id === null ? [] : [id]);
          dismiss();
        }}
        groundRef={ground}
        onMenuChange={setListed}
        renaming={renaming}
        unnamed={unnamed}
        onRename={(item, name) => {
          rename(null);
          if (name !== null && name !== item.name) perform([{ type: 'rename', id: item.id, name }]);
        }}
        onDropItems={can('move') ? drop : undefined}
        onDragOut={
          onDragOut &&
          ((ids, at, dropped) =>
            onDragOut(
              ids.flatMap((id) => entryOf(id) ?? []),
              at,
              dropped,
            ))
        }
        onDragChange={(active) => {
          if (active) carried.current = index;
        }}
        mode={mode}
        onModeChange={setMode}
        search={query}
        externalSearch
        onSearchChange={search}
        onOpen={open}
        onExpand={expand}
        onFileKeyDown={key}
        onQuickView={onQuickView && (() => commands.quickView?.())}
        onShare={can('setShared') && canEdit ? show('setShared') : undefined}
        onTag={can('setTags') && source.tags?.length && canEdit ? show('setTags') : undefined}
        menu={(item, folder) => [
          ...fileCommands(commands, item && !selected.includes(item.id) ? [] : item ? entries : []),
          ...(props.menu?.(item, folder) ?? []),
        ]}
        empty={
          query || loading || error ? (
            <Box paddingPx={16}>
              <Text tone="secondary">
                {loading ? 'Loading…' : error ? 'Unable to read folder' : 'No matching files'}
              </Text>
            </Box>
          ) : (
            props.empty
          )
        }
        banner={(folder) => (
          <Stack gapPx={0}>
            {props.banner?.(folder)}
            {editor && entries.length > 0 && (
              <FileEditor
                editor={editor}
                entries={entries}
                onTags={onTags}
                onShare={() => {
                  const shared = !entries.every((entry) => entry.shared);
                  perform(entries.map(({ id }) => ({ type: 'setShared', id, shared })));
                }}
                dismiss={dismiss}
                tags={source.tags ?? []}
                busy={busy}
              />
            )}
            <FileNotices
              progress={work.progress}
              failure={failure ?? error}
              onFailure={
                failure
                  ? { label: 'Dismiss', act: () => fail(undefined) }
                  : { label: 'Retry', act: refresh }
              }
              reading={reading > 0}
            />
            {location === source.trashId && can('emptyTrash') && (
              <Row justify="between" paddingPx={8}>
                <Text tone="secondary" size={12}>
                  Trash
                </Text>
                <Button
                  size="sm"
                  isDisabled={!directory.children?.length || busy}
                  onPress={() => commands.discard('trash')}
                >
                  Empty
                </Button>
              </Row>
            )}
          </Stack>
        )}
      />
      {work.conflict && <ConflictDialog conflict={work.conflict} />}
      {deleting && (
        <DeleteDialog
          title={
            deleting === 'trash'
              ? 'Erase everything in the Trash?'
              : `Delete ${namesOf(entries)} for good?`
          }
          action={deleting === 'trash' ? 'Empty Trash' : 'Delete'}
          onAnswer={(sure) => {
            discard(null);
            if (!sure) return;
            if (deleting === 'trash') perform([{ type: 'emptyTrash' }]);
            else each('delete');
          }}
        />
      )}
      {info && (
        <InfoDialog
          source={source}
          entry={info}
          item={itemOf(info, directory)}
          where={
            path
              .filter(({ id }) => id !== info.id)
              .map(({ name }) => name)
              .join(' › ') || info.name
          }
          openers={openers}
          onOpener={source.setOpener ? always(info) : undefined}
          onChange={again}
          onClose={() => inspect(null)}
        />
      )}
    </>
  );
}

const itemOf = (entry: FileEntry, { children }: FileItem): FileItem =>
  children?.find(({ id }) => id === entry.id) ?? {
    ...entry,
    ancestors: undefined,
    ...(entry.type === 'directory' ? { children: [] } : {}),
  };
