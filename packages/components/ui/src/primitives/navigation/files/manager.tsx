/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { Row, Stack, Text, Box } from '../../elements.js';
import { Button } from '../../kit/button.js';
import { useControllable } from '../../kit/controllable.js';
import { FileBrowser, type FileBrowserProps } from './browser.js';
import type { FileItem, FileViewMode } from './model.js';
import { fileError, useDirectory } from './directory.js';
import { FileEditor, fileCommands, type Editor, type ClipboardItem } from './commands.js';
import {
  validateFileName,
  type FileEntry,
  type FileOperation,
  type FileSystemAdapter,
} from './filesystem.js';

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
> {
  readonly fileSystem: FileSystemAdapter;
  readonly onQuickView?: (entry: FileEntry, siblings: readonly FileEntry[]) => void;
  readonly onError?: (error: unknown) => void;
  readonly onOperation?: (operation: FileOperation, result: FileEntry | null) => void;
}

/** Commands always address stable ids. The host owns permissions, file content and external launches. */
export function FileManager({
  fileSystem: source,
  onQuickView,
  onOperation,
  onError,
  ...props
}: FileManagerProps) {
  const [location, navigate] = useControllable(
    props.location,
    props.defaultLocation ?? source.rootId,
    props.onLocationChange,
  );
  const [selection, select] = useControllable<string | null>(
    props.selection,
    null,
    props.onSelectionChange,
  );
  const [mode, setMode] = useControllable<FileViewMode>(
    props.mode,
    props.defaultMode ?? 'list',
    props.onModeChange,
  );
  const [query, search] = React.useState('');
  const { index, path, directory, current, loading, reading, refresh, error, expand } =
    useDirectory(source, location, query);
  const [editor, edit] = React.useState<Editor>();
  const [failure, fail] = React.useState<string>();
  const [clipboard, stage] = React.useState<ClipboardItem>();
  const [busy, setBusy] = React.useState(false);
  const task = React.useRef<AbortController | null>(null);
  const locationRef = React.useRef(location);
  locationRef.current = location;
  const selected = selection ? index.get(selection) : undefined;
  React.useEffect(() => {
    edit(undefined);
    fail(undefined);
  }, [location, query]);
  React.useEffect(() => {
    stage(undefined);
    edit(undefined);
    setBusy(false);
    return () => {
      task.current?.abort();
      task.current = null;
    };
  }, [source]);
  const can = (type: FileOperation['type']) =>
    !!source.execute && !!source.operations?.includes(type);
  const target = mode === 'columns' && selected?.type === 'directory' ? selected : current;
  const destination =
    target && !target.virtual && !target.inTrash && target.id !== source.trashId && !query
      ? target.id
      : undefined;
  const inspect = (entry: FileEntry) => {
    select(entry.id);
    setMode('gallery');
  };
  const quickView = onQuickView
    ? (entry: FileEntry) => {
        select(entry.id);
        const siblings = (directory.children ?? [])
          .map((child) => index.get(child.id))
          .filter((child): child is FileEntry => child !== undefined);
        onQuickView(entry, siblings);
      }
    : undefined;
  const dismiss = () => {
    edit(undefined);
    fail(undefined);
  };
  async function run(job: (signal: AbortSignal) => Promise<void>) {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    fail(undefined);
    try {
      await job(controller.signal);
    } catch (reason) {
      if (!controller.signal.aborted) {
        if (locationRef.current === location) fail(fileError(reason));
        onError?.(reason);
      }
    } finally {
      if (!controller.signal.aborted) {
        task.current = null;
        setBusy(false);
      }
    }
  }
  const perform = (op: FileOperation) =>
    void run(async (signal) => {
      if (!source.execute || !can(op.type)) throw new Error('This action is not available.');
      if ('name' in op) validateFileName(op.name);
      const entry = await source.execute(op, signal);
      if (signal.aborted) return;
      if (
        op.type === 'move' ||
        op.type === 'emptyTrash' ||
        (op.type === 'trash' && op.id === clipboard?.id)
      )
        stage(undefined);
      if (locationRef.current === location) {
        dismiss();
        select(op.type === 'trash' || op.type === 'restore' ? null : (entry?.id ?? null));
      }
      refresh();
      onOperation?.(op, entry);
    });
  const open = (item: FileItem) => {
    const entry = index.get(item.id);
    if (!entry) return;
    if (source.open)
      void run(async (signal) => {
        await source.open?.(entry, signal);
      });
    else inspect(entry);
  };
  const show = (type: 'setShared' | 'setTags') => (item: FileItem) => {
    const entry = index.get(item.id);
    if (entry && !entry.readOnly && !entry.inTrash) {
      select(entry.id);
      edit({ type, entry });
    }
  };
  const key = (event: HostKeyEvent, item: FileItem | null) => {
    if (busy || editor) return;
    const entry = item ? index.get(item.id) : undefined;
    const mutable = entry && !entry.readOnly && !entry.inTrash;
    const mod = event.metaKey || event.ctrlKey;
    const k = event.key.toLowerCase();
    if (mod && k === 'v' && destination && clipboard && can(clipboard.type))
      perform({ type: clipboard.type, id: clipboard.id, parentId: destination });
    else if (mod && event.shiftKey && k === 'n' && destination && can('createDirectory'))
      edit({ type: 'createDirectory', id: destination, name: '' });
    else if (mod && k === 'r') refresh();
    else if (entry && k === ' ' && quickView) quickView(entry);
    else if (entry && ((mod && k === 'i') || k === ' ')) inspect(entry);
    else if (mutable && k === 'f2' && can('rename'))
      edit({ type: 'rename', id: entry.id, name: entry.name });
    else if (mutable && (k === 'delete' || (mod && k === 'backspace')) && can('trash'))
      perform({ type: 'trash', id: entry.id });
    else if (mutable && mod && k === 'd' && can('duplicate'))
      perform({ type: 'duplicate', id: entry.id });
    else if (mutable && mod && (k === 'x' || k === 'c') && can(k === 'x' ? 'move' : 'copy'))
      stage({ type: k === 'x' ? 'move' : 'copy', id: entry.id, name: entry.name });
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const canEdit = !selected?.readOnly && !selected?.inTrash;
  const commands = {
    source,
    can,
    destination,
    clipboard,
    edit,
    perform,
    stage,
    inspect,
    quickView,
    refresh,
  };
  return (
    <FileBrowser
      {...props}
      root={directory}
      directoryPath={path}
      location={location}
      onLocationChange={navigate}
      selection={selection}
      onSelectionChange={(id) => {
        select(id);
        dismiss();
      }}
      mode={mode}
      onModeChange={setMode}
      search={query}
      externalSearch
      onSearchChange={search}
      onOpen={open}
      onExpand={expand}
      onFileKeyDown={key}
      onQuickView={
        quickView
          ? (item) => {
              const entry = index.get(item.id);
              if (entry) quickView(entry);
            }
          : undefined
      }
      onShare={can('setShared') && canEdit ? show('setShared') : undefined}
      onTag={can('setTags') && source.tags?.length && canEdit ? show('setTags') : undefined}
      menu={(item, folder) => [
        ...fileCommands(commands, item ? index.get(item.id) : undefined),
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
          {editor && (
            <FileEditor
              key={editor.type}
              editor={editor}
              perform={perform}
              dismiss={dismiss}
              tags={source.tags ?? []}
              busy={busy}
            />
          )}
          {failure || error ? (
            <Row paddingPx={6} role="alert">
              <Text size={12}>{failure ?? error}</Text>
              <Button
                size="sm"
                onPress={() => {
                  if (failure) fail(undefined);
                  else refresh();
                }}
              >
                {failure ? 'Dismiss' : 'Retry'}
              </Button>
            </Row>
          ) : busy || reading > 0 ? (
            <Row paddingPx={6} role="status">
              <Text size={12}>{busy ? 'Working…' : 'Loading folder…'}</Text>
            </Row>
          ) : null}
          {location === source.trashId && !editor && can('emptyTrash') && (
            <Row justify="between" paddingPx={8}>
              <Text tone="secondary" size={12}>
                Trash
              </Text>
              <Button
                size="sm"
                isDisabled={!directory.children?.length || busy}
                onPress={() => edit({ type: 'emptyTrash' })}
              >
                Empty
              </Button>
            </Row>
          )}
          {clipboard && !editor && (
            <Row justify="between" paddingPx={5}>
              <Text tone="secondary" size={12}>
                {clipboard.type === 'move' ? 'Move' : 'Copy'} “{clipboard.name}”
              </Text>
              <Row>
                <Button
                  size="sm"
                  isDisabled={!destination || busy}
                  onPress={() => {
                    if (destination)
                      perform({ type: clipboard.type, id: clipboard.id, parentId: destination });
                  }}
                >
                  Paste
                </Button>
                <Button size="sm" variant="secondary" onPress={() => stage(undefined)}>
                  Cancel
                </Button>
              </Row>
            </Row>
          )}
        </Stack>
      )}
    />
  );
}
