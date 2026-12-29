/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Input, KgxIcon, Pressable, Row, Stack, Text, Toggle } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { Ask } from '../../ask.js';
import { FACES, GLYPHS } from '../glyphs.js';
import { hubAddress } from '../haus.js';
import { placeOf } from '../library/change.js';
import { HUES, type Hue } from '../library/types.js';
import type { ShortcutsSession } from '../session.js';
import { AutomationDialog } from './automation.js';
import { Face, tintOf, useLibrary, useLook } from './parts.js';

interface DialogProps {
  readonly session: ShortcutsSession;
  readonly onClose: () => void;
}

function NameDialog({
  title,
  first,
  taken,
  onKeep,
  onClose,
}: {
  readonly title: Message;
  readonly first: string;
  readonly taken: (name: string) => boolean;
  readonly onKeep: (name: string) => void;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const [name, setName] = React.useState(first);
  const wanted = name.trim();
  const bad = wanted === '' || (wanted !== first && taken(wanted));
  const done = (): void => {
    if (bad) return;
    onKeep(wanted);
    onClose();
  };
  return (
    <Ask
      title={t(title)}
      {...(wanted !== first && taken(wanted)
        ? { description: t('This name is taken already.') }
        : {})}
      confirm="Save"
      disabled={bad}
      onConfirm={done}
      onClose={onClose}
    >
      <Input
        autoFocus
        fullWidth
        aria-label={t('Name')}
        value={name}
        onChange={setName}
        onSubmit={done}
      />
    </Ask>
  );
}

const HUE_NAMES: Readonly<Record<Hue, Message>> = {
  red: 'Red',
  rose: 'Pink',
  orange: 'Orange',
  amber: 'Amber',
  yellow: 'Yellow',
  green: 'Green',
  teal: 'Teal',
  cyan: 'Cyan',
  blue: 'Blue',
  violet: 'Purple',
  gray: 'Gray',
};

function LookDialog({
  session,
  id,
  within,
  onClose,
}: DialogProps & { readonly id: string; readonly within: number }): React.ReactElement | null {
  const t = useTranslation();
  useLibrary(session);
  const shortcut = session.shortcut(id);
  if (!shortcut) return null;
  return (
    <Ask
      title={t('Icon and Colour')}
      confirm="Done"
      width={420}
      within={within}
      onConfirm={onClose}
      onClose={onClose}
    >
      <Stack gapPx={14}>
        <Row justify="center">
          <Face glyph={shortcut.glyph} hue={shortcut.hue} size={64} />
        </Row>
        <Row gapPx={7} wrap justify="center">
          {HUES.map((hue) => (
            <Pressable
              key={hue}
              ariaLabel={t(HUE_NAMES[hue])}
              title={t(HUE_NAMES[hue])}
              ariaPressed={shortcut.hue === hue}
              onActivate={() => session.change(id, { hue })}
              style={{
                layout: { width: px(26), height: px(26) },
                corners: corners(13, 'round'),
                material: new SolidMaterial(colorToken(tintOf(hue))),
                border: {
                  width: 2.5,
                  style: 'solid',
                  color: shortcut.hue === hue ? colorToken('textPrimary') : transparentColor,
                },
              }}
            />
          ))}
        </Row>
        <Row gapPx={4} wrap justify="center">
          {FACES.map((glyph, at) => (
            <Pressable
              key={glyph}
              ariaLabel={`${t('Icon')} ${at + 1}`}
              ariaPressed={shortcut.glyph === glyph}
              onActivate={() => session.change(id, { glyph })}
              style={{
                layout: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: px(36),
                  height: px(36),
                },
                corners: corners(9, 'superellipse', 1.4),
                material: new SolidMaterial(
                  shortcut.glyph === glyph ? colorToken('selectionHighlight') : transparentColor,
                ),
                states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) } },
              }}
            >
              <KgxIcon icon={GLYPHS[glyph]} size={21} />
            </Pressable>
          ))}
        </Row>
      </Stack>
    </Ask>
  );
}

function SettingsDialog({
  session,
  within,
  onClose,
}: DialogProps & { readonly within: number }): React.ReactElement {
  const t = useTranslation();
  const { haus, scripts } = useLibrary(session);
  const { trouble } = useLook(session);
  const [address, setAddress] = React.useState(haus);
  const [key, setKey] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const bad = address.trim() !== '' && hubAddress(address) === null;
  const changed = address.trim() !== haus || key !== '';
  const done = async (): Promise<void> => {
    if (!changed) return onClose();
    setBusy(true);
    const fine = await session.connect(address, key === '' ? null : key);
    setBusy(false);
    if (fine) onClose();
  };
  return (
    <Ask
      title={t('Shortcuts Settings')}
      confirm="Done"
      width={460}
      within={within}
      disabled={bad || busy}
      onConfirm={() => void done()}
      onClose={onClose}
    >
      <Stack gapPx={14}>
        <Row align="center" justify="between" gapPx={12}>
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                gap: px(2),
                flexGrow: 1,
                width: px(0),
              },
            }}
          >
            <Text size={13} weight={600}>
              {t('Allow Running Scripts')}
            </Text>
            <Text size={12} tone="muted">
              {t(
                'Scripts of JavaScript and of the shell can do whatever you can do here. Allow them only when you know what is in your shortcuts.',
              )}
            </Text>
          </Box>
          <Toggle
            aria-label={t('Allow Running Scripts')}
            isOn={scripts}
            onChange={(on) => session.allowScripts(on)}
          />
        </Row>
        <Stack gapPx={8}>
          <Text size={13} weight={600}>
            {t('Haus Hub')}
          </Text>
          <Text size={12} tone="muted">
            {t(
              'With the address of your hub and an access key, shortcuts begin scenes and turn devices of your home. The key is kept with your other secrets.',
            )}
          </Text>
          <Input
            fullWidth
            aria-label={t('Address')}
            placeholder="http://haus.local:3000"
            value={address}
            onChange={setAddress}
          />
          <Input
            fullWidth
            type="password"
            aria-label={t('Access Key')}
            placeholder={t(haus === '' ? 'Access Key' : 'Unchanged')}
            value={key}
            onChange={setKey}
            onSubmit={() => void done()}
          />
          {bad && (
            <Text size={12} style={{ typography: { color: colorToken('hueRed') } }}>
              {t('Without encryption only addresses of your own network can be used.')}
            </Text>
          )}
          {trouble !== null && changed && (
            <Text size={12} role="alert" style={{ typography: { color: colorToken('hueRed') } }}>
              {phraseWords(trouble, t)}
            </Text>
          )}
        </Stack>
      </Stack>
    </Ask>
  );
}

export function ShortcutsDialogs({
  session,
  within,
}: {
  readonly session: ShortcutsSession;
  readonly within: number;
}): React.ReactElement | null {
  const t = useTranslation();
  const { dialog } = useLook(session);
  const { shortcuts, folders } = useLibrary(session);
  if (!dialog) return null;
  const onClose = (): void => session.set({ dialog: null });
  switch (dialog.kind) {
    case 'folder': {
      const { folder, move } = dialog;
      return (
        <NameDialog
          key={folder}
          title={folder === null ? 'New Folder' : 'Rename Folder'}
          first={folders.find(({ id }) => id === folder)?.name ?? ''}
          taken={(name) => folders.some((one) => one.name === name)}
          onKeep={(name) => {
            const id = session.keepFolder(folder, name);
            if (move !== undefined) session.file(move, id);
            else if (folder === null) session.go(placeOf(id));
          }}
          onClose={onClose}
        />
      );
    }
    case 'rename':
      return (
        <NameDialog
          title="Rename Shortcut"
          first={session.shortcut(dialog.shortcut)?.name ?? ''}
          taken={(name) => shortcuts.some((one) => one.name === name)}
          onKeep={(name) => session.rename(dialog.shortcut, name)}
          onClose={onClose}
        />
      );
    case 'remove':
      return (
        <Ask
          title={t('Delete “{name}”?', { name: session.shortcut(dialog.shortcut)?.name ?? '' })}
          description={t(
            'The shortcut and the automations that run it are gone then. This cannot be undone.',
          )}
          confirm="Delete"
          destructive
          onConfirm={() => {
            session.remove(dialog.shortcut);
            onClose();
          }}
          onClose={onClose}
        />
      );
    case 'remove-folder':
      return (
        <Ask
          title={t('Delete “{name}”?', {
            name: folders.find(({ id }) => id === dialog.folder)?.name ?? '',
          })}
          description={t('The shortcuts in it stay under All Shortcuts.')}
          confirm="Delete"
          destructive
          onConfirm={() => {
            session.removeFolder(dialog.folder);
            onClose();
          }}
          onClose={onClose}
        />
      );
    case 'automation':
      return (
        <AutomationDialog
          key={dialog.automation}
          session={session}
          id={dialog.automation}
          within={within}
          onClose={onClose}
        />
      );
    case 'look':
      return (
        <LookDialog session={session} id={dialog.shortcut} within={within} onClose={onClose} />
      );
    case 'settings':
      return <SettingsDialog session={session} within={within} onClose={onClose} />;
    default:
      return null;
  }
}
