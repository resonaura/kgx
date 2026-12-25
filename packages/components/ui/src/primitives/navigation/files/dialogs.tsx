/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { Row, Stack, Text } from '../../elements.js';
import { AlertDialog } from '../../kit/alert.js';
import { Button } from '../../kit/button.js';
import { Checkbox } from '../../kit/checkbox.js';
import { Select } from '../../kit/select.js';
import type { FileEntry, FileOpener, FileSystemAdapter } from './filesystem.js';
import { fileKind, formatDate, formatSize, type FileItem } from './model.js';
import { FileIcon } from './preview.js';
import { useMeasure, type Conflict } from './work.js';

const WIDE = { layout: { maxWidth: px(380) } } as const;

/** Asks what to do with a name that is taken. */
export function ConflictDialog({ conflict }: { readonly conflict: Conflict }): React.ReactElement {
  const [all, setAll] = React.useState(false);
  const { name, folder, left, answer } = conflict;
  return (
    <AlertDialog
      open
      autoFocus
      dismissible={false}
      style={WIDE}
      title={`“${name}” is already there`}
      description={`Do you want to replace the ${folder ? 'folder' : 'file'} with the one you are moving?`}
      actions={
        <>
          <Button variant="secondary" onPress={() => answer('stop', all)}>
            Stop
          </Button>
          {left > 0 && (
            <Button variant="secondary" onPress={() => answer('skip', all)}>
              Skip
            </Button>
          )}
          <Button variant="secondary" onPress={() => answer('replace', all)}>
            Replace
          </Button>
          <Button onPress={() => answer('keepBoth', all)}>Keep Both</Button>
        </>
      }
    >
      {left > 0 && <Checkbox checked={all} onCheckedChange={setAll} label="Do this for all" />}
    </AlertDialog>
  );
}

/** Asks before something goes for good. */
export function DeleteDialog({
  title,
  action,
  onAnswer,
}: {
  readonly title: string;
  readonly action: string;
  readonly onAnswer: (sure: boolean) => void;
}): React.ReactElement {
  return (
    <AlertDialog
      open
      autoFocus
      title={title}
      description="You can’t undo this."
      onOpenChange={(open) => {
        if (!open) onAnswer(false);
      }}
      actions={
        <>
          <Button variant="secondary" onPress={() => onAnswer(false)}>
            Cancel
          </Button>
          <Button variant="danger" onPress={() => onAnswer(true)}>
            {action}
          </Button>
        </>
      }
    />
  );
}

function Fact({ name, value }: { readonly name: string; readonly value: string }) {
  return (
    <Row gapPx={8} align="start">
      <Text size={12} tone="secondary" style={{ layout: { width: px(76), flexShrink: 0 } }}>
        {name}
      </Text>
      <Text size={12} style={{ layout: { minWidth: px(0), flexShrink: 1 } }}>
        {value}
      </Text>
    </Row>
  );
}

/** What is known of an entry, and which program opens its kind. */
export function InfoDialog({
  source,
  entry,
  item,
  where,
  openers,
  onOpener,
  onClose,
}: {
  readonly source: FileSystemAdapter;
  readonly entry: FileEntry;
  readonly item: FileItem;
  readonly where: string;
  readonly openers: readonly FileOpener[];
  readonly onOpener?: (id: string) => void;
  readonly onClose: () => void;
}): React.ReactElement {
  const measured = useMeasure(source, entry);
  const facts: readonly (readonly [string, string | undefined])[] = [
    ['Kind', fileKind(item)],
    ['Size', entry.size === undefined ? measured : formatSize(entry.size)],
    [
      'Items',
      measured === undefined && entry.type === 'directory' && entry.childCount !== undefined
        ? String(entry.childCount)
        : undefined,
    ],
    ['Where', where],
    ['Created', entry.created === undefined ? undefined : formatDate(entry.created)],
    ['Modified', entry.modified === undefined ? undefined : formatDate(entry.modified)],
    ['Tags', entry.tags?.length ? entry.tags.join(', ') : undefined],
    ['Access', entry.readOnly ? 'You can only read' : 'You can read and write'],
    ...Object.entries(entry.info ?? {}),
  ];
  return (
    <AlertDialog
      open
      autoFocus
      style={WIDE}
      title={`${entry.name} Info`}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={<Button onPress={onClose}>Done</Button>}
    >
      <Row justify="center">
        <FileIcon item={item} size={64} />
      </Row>
      <Stack gapPx={5}>
        {facts.map(([name, value]) =>
          value === undefined ? null : <Fact key={name} name={name} value={value} />,
        )}
      </Stack>
      {openers.length > 0 && onOpener && (
        <Stack gapPx={5} style={{ layout: { margin: insets(6, 0, 0, 0) } }}>
          <Text size={12} weight={600}>
            Open all files of this kind with
          </Text>
          <Select
            aria-label="Open with"
            value={openers[0]?.id}
            items={openers.map(({ id, name }) => ({ value: id, label: name }))}
            onValueChange={onOpener}
          />
        </Stack>
      )}
    </AlertDialog>
  );
}
