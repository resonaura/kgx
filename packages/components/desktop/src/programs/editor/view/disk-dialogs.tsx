/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  AlertDialog,
  Button,
  Input,
  KgxIcon,
  Picker,
  Pressable,
  Row,
  ScrollView,
  Stack,
  Text,
} from '@kgx/ui';
import type { DiskEntry } from '../host.js';
import type { ExportFormat } from '../model/types.js';
import type { EditorSession, EditorTab } from '../session.js';
import { CLEAR } from '../surface/look.js';
import { useTranslation, useLocalize, localizeItems } from '../../../locale/i18n.js';

export function OpenDiskDialog({
  session,
  close,
}: {
  readonly session: EditorSession;
  readonly close: () => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const disk = session.host.disk;
  const [folder, setFolder] = React.useState(disk?.places[0]?.path ?? '/');
  const [entries, setEntries] = React.useState<readonly DiskEntry[]>([]);

  React.useEffect(() => {
    if (!disk) return;
    let cancelled = false;
    disk
      .list(folder)
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch(() => {
        if (!cancelled) setEntries([]);
      });
    return () => {
      cancelled = true;
    };
  }, [disk, folder]);

  if (!disk) return null;
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('Open Document')}
      actions={
        <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
          <Button
            onClick={() => {
              close();
              void session.openFromHost();
            }}
          >
            {t('Import from Computer…')}
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </Row>
      }
      style={{ layout: { width: px(460) } }}
    >
      <Stack gapPx={8}>
        <Row gapPx={4} wrap>
          {disk.places.map((place) => (
            <Button
              key={place.id}
              size="sm"
              variant={folder === place.path ? 'primary' : 'secondary'}
              onClick={() => setFolder(place.path)}
            >
              {localize(place.label)}
            </Button>
          ))}
        </Row>
        <Row gapPx={6} align="center">
          <Button
            size="sm"
            variant="secondary"
            aria-label={t('The folder around this one')}
            disabled={folder === '/'}
            onClick={() => setFolder(folder.slice(0, folder.lastIndexOf('/')) || '/')}
          >
            <KgxIcon name="chevron-up" size={13} />
          </Button>
          <Text size={11.5} tone="muted" mono style={{ typography: { truncate: true } }}>
            {folder}
          </Text>
        </Row>
        <ScrollView
          style={{
            layout: { height: px(220), width: pct(100) },
            corners: corners(8, 'superellipse', 1.4),
            border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          }}
        >
          <Stack gapPx={2} style={{ layout: { padding: insets(6) } }}>
            {entries.length === 0 && (
              <Text size={12} tone="muted" style={{ layout: { padding: insets(12) } }}>
                {t('Folder is empty')}
              </Text>
            )}
            {entries.map((entry) => (
              <Pressable
                key={entry.path}
                onActivate={() => {
                  if (entry.kind === 'folder') setFolder(entry.path);
                  else {
                    close();
                    void session.openPath(entry.path);
                  }
                }}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    gap: px(8),
                    width: pct(100),
                    padding: insets(6, 8),
                  },
                  corners: corners(6, 'superellipse', 1.4),
                  material: new SolidMaterial(CLEAR),
                  states: {
                    hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) },
                  },
                }}
              >
                <KgxIcon
                  name={entry.kind === 'folder' ? 'folder' : 'file'}
                  size={15}
                  color={colorToken(entry.kind === 'folder' ? 'accent' : 'textSecondary')}
                />
                <Text size={12.5} tone="primary" style={{ layout: { flexGrow: 1 } }}>
                  {entry.name}
                </Text>
              </Pressable>
            ))}
          </Stack>
        </ScrollView>
      </Stack>
    </AlertDialog>
  );
}

const FORMATS: readonly { readonly value: ExportFormat; readonly label: string }[] = [
  { value: 'rtf', label: 'Rich Text Format (.rtf)' },
  { value: 'docx', label: 'Word Document (.docx)' },
  { value: 'odt', label: 'OpenDocument Text (.odt)' },
  { value: 'html', label: 'HTML Document (.html)' },
  { value: 'md', label: 'Markdown (.md)' },
  { value: 'txt', label: 'Plain Text (.txt)' },
];

export function SaveAsDialog({
  session,
  tab,
  thenClose,
  close,
}: {
  readonly session: EditorSession;
  readonly tab: EditorTab;
  readonly thenClose: boolean;
  readonly close: () => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const places = session.host.disk?.places ?? [];
  const now = tab.path?.slice(0, tab.path.lastIndexOf('/'));
  const [folder, setFolder] = React.useState(now ?? places[0]?.path ?? '/');
  const [name, setName] = React.useState(tab.name);
  const ending = FORMATS.find(({ value }) => name.toLowerCase().endsWith(`.${value}`))?.value;
  const [format, setFormat] = React.useState<ExportFormat>(ending ?? 'rtf');

  const done = (): void => {
    if (name.trim() === '') return;
    close();
    void session.saveToDisk(tab.id, folder, name, {
      ...(tab.mode === 'rich' ? { format: ending ?? format } : {}),
      thenClose,
    });
  };

  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('Save Document As')}
      actions={
        <Row justify="end">
          <Button onClick={close}>{t('Cancel')}</Button>
          <Button variant="primary" disabled={name.trim() === ''} onClick={done}>
            {t('Save')}
          </Button>
        </Row>
      }
      style={{ layout: { width: px(420) } }}
    >
      <Stack gapPx={10}>
        <Input
          autoFocus
          fullWidth
          aria-label={t('File name')}
          value={name}
          onChange={setName}
          onSubmit={done}
        />
        <Picker
          label={t('Folder')}
          selection={folder}
          options={[
            ...places.map(({ path, label }) => ({ value: path, label })),
            ...(places.some(({ path }) => path === folder)
              ? []
              : [{ value: folder, label: folder.slice(folder.lastIndexOf('/') + 1) || '/' }]),
          ]}
          onSelectionChange={setFolder}
        />
        {tab.mode === 'rich' && (
          <Picker<ExportFormat>
            label={t('Format')}
            selection={ending ?? format}
            options={localizeItems(FORMATS, localize)}
            onSelectionChange={(next) => {
              setFormat(next);
              const stem = ending ? name.slice(0, -ending.length - 1) : name;
              setName(`${stem}.${next}`);
            }}
          />
        )}
      </Stack>
    </AlertDialog>
  );
}
