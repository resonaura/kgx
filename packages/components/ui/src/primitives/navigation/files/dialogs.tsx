/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { Row, Stack, Text } from '../../elements.js';
import { AlertDialog } from '../../kit/alert.js';
import { Button } from '../../kit/button.js';
import { Checkbox } from '../../kit/checkbox.js';
import { Select } from '../../kit/select.js';
import type {
  FileAccess,
  FileEntry,
  FileOpener,
  FileRight,
  FileSystemAdapter,
} from './filesystem.js';
import { fileKind, formatDate, formatSize, type FileItem } from './model.js';
import { FileIcon } from './preview.js';
import { useMeasure, type Conflict } from './work.js';
import { useSay, useUiLanguage } from '../../provider/language.js';

const WIDE = { layout: { maxWidth: px(380) } } as const;

/** Asks what to do with a name that is taken. */
export function ConflictDialog({ conflict }: { readonly conflict: Conflict }): React.ReactElement {
  const t = useSay();
  const [all, setAll] = React.useState(false);
  const { name, folder, left, answer } = conflict;
  return (
    <AlertDialog
      open
      autoFocus
      dismissible={false}
      style={WIDE}
      title={t('“{name}” is already there', { name })}
      description={t(
        folder
          ? 'Do you want to replace the folder with the one you are moving?'
          : 'Do you want to replace the file with the one you are moving?',
      )}
      actions={
        <>
          <Button variant="secondary" onPress={() => answer('stop', all)}>
            {t('Stop')}
          </Button>
          {left > 0 && (
            <Button variant="secondary" onPress={() => answer('skip', all)}>
              {t('Skip')}
            </Button>
          )}
          <Button variant="secondary" onPress={() => answer('replace', all)}>
            {t('Replace')}
          </Button>
          <Button onPress={() => answer('keepBoth', all)}>{t('Keep Both')}</Button>
        </>
      }
    >
      {left > 0 && <Checkbox checked={all} onCheckedChange={setAll} label={t('Do this for all')} />}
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
  const t = useSay();
  return (
    <AlertDialog
      open
      autoFocus
      title={title}
      description={t('You can’t undo this.')}
      onOpenChange={(open) => {
        if (!open) onAnswer(false);
      }}
      actions={
        <>
          <Button variant="secondary" onPress={() => onAnswer(false)}>
            {t('Cancel')}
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

const RIGHTS = [
  { value: 'write', label: 'Read and write' },
  { value: 'read', label: 'Read only' },
  { value: 'none', label: 'No access' },
];
const isRight = (value: string): value is FileRight =>
  RIGHTS.some((right) => right.value === value);

/** Who may use an entry. A change is made at once, as those of the other facts here. */
function AccessPart({
  source,
  entry,
  onChange,
}: {
  readonly source: FileSystemAdapter;
  readonly entry: FileEntry;
  readonly onChange?: () => void;
}): React.ReactElement | null {
  const t = useSay();
  const [access, set] = React.useState<FileAccess | null>(null);
  const [failure, fail] = React.useState<string>();
  const live = React.useRef(true);
  const read = React.useCallback(async () => {
    const now = (await source.access?.(entry)) ?? null;
    if (live.current) set(now);
  }, [source, entry]);
  const attempt = React.useCallback((work: Promise<void>) => {
    fail(undefined);
    work.catch((error: unknown) => {
      if (live.current) fail(error instanceof Error ? error.message : String(error));
    });
  }, []);
  React.useEffect(() => {
    live.current = true;
    attempt(read());
    return () => {
      live.current = false;
    };
  }, [attempt, read]);
  if (!access) return failure === undefined ? null : <Text size={12}>{failure}</Text>;
  const { user, team, mayChange } = access;
  const change = (next: Partial<FileAccess>, inside = false): void =>
    attempt(
      (async () => {
        // What was refused is shown as it is, and not as it was wished.
        await source.setAccess?.(entry, { ...access, ...next }, inside).finally(read);
        onChange?.();
      })(),
    );
  const fixed = !mayChange || !source.setAccess;
  const people = [
    ['owner', user],
    ['group', t('{name} (group)', { name: team })],
    ['others', t('Everyone else')],
  ] as const;
  return (
    <Stack gapPx={5} style={{ layout: { margin: insets(6, 0, 0, 0) } }}>
      <Text size={12} weight={600}>
        {t('Who may use it')}
      </Text>
      {people.map(([who, name]) => (
        <Row key={who} gapPx={8} justify="between">
          <Text size={12} style={{ layout: { minWidth: px(0) }, typography: { truncate: true } }}>
            {name}
          </Text>
          <Select
            aria-label={t('Access of {name}', { name })}
            value={access[who]}
            items={RIGHTS.map(({ value, label }) => ({ value, label: t(label) }))}
            disabled={fixed}
            onValueChange={(right) => {
              if (isRight(right)) change({ [who]: right });
            }}
          />
        </Row>
      ))}
      {entry.type === 'file' ? (
        <Checkbox
          checked={access.runs}
          disabled={fixed}
          onCheckedChange={(runs) => change({ runs })}
          label={t('Can be started as a program')}
        />
      ) : (
        !fixed && (
          <Row justify="end">
            <Button size="sm" variant="secondary" onPress={() => change({}, true)}>
              {t('Apply to What Is Inside')}
            </Button>
          </Row>
        )
      )}
      {failure !== undefined && (
        <Text size={12} role="alert">
          {failure}
        </Text>
      )}
    </Stack>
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
  onChange,
  onClose,
}: {
  readonly source: FileSystemAdapter;
  readonly entry: FileEntry;
  readonly item: FileItem;
  readonly where: string;
  readonly openers: readonly FileOpener[];
  readonly onOpener?: (id: string) => void;
  /** The rights to it are others now. */
  readonly onChange?: () => void;
  readonly onClose: () => void;
}): React.ReactElement {
  const language = useUiLanguage();
  const t = language.say;
  const measured = useMeasure(source, entry);
  const facts: readonly (readonly [string, string | undefined])[] = [
    ['Kind', t(fileKind(item))],
    ['Size', entry.size === undefined ? measured : formatSize(entry.size, language)],
    [
      'Items',
      measured === undefined && entry.type === 'directory' && entry.childCount !== undefined
        ? String(entry.childCount)
        : undefined,
    ],
    ['Where', where],
    ['Created', entry.created === undefined ? undefined : formatDate(entry.created, language)],
    ['Modified', entry.modified === undefined ? undefined : formatDate(entry.modified, language)],
    ['Tags', entry.tags?.length ? entry.tags.join(', ') : undefined],
    ['Access', t(entry.readOnly ? 'You can only read' : 'You can read and write')],
    ...Object.entries(entry.info ?? {}),
  ];
  return (
    <AlertDialog
      open
      autoFocus
      style={WIDE}
      title={t('{name} Info', { name: entry.name })}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={<Button onPress={onClose}>{t('Done')}</Button>}
    >
      <Row justify="center">
        <FileIcon item={item} size={64} />
      </Row>
      <Stack gapPx={5}>
        {facts.map(([name, value]) =>
          value === undefined ? null : <Fact key={name} name={t(name)} value={value} />,
        )}
      </Stack>
      {source.access && <AccessPart source={source} entry={entry} onChange={onChange} />}
      {openers.length > 0 && onOpener && (
        <Stack gapPx={5} style={{ layout: { margin: insets(6, 0, 0, 0) } }}>
          <Text size={12} weight={600}>
            {t('Open all files of this kind with')}
          </Text>
          <Select
            aria-label={t('Open with')}
            value={openers[0]?.id}
            items={openers.map(({ id, name }) => ({ value: id, label: name }))}
            onValueChange={onOpener}
          />
        </Stack>
      )}
    </AlertDialog>
  );
}
