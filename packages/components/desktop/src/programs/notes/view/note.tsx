/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale, formatMoment } from '../../../locale/system.js';
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Input, KgxIcon, KgxUiThemeScope, SecureField, Text } from '@kgx/ui';
import { Editor } from '../editor/editor.js';
import type { Note } from '../library/types.js';
import { titleOf } from '../library/view.js';
import type { NotesSession } from '../session.js';
import { Nothing } from './list.js';
import { column, Tool, useLibrary, useView } from './parts.js';
import { useTranslation } from '../../../locale/i18n.js';

function FindBar({ session }: { readonly session: NotesSession }) {
  const t = useTranslation();
  const { find } = useView(session);
  if (!find) return null;
  const count = session.hits().length;
  const close = (): void => session.set({ find: null, writing: session.view.state().writing + 1 });
  return (
    <Box
      role="search"
      motion={{
        initial: { opacity: 0, y: -6 },
        animate: { opacity: 1, y: 0 },
        durationMs: 150,
        ease: 'easeOut',
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        close();
      }}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(6),
          padding: insets(4, 16, 8, 28),
          flexShrink: 0,
        },
      }}
    >
      <Input
        autoFocus
        fullWidth
        clearable
        aria-label={t('Find in Note')}
        placeholder={t('Find in Note')}
        icon={<KgxIcon name="search" size={14} />}
        value={find.query}
        onChange={(query) => session.set({ find: { query, at: 0 } })}
        onSubmit={() => session.findNext(1)}
        style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
      />
      <Text
        size={12}
        tone="secondary"
        ariaLive="polite"
        style={{ layout: { flexShrink: 0 }, typography: { tabularNums: true } }}
      >
        {find.query === ''
          ? ''
          : count === 0
            ? t('Not found')
            : t('{at} of {count}', { at: find.at + 1, count })}
      </Text>
      <Tool
        label={t('Previous')}
        icon="chevron-up"
        action={count > 0 ? () => session.findNext(-1) : undefined}
      />
      <Tool
        label={t('Next')}
        icon="chevron-down"
        action={count > 0 ? () => session.findNext(1) : undefined}
      />
      <Tool label={t('Close')} icon="close" action={close} />
    </Box>
  );
}

function Locked({ session, note }: { readonly session: NotesSession; readonly note: Note }) {
  const t = useTranslation();
  const [password, setPassword] = React.useState('');
  const [state, setState] = React.useState<'idle' | 'busy' | 'wrong'>('idle');
  const open = (): void => {
    if (password === '' || state === 'busy') return;
    setState('busy');
    session.unlock(note.id, password).then(
      (fits) => {
        if (fits) return;
        setPassword('');
        setState('wrong');
      },
      (error: unknown) => {
        setState('idle');
        session.set({ notice: error instanceof Error ? error.message : String(error) });
      },
    );
  };
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          flexGrow: 1,
          gap: px(12),
        },
      }}
    >
      <KgxIcon name="lock" size={42} strokeWidth={1.4} color={colorToken('textMuted')} />
      <Text size={15} weight={600} tone="primary">
        {t('This note is locked.')}
      </Text>
      <Box
        style={{
          layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(8) },
        }}
      >
        <SecureField
          value={password}
          onChange={setPassword}
          onSubmit={open}
          style={{ layout: { width: px(200) } }}
        />
        <Button disabled={password === '' || state === 'busy'} onClick={open}>
          {t('Open')}
        </Button>
      </Box>
      <Text size={12} tone="critical" role="status">
        {state === 'wrong' ? t('That is not the password.') : ' '}
      </Text>
    </Box>
  );
}

function Above({ session, note }: { readonly session: NotesSession; readonly note: Note }) {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          gap: px(8),
          width: pct(100),
          padding: insets(2, 0, 10, 0),
        },
      }}
    >
      <Text size={11} tone="muted" weight={500}>
        {formatMoment(system, note.edited, {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })}
      </Text>
      {note.deleted !== undefined && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(10),
              padding: insets(6, 8, 6, 14),
            },
            corners: corners(12, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('textPrimary', 0.08)),
          }}
        >
          <Text size={12} tone="secondary">
            {t('Recover this note to edit it.')}
          </Text>
          <Button size="sm" onClick={() => session.restore(note.id)}>
            {t('Recover')}
          </Button>
        </Box>
      )}
    </Box>
  );
}

/** The note that is open: its text, or the lock in front of it. */
export function NotePane({
  session,
  onHere,
}: {
  readonly session: NotesSession;
  readonly onHere: () => void;
}) {
  const t = useTranslation();
  const library = useLibrary(session);
  const { zoom, find, writing } = useView(session);
  const note = session.note();
  const writer = session.writer();
  if (!note) return <Nothing>{t('No Note Selected')}</Nothing>;
  if (!writer) return <Locked key={note.id} session={session} note={note} />;
  const paste = session.host.paste;
  const { preferences } = library;
  const body = (
    <Box
      key={note.id}
      motion={{
        initial: { opacity: 0.9, y: 3 },
        animate: { opacity: 1, y: 0 },
        durationMs: 160,
        ease: 'easeOut',
      }}
      style={{
        layout: { ...column.layout, flexGrow: 1, width: pct(100) },
        ...(preferences.lightPaper ? { material: new SolidMaterial(colorToken('surface')) } : {}),
      }}
    >
      <FindBar session={session} />
      <Editor
        key={note.id}
        writer={writer}
        library={library}
        title={titleOf({ blocks: session.blocksOf(note) ?? [] })}
        readOnly={note.deleted !== undefined}
        size={preferences.size * zoom}
        hits={session.hits()}
        hit={find?.at ?? 0}
        wanted={writing}
        above={<Above session={session} note={note} />}
        onCopy={session.host.copy}
        {...(paste ? { onPaste: paste } : {})}
        onLink={session.host.openLink}
        {...(session.host.openFile
          ? {
              onOpenFile: (id) => {
                const f = library.files[id];
                if (f) void session.host.openFile?.(f.name, f.data);
              },
            }
          : {})}
        onSave={(file) => void session.saveFile(file)}
        onFocusChange={(focused) => {
          if (focused) onHere();
        }}
      />
    </Box>
  );
  return preferences.lightPaper ? <KgxUiThemeScope mode="light">{body}</KgxUiThemeScope> : body;
}
