/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { colorToken, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Row, Text } from '../../elements.js';
import { Button } from '../../kit/button.js';
import { Input } from '../../kit/input.js';
import { Picker } from '../../form/index.js';
import { FileBrowser, type FileBrowserProps } from './browser.js';
import { DeleteDialog } from './dialogs.js';
import { fileError, useDirectory } from './directory.js';
import { validateFileName, type FileEntry, type FileSystemAdapter } from './filesystem.js';
import { type FileItem, type FileViewMode } from './model.js';
import { freeName, useChosen } from './work.js';
import { useSay } from '../../provider/language.js';

/** A kind of files to choose from. */
export interface FileFilter {
  readonly name: string;
  readonly accepts: (entry: FileEntry) => boolean;
}

export interface FileChoice {
  /** The folder that was shown. */
  readonly directoryId: string;
  /** What was chosen; the file that is written over when one is saved. */
  readonly entries: readonly FileEntry[];
  /** The name to save under. */
  readonly name?: string;
  /** Which of the filters was on. */
  readonly filter?: number;
}

export interface FileChooserProps extends Pick<
  FileBrowserProps,
  'locations' | 'sidebarWidth' | 'backdrop' | 'windowControls' | 'style'
> {
  readonly fileSystem: FileSystemAdapter;
  readonly purpose?: 'open' | 'folder' | 'save';
  /** More than one may be chosen. A file is always saved under one name. */
  readonly multiple?: boolean;
  readonly defaultLocation?: string;
  readonly defaultName?: string;
  readonly defaultMode?: FileViewMode;
  readonly filters?: readonly FileFilter[];
  readonly defaultFilter?: number;
  /** The word on the button. */
  readonly action?: string;
  readonly height?: number;
  /** Optional extra control placed at the left of the bottom action bar (e.g. simulator host import). */
  readonly leadingActions?: React.ReactNode;
  /** Notifies when the user navigates to another directory inside the chooser. */
  readonly onLocationChange?: (directoryId: string) => void;
  /** Null when the person thinks better of it. */
  readonly onDone: (choice: FileChoice | null) => void;
}

const BAR = 52;
const ACTIONS = { open: 'Open', folder: 'Choose', save: 'Save' } as const;

/** Lets a person choose files or a folder to open, or a place and a name to save under. */
export function FileChooser({
  fileSystem: source,
  purpose = 'open',
  multiple = false,
  defaultLocation,
  defaultName = '',
  defaultMode = 'icons',
  filters = [],
  defaultFilter = 0,
  action: named,
  height = 500,
  leadingActions,
  onLocationChange,
  onDone,
  ...browser
}: FileChooserProps): React.ReactElement {
  const t = useSay();
  const action = named ?? t(ACTIONS[purpose]);
  const [location, go] = React.useState(defaultLocation ?? source.rootId);
  const [mode, setMode] = React.useState<FileViewMode>(defaultMode);
  const [query, search] = React.useState('');
  const [name, setName] = React.useState(defaultName);
  const [filter, setFilter] = React.useState(defaultFilter);
  const [taken, ask] = React.useState<FileEntry | null>(null);
  const [failure, fail] = React.useState<string>();
  const { lead, selected, choose } = useChosen(undefined, undefined);
  const { index, path, directory, current, loading, error, refresh, expand } = useDirectory(
    source,
    location,
    query,
  );
  React.useEffect(() => {
    onLocationChange?.(location);
  }, [location, onLocationChange]);
  const saves = purpose === 'save';
  const accepts = filters[filter]?.accepts;
  const fits = (item: FileItem): boolean => {
    const entry = index.get(item.id);
    if (!entry || entry.type === 'directory') return true;
    return purpose !== 'folder' && (accepts?.(entry) ?? true);
  };
  const only = (item: FileItem): FileItem =>
    item.children
      ? { ...item, children: item.children.filter(fits).map((child) => only(child)) }
      : item;
  const root = only(directory);

  /**
   * Nothing can be put into a list of programs or into what the search has found. A folder that is
   * `readOnly` keeps its own name and place, as Documents does, and still takes files.
   */
  const writable =
    current !== undefined &&
    !current.virtual &&
    !current.fixed &&
    !current.inTrash &&
    current.id !== source.trashId &&
    query === '';
  const chosen = selected.flatMap((id) => index.get(id) ?? []);
  const files = chosen.filter(({ type }) => type === (purpose === 'folder' ? 'directory' : 'file'));
  const extra = filters.length > 0 ? { filter } : {};
  const single = chosen.length === 1 ? chosen[0] : undefined;
  const enters = purpose !== 'folder' && single?.type === 'directory' ? single : undefined;
  const written = name.trim();
  const ready =
    enters !== undefined ||
    (saves
      ? writable && written !== ''
      : purpose === 'folder'
        ? files.length > 0 || (current !== undefined && !current.virtual && query === '')
        : files.length > 0);

  const visit = (id: string): void => {
    go(id);
    search('');
    choose([]);
    fail(undefined);
  };
  const finish = (entries: readonly FileEntry[]): void => {
    if (purpose !== 'folder' || entries.length > 0 || !current)
      return onDone({ directoryId: location, entries, ...extra });
    onDone({ directoryId: location, entries: [current], ...extra });
  };
  const save = (sure = false): void => {
    try {
      validateFileName(written);
    } catch (reason) {
      return fail(fileError(reason));
    }
    const known = [...index.values()].find(
      (entry) => entry.name === written && entry.parentId === location,
    );
    if (known?.type === 'directory') return visit(known.id);
    if (known && !sure) return ask(known);
    onDone({ directoryId: location, entries: known ? [known] : [], name: written, ...extra });
  };
  const confirm = (): void => {
    if (!ready) return;
    if (enters) visit(enters.id);
    else if (saves) save();
    else finish(files);
  };
  const create = (): void => {
    const free = freeName(index.values(), t('New Folder'));
    source
      .execute?.(
        { type: 'createDirectory', parentId: location, name: free },
        new AbortController().signal,
      )
      .then(
        (made) => (made ? visit(made.id) : refresh()),
        (reason: unknown) => fail(fileError(reason)),
      );
  };
  const keys = (event: HostKeyEvent): void => {
    if (taken) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onDone(null);
    }
  };
  const problem = failure ?? error;
  const creates =
    (saves || purpose === 'folder') &&
    writable &&
    source.execute &&
    source.operations?.includes('createDirectory');
  const top = saves ? BAR : 0;
  return (
    <Box
      role="dialog"
      ariaLabel={action}
      onKeyDown={keys}
      style={{
        material: new SolidMaterial(colorToken('surface')),
        ...browser.style,
        layout: {
          display: 'flex',
          direction: 'column',
          width: pct(100),
          height: px(height),
          overflow: 'hidden',
        },
      }}
    >
      {saves && (
        <Row
          align="center"
          justify="center"
          gapPx={10}
          style={{
            layout: { height: px(BAR), padding: insets(0, 16), flexShrink: 0 },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { bottom: { width: 0.5, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <Text size={13} tone="secondary">
            {t('Save As:')}
          </Text>
          <Input
            autoFocus
            aria-label={t('Save As')}
            size="sm"
            value={name}
            onChange={(next) => {
              setName(next);
              fail(undefined);
            }}
            onSubmit={() => {
              if (writable && written !== '') save();
            }}
            style={{ layout: { width: px(300) } }}
          />
        </Row>
      )}
      <FileBrowser
        {...browser}
        backdrop={browser.backdrop ?? Boolean(browser.locations)}
        chooserToolbar
        showItemInfo
        pathBar={false}
        height={height - BAR - top}
        root={root}
        directoryPath={[...path.slice(0, -1), root]}
        location={location}
        onLocationChange={visit}
        mode={mode}
        onModeChange={setMode}
        search={query}
        externalSearch
        onSearchChange={search}
        selection={lead}
        selected={selected}
        onSelectionChange={(id) => choose(id === null ? [] : [id])}
        onSelectedChange={(ids, id) => {
          choose(multiple && !saves ? ids : id === null ? [] : [id], id);
          const entry = id === null ? undefined : index.get(id);
          // A name that is there already is a beginning for the new one.
          if (saves && entry?.type === 'file') setName(entry.name);
        }}
        onExpand={expand}
        onOpen={(item) => {
          const entry = index.get(item.id);
          if (!entry) return;
          if (saves) setName(entry.name);
          else finish([entry]);
        }}
        empty={
          <Box paddingPx={24}>
            <Text tone="secondary">
              {loading ? t('Loading…') : query ? t('No matching files') : t('This folder is empty')}
            </Text>
          </Box>
        }
        banner={() =>
          problem === undefined ? null : (
            <Row paddingPx={8} role="alert">
              <Text size={12} tone="critical">
                {problem}
              </Text>
            </Row>
          )
        }
      />
      <Row
        align="center"
        justify="between"
        gapPx={10}
        style={{
          layout: { height: px(BAR), padding: insets(0, 14), flexShrink: 0 },
          material: new SolidMaterial(colorToken('surfaceSecondary', 0.55)),
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { top: { width: 0.5, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <Row align="center" gapPx={8}>
          {creates && (
            <Button size="sm" onPress={create}>
              {t('New Folder')}
            </Button>
          )}
          {filters.length > 1 && (
            <Picker
              size="sm"
              aria-label={t('Kinds of files')}
              selection={String(filter)}
              options={filters.map((one, at) => ({ value: String(at), label: t(one.name) }))}
              onSelectionChange={(at) => {
                setFilter(Number(at));
                choose([]);
              }}
            />
          )}
          {leadingActions}
        </Row>
        <Row align="center" gapPx={8}>
          <Button size="sm" onPress={() => onDone(null)}>
            {t('Cancel')}
          </Button>
          <Button size="sm" variant="primary" isDisabled={!ready} onPress={confirm}>
            {enters ? t('Open') : action}
          </Button>
        </Row>
      </Row>
      {taken && (
        <DeleteDialog
          title={t('“{name}” is there already. Replace it?', { name: taken.name })}
          action={t('Replace')}
          onAnswer={(sure) => {
            ask(null);
            if (sure) save(true);
          }}
        />
      )}
    </Box>
  );
}
