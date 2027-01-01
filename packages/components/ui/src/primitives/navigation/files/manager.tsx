/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { Row, Stack, Text, Box } from '../../elements.js';
import { Spinner } from '../../spinner.js';
import { Button } from '../../kit/button.js';
import { useControllable } from '../../kit/controllable.js';
import { FileBrowser, type FileBrowserProps } from './browser.js';
import type { DragOutRest, FileItem, FileViewMode } from './model.js';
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
import { freeName, pasteEntries, useChosen, useOpeners, useSpace, useWork } from './work.js';
import { fileKey } from './keys.js';
import type { FileEntry, FileOperation, FileSystemAdapter } from './filesystem.js';
import { useSay } from '../../provider/language.js';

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
  | 'page'
  | 'menu'
  | 'foldersFirst'
  | 'endings'
  | 'pathBar'
  | 'groupBy'
  | 'onGroupByChange'
  | 'iconSize'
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
  readonly onDragOut?: (entries: readonly FileEntry[], ...rest: DragOutRest) => boolean | 'away';
  /** Gives the chosen entries to someone else. */
  readonly onSend?: (entries: readonly FileEntry[]) => void;
  /** Files are taken from other programs, by their paths; true moves them, and false copies. */
  readonly ownDrag?: (paths: readonly string[]) => boolean;
}

/** Commands always address stable ids. The host owns permissions, file content and external launches. */
export function FileManager({
  fileSystem: source,
  onQuickView,
  onOperation,
  onError,
  onDragOut,
  ownDrag,
  onSend,
  handle,
  confirmEmpty = true,
  returnKey = 'open',
  selection: controlled,
  onSelectionChange,
  ...props
}: FileManagerProps) {
  const t = useSay();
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
  const free = (stem: string, end?: string): string => freeName(index.values(), stem, end);
  const begin = (ids: readonly string[]) => {
    choose(ids);
    rename(ids[0] ?? null, true);
  };
  const create = (type: 'createDirectory' | 'createFile') =>
    destination &&
    perform(
      [
        {
          type,
          parentId: destination,
          name: type === 'createFile' ? free(t('New File'), '.txt') : free(t('New Folder')),
        },
      ],
      begin,
    );
  const gather = () => {
    if (!destination) return;
    const moved = entries;
    void work.run(async (signal) => {
      const name = free(t('New Folder With Items'));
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
  const paste = () =>
    pasteEntries({ destination, clipboard, source, can, carry, clear: () => stage(undefined) });
  const onTags = (name: string, list: readonly FileEntry[] = entries) => {
    const all = list.every(({ tags }) => tags?.includes(name));
    perform(
      list.map(({ id, tags = [] }) => ({
        type: 'setTags',
        id,
        tags: all ? tags.filter((tag) => tag !== name) : [name, ...tags],
      })),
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
  const always = (entry: FileEntry | undefined) => (opener: string) =>
    void work.run(async () => {
      if (entry) {
        await source.setOpener?.(entry, opener);
        again();
      }
    });
  const commands: FileCommands = {
    say: t,
    source,
    can,
    destination,
    clipboard,
    openers,
    create,
    gather,
    paste,
    rename: () => rename(selection),
    compress: () =>
      destination &&
      perform([{ type: 'compress', ids: entries.map(({ id }) => id), parentId: destination }]),
    extract: () =>
      destination &&
      perform(entries.map(({ id }) => ({ type: 'extract', id, parentId: destination }))),
    apply: each,
    discard: (what) =>
      what === 'trash' && !confirmEmpty ? perform([{ type: 'emptyTrash' }]) : discard(what),
    stage: (type) => {
      stage({ type, entries });
      source.stageClipboard?.(type, entries);
    },
    onTags,
    openWith: (opener) =>
      entries.forEach((entry) => open({ ...entry, children: undefined }, opener)),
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
          ((ids, ...rest) =>
            onDragOut(
              ids.flatMap((id) => entryOf(id) ?? []),
              ...rest,
            ))
        }
        onFilesDrop={
          ownDrag &&
          ((ids, to = destination) => to && carry(ownDrag(ids) ? 'move' : 'copy', ids, to))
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
        onShare={onSend ? () => onSend(entries) : can('setShared') && canEdit ? show('setShared') : undefined}
        onTag={can('setTags') && source.tags?.length && canEdit ? show('setTags') : undefined}
        menu={(item, folder) => [
          ...fileCommands(commands, item && !selected.includes(item.id) ? [] : item ? entries : []),
          ...(props.menu?.(item, folder) ?? []),
        ]}
        empty={
          loading ? (
            <Row justify="center" align="center" style={{ layout: { width: pct(100), height: pct(100) } }}>
              <Spinner size="md" aria-label={t('Loading…')} />
            </Row>
          ) : query || error ? (
            <Box paddingPx={16}>
              <Text tone="secondary">{error ? t('Unable to read folder') : t('No matching files')}</Text>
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
                  ? { label: t('Dismiss'), act: () => fail(undefined) }
                  : { label: t('Retry'), act: refresh }
              }
              reading={reading > 0}
            />
            {location === source.trashId && can('emptyTrash') && (
              <Row justify="between" paddingPx={8}>
                <Text tone="secondary" size={12}>
                  {t('Trash')}
                </Text>
                <Button
                  size="sm"
                  isDisabled={!directory.children?.length || busy}
                  onPress={() => commands.discard('trash')}
                >
                  {t('Empty')}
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
              ? t('Erase everything in the Trash?')
              : t('Delete {entries} for good?', { entries: namesOf(entries, t) })
          }
          action={t(deleting === 'trash' ? 'Empty Trash' : 'Delete')}
          onAnswer={(sure) => {
            discard(null);
            if (sure) {
              if (deleting === 'trash') perform([{ type: 'emptyTrash' }]);
              else each('delete');
            }
          }}
        />
      )}
      {info && (
        <InfoDialog
          source={source}
          entry={info}
          item={itemOf(info, directory)}
          where={path.filter(({ id }) => id !== info.id).map(({ name }) => name).join(' › ') || info.name}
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
