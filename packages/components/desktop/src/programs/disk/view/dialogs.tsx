/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { pct, type UiStyleSpec } from '@kgx/ir';
import { Input, SecureField, Row, Select, Stack, Text, Toggle } from '@kgx/ui';
import {
  findStorage,
  FORMATS,
  whyNot,
  type DiskFormat,
  type DiskScheme,
  type StorageFind,
} from '../../../core/storage.js';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { Ask } from '../../ask.js';
import { formatName, nameOf, SCHEMES } from '../names.js';
import { nameFits } from '../plan/parts.js';
import { IMAGE_ENDING, type DiskSession } from '../session.js';
import { Facts } from './body.js';
import { factsOf } from './facts.js';
import { useBytes, useLook, useStorage } from './parts.js';
import { PartitionDialog } from './partition.js';
import { TaskSheet } from './task.js';

const WIDE: UiStyleSpec = { layout: { width: pct(100) } };

interface FindProps {
  readonly session: DiskSession;
  readonly find: StorageFind;
  readonly onClose: () => void;
}

function Labeled({
  label,
  children,
}: {
  readonly label: Message;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Stack gapPx={5}>
      <Text size={12} weight={500} tone="secondary">
        {t(label)}
      </Text>
      {children}
    </Stack>
  );
}

const FORMAT_NOTES: Readonly<Record<DiskFormat, Message>> = {
  btrfs: 'For YuzuOS and Linux. It can keep snapshots.',
  ext4: 'For YuzuOS and Linux.',
  exfat: 'For every computer, also with large files.',
  vfat: 'For old devices. No file can be larger than 4 GB.',
};

/** The name, the format and the password of a volume to be. */
function useWish(first: string) {
  const t = useTranslation();
  const [name, setName] = React.useState(first);
  const [format, setFormat] = React.useState<DiskFormat>('btrfs');
  const [secret, setSecret] = React.useState(false);
  const [password, setPassword] = React.useState('');
  const [again, setAgain] = React.useState('');
  const mayHide = format === 'btrfs' || format === 'ext4';
  const hides = secret && mayHide;
  const good = nameFits(name, format) && (!hides || (password !== '' && password === again));
  const fields = (
    <>
      <Labeled label="Name">
        <Input autoFocus fullWidth aria-label={t('Name')} value={name} onChange={setName} />
      </Labeled>
      <Labeled label="Format">
        <Select
          aria-label={t('Format')}
          value={format}
          items={FORMATS.map((one) => ({ value: one, label: formatName(one) }))}
          onChange={setFormat}
        />
      </Labeled>
      <Text size={11} tone={name.trim() === '' || nameFits(name, format) ? 'muted' : 'critical'}>
        {t(
          name.trim() === '' || nameFits(name, format)
            ? FORMAT_NOTES[format]
            : 'This format cannot have such a name.',
        )}
      </Text>
      {mayHide && (
        <Row align="center" justify="between">
          <Text size={13}>{t('Encrypt with a Password')}</Text>
          <Toggle
            aria-label={t('Encrypt with a Password')}
            isOn={secret}
            onIsOnChange={setSecret}
          />
        </Row>
      )}
      {hides && (
        <>
          <SecureField
            style={WIDE}
            aria-label={t('Password')}
            placeholder={t('Password')}
            value={password}
            onChange={setPassword}
          />
          <SecureField
            style={WIDE}
            aria-label={t('Verify')}
            placeholder={t('Verify')}
            value={again}
            onChange={setAgain}
          />
          <Text size={11} tone="muted">
            {t('Without this password nobody can open the volume, and nobody can recover it.')}
          </Text>
        </>
      )}
    </>
  );
  return { fields, good, wish: { name: name.trim(), format, ...(hides ? { password } : {}) } };
}

function EraseDialog({ session, find, onClose, within }: FindProps & { readonly within: number }) {
  const t = useTranslation();
  const whole = find.part === undefined;
  const name = nameOf(find);
  const [scheme, setScheme] = React.useState<DiskScheme>(find.disk.scheme ?? 'gpt');
  const { fields, good, wish } = useWish(name);
  const [typed, setTyped] = React.useState('');
  return (
    <Ask
      title={t('Erase “{name}”?', { name })}
      description={t('All files on it will be lost. This cannot be undone.')}
      confirm="Erase"
      destructive
      width={420}
      within={within}
      disabled={!good || typed.trim() !== name.trim()}
      onConfirm={() => {
        const { erase } = session.storage;
        if (!erase) return;
        void session.run({ text: 'Erasing “{name}”', values: { name } }, (watch) =>
          erase(session.idOf(find), { ...wish, ...(whole ? { scheme } : {}) }, watch),
        );
      }}
      onClose={onClose}
    >
      {fields}
      {whole && (
        <Labeled label="Scheme">
          <Select<DiskScheme>
            aria-label={t('Scheme')}
            value={scheme}
            items={[
              { value: 'gpt', label: t(SCHEMES.gpt) },
              { value: 'dos', label: t(SCHEMES.dos) },
            ]}
            onChange={setScheme}
          />
        </Labeled>
      )}
      <Stack gapPx={5}>
        <Text size={12} weight={500} tone="secondary">
          {t('To go on, type the name of the disk: {name}', { name })}
        </Text>
        <Input fullWidth aria-label={t('Disk Name')} value={typed} onChange={setTyped} />
      </Stack>
    </Ask>
  );
}

function RestoreDialog({ session, find, onClose }: FindProps) {
  const t = useTranslation();
  const { disks } = useStorage(session);
  const target = session.idOf(find);
  const sources = disks.flatMap(({ parts }) =>
    parts.flatMap(({ volumes }) =>
      volumes.filter(({ id, path, system }) => id !== target && path !== undefined && !system),
    ),
  );
  const [from, setFrom] = React.useState(sources[0]?.id ?? '');
  const source = sources.find(({ id }) => id === from);
  return (
    <Ask
      title={t('Restore “{name}”?', { name: nameOf(find) })}
      description={t('All that is on it is erased and replaced by the files of another volume.')}
      confirm="Restore"
      destructive
      width={420}
      disabled={!source}
      onConfirm={() => {
        const { restore } = session.storage;
        if (!restore) return;
        void session.run({ text: 'Restoring “{name}”', values: { name: nameOf(find) } }, (watch) =>
          restore(from, target, watch),
        );
      }}
      onClose={onClose}
    >
      {sources.length === 0 ? (
        <Text size={12} tone="muted">
          {t('No other volume is mounted to restore from.')}
        </Text>
      ) : (
        <Labeled label="Restore From">
          <Select
            aria-label={t('Restore From')}
            value={from}
            items={sources.map(({ id, name }) => ({ value: id, label: name }))}
            onChange={setFrom}
          />
        </Labeled>
      )}
    </Ask>
  );
}

const SIZES = [100_000_000, 500_000_000, 1_000_000_000, 4_700_000_000, 16_000_000_000] as const;

function ImageDialog({
  session,
  from,
  within,
  onClose,
}: {
  readonly session: DiskSession;
  readonly from?: string;
  readonly within: number;
  readonly onClose: () => void;
}) {
  const t = useTranslation();
  const bytes = useBytes();
  const { fields, good, wish } = useWish(from?.slice(from.lastIndexOf('/') + 1) || t('Untitled'));
  const [size, setSize] = React.useState<string>(String(SIZES[0]));
  const make = async (): Promise<void> => {
    const { createImage } = session.storage;
    const path = await session.host.dialogs?.savePath({
      title: 'Save',
      defaultName: `${wish.name}.${IMAGE_ENDING}`,
    });
    if (!path || !createImage) return;
    const done = await session.run(
      { text: 'Making the image “{name}”', values: { name: wish.name } },
      (watch) =>
        createImage(
          { ...wish, path, bytes: Number(size), ...(from === undefined ? {} : { from }) },
          watch,
        ),
      true,
    );
    const disk = session.storage.state().disks.find(({ file }) => file === path);
    if (done && disk) session.set({ chosen: disk.id });
  };
  return (
    <Ask
      title={t(from === undefined ? 'New Blank Image' : 'New Image from a Folder')}
      confirm="Create…"
      width={420}
      within={within}
      disabled={!good}
      onConfirm={() => session.attempt(make)}
      onClose={onClose}
    >
      {fields}
      <Labeled label="Size">
        <Select
          aria-label={t('Size')}
          value={size}
          items={SIZES.map((one) => ({ value: String(one), label: bytes(one) }))}
          onChange={setSize}
        />
      </Labeled>
    </Ask>
  );
}

function PasswordDialog({
  name,
  onOpen,
  onClose,
}: {
  readonly name: string;
  readonly onOpen: (password: string) => Promise<boolean>;
  readonly onClose: () => void;
}) {
  const t = useTranslation();
  const [password, setPassword] = React.useState('');
  const [wrong, setWrong] = React.useState(false);
  const go = (): void => {
    if (password === '') return;
    void onOpen(password).then((good) => {
      if (good) onClose();
      else {
        setWrong(true);
        setPassword('');
      }
    });
  };
  return (
    <Ask
      title={t('Unlock “{name}”', { name })}
      description={t('Enter the password of this volume.')}
      confirm="Unlock"
      disabled={password === ''}
      onConfirm={go}
      onClose={onClose}
    >
      <Stack gapPx={8}>
        <SecureField
          style={WIDE}
          aria-label={t('Password')}
          value={password}
          onChange={setPassword}
          onSubmit={go}
        />
        {wrong && (
          <Text size={12} tone="critical" role="alert">
            {t('This is not the password of the disk.')}
          </Text>
        )}
      </Stack>
    </Ask>
  );
}

function SnapshotDialog({ session, find, onClose }: FindProps) {
  const t = useTranslation();
  const [name, setName] = React.useState(() => t('Snapshot'));
  const wanted = name.trim();
  const bad = wanted === '' || wanted.includes('/');
  const make = (): void => {
    const { createSnapshot } = session.storage;
    if (bad || !createSnapshot) return;
    onClose();
    session.attempt(() => createSnapshot(session.idOf(find), wanted));
  };
  return (
    <Ask
      title={t('Create a Snapshot of “{name}”', { name: nameOf(find) })}
      confirm="Create"
      disabled={bad}
      onConfirm={make}
      onClose={onClose}
    >
      <Input
        autoFocus
        fullWidth
        aria-label={t('Name')}
        value={name}
        onChange={setName}
        onSubmit={make}
      />
    </Ask>
  );
}

export function DiskDialogs({
  session,
  within,
}: {
  readonly session: DiskSession;
  readonly within: number;
}): React.ReactElement | null {
  const t = useTranslation();
  const bytes = useBytes();
  const state = useStorage(session);
  const { dialog, task } = useLook(session);
  const onClose = (): void => session.set({ dialog: null });
  if (task) return <TaskSheet session={session} task={task} />;
  if (!dialog) return null;
  if (dialog.kind === 'image')
    return (
      <ImageDialog
        session={session}
        within={within}
        onClose={onClose}
        {...(dialog.from === undefined ? {} : { from: dialog.from })}
      />
    );
  if (dialog.kind === 'image-password')
    return (
      <PasswordDialog
        name={dialog.path.slice(dialog.path.lastIndexOf('/') + 1)}
        onOpen={(password) => session.tryImage(dialog.path, password)}
        onClose={onClose}
      />
    );
  const find = findStorage(state, dialog.id);
  if (!find) return null;
  const name = nameOf(find);
  const props = { session, find, onClose };
  switch (dialog.kind) {
    case 'erase':
      return whyNot(find, 'erase') ? null : <EraseDialog {...props} within={within} />;
    case 'partition':
      return whyNot(find, 'partition') ? null : (
        <PartitionDialog session={session} disk={find.disk} within={within} onClose={onClose} />
      );
    case 'restore':
      return <RestoreDialog {...props} />;
    case 'snapshot':
      return <SnapshotDialog {...props} />;
    case 'unlock':
      return (
        <PasswordDialog
          name={name}
          onOpen={(password) =>
            session.storage.mount(dialog.id, password).then(
              () => true,
              () => false,
            )
          }
          onClose={onClose}
        />
      );
    case 'info':
      return (
        <Ask
          title={name}
          confirm="Done"
          width={460}
          within={within}
          onConfirm={onClose}
          onClose={onClose}
        >
          <Facts facts={factsOf(find, t, bytes, true)} wide={false} />
        </Ask>
      );
    case 'remove-snapshots':
      return (
        <Ask
          title={t('Delete the chosen snapshots?')}
          description={t('The files of the volume stay as they are. This cannot be undone.')}
          confirm="Delete"
          destructive
          onConfirm={() => {
            onClose();
            const { removeSnapshots } = session.storage;
            if (removeSnapshots)
              session.attempt(() => removeSnapshots(dialog.id, dialog.snapshots));
          }}
          onClose={onClose}
        />
      );
    case 'check':
      return (
        <Ask
          title={t('Run First Aid on “{name}”?', { name })}
          description={t(
            'First Aid looks for faults and changes nothing. With many files it can take a while.',
          )}
          confirm="Run"
          onConfirm={() =>
            void session.run(
              { text: 'First Aid on “{name}”', values: { name } },
              (watch) => session.storage.check(dialog.id, watch),
              true,
            )
          }
          onClose={onClose}
        />
      );
  }
}
