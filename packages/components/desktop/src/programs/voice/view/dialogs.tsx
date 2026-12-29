/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Input, SegmentedControl, Stack, Text } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { Ask } from '../../ask.js';
import type { Recording } from '../library/types.js';
import { nameOf } from '../library/view.js';
import { exportRecording, FORMATS, type Format } from '../out.js';
import type { VoiceSession } from '../session.js';
import { useLook } from './drawing.js';

function FolderDialog({
  session,
  id,
  onClose,
}: {
  readonly session: VoiceSession;
  readonly id: string | null;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { folders } = session.library;
  const own = folders.find((one) => one.id === id);
  const [name, setName] = React.useState(() => (own ? localize(own.name) : ''));
  const wanted = name.trim();
  const taken = folders.some((one) => one.id !== id && one.name === wanted);
  const done = (): void => {
    if (wanted === '' || taken) return;
    session.shelf.keepFolder(id, wanted);
    onClose();
  };
  return (
    <Ask
      title={t(own ? 'Rename Folder' : 'New Folder')}
      description={t(taken ? 'Please choose a different name.' : 'Enter a name for this folder.')}
      confirm="Save"
      disabled={wanted === '' || taken}
      onConfirm={done}
      onClose={onClose}
    >
      <Input
        autoFocus
        fullWidth
        aria-label={t('Folder Name')}
        placeholder={t('Folder Name')}
        value={name}
        onChange={setName}
        onSubmit={done}
      />
    </Ask>
  );
}

function ExportDialog({
  session,
  recording,
  onClose,
}: {
  readonly session: VoiceSession;
  readonly recording: Recording;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const formats = FORMATS.filter((one) => one !== 'm4a' || session.host.m4a !== undefined);
  const [format, setFormat] = React.useState<Format>(formats[0] ?? 'mp3');
  const [name, setName] = React.useState(() => localize(nameOf(recording, t)));
  const done = (): void => {
    if (name.trim() !== '') void exportRecording(session, recording.id, format, name.trim());
  };
  return (
    <Ask
      title={t('Export Recording')}
      confirm="Export…"
      disabled={name.trim() === ''}
      onConfirm={done}
      onClose={onClose}
    >
      <Stack gapPx={12}>
        <Input
          autoFocus
          fullWidth
          aria-label={t('Name')}
          value={name}
          onChange={setName}
          onSubmit={done}
        />
        <SegmentedControl
          aria-label={t('Format')}
          items={formats.map((one) => ({ value: one, label: one.toUpperCase() }))}
          value={format}
          onChange={setFormat}
        />
        {recording.listening.enhance && (
          <Text size={12} tone="muted">
            {t('The enhanced sound is exported.')}
          </Text>
        )}
      </Stack>
    </Ask>
  );
}

export function VoiceDialogs({
  session,
}: {
  readonly session: VoiceSession;
}): React.ReactElement | null {
  const t = useTranslation();
  const localize = useLocalize();
  const { dialog } = useLook(session);
  const close = (): void => session.set({ dialog: null });
  if (!dialog) return null;
  switch (dialog.kind) {
    case 'folder':
      return <FolderDialog session={session} id={dialog.folder} onClose={close} />;
    case 'export': {
      const recording = session.recording(dialog.recording);
      return recording ? (
        <ExportDialog session={session} recording={recording} onClose={close} />
      ) : null;
    }
    case 'remove-folder':
      return (
        <Ask
          destructive
          title={t('Delete Folder & Recordings?')}
          description={t('Its recordings go to Recently Deleted.')}
          confirm="Delete"
          onConfirm={() => {
            session.shelf.removeFolder(dialog.folder);
            close();
          }}
          onClose={close}
        />
      );
    case 'remove': {
      const [first] = dialog.ids;
      const recording = first === undefined ? undefined : session.recording(first);
      return (
        <Ask
          destructive
          title={
            dialog.ids.length === 1 && recording
              ? t('Delete “{name}”?', { name: localize(nameOf(recording, t)) })
              : t('Delete Recordings?')
          }
          description={t('It cannot be brought back.')}
          confirm="Delete Forever"
          onConfirm={() => {
            void session.shelf.forget(dialog.ids);
            close();
          }}
          onClose={close}
        />
      );
    }
  }
}
