/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale } from '../../../locale/system.js';
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, ContextMenu, Image, KgxIcon, Pressable, ScrollView, Text } from '@kgx/ui';
import { isPicture } from '../editor/file.js';
import { CLEAR } from '../editor/look.js';
import type { Library, Note } from '../library/types.js';
import { excerptOf, shortTime, titleOf } from '../library/view.js';
import { noteMenu } from '../menus.js';
import type { NotesSession } from '../session.js';
import { useLibrary, usePicked, useView } from './parts.js';
import { useTranslation, useLocalize, localizeMenu } from '../../../locale/i18n.js';

export function pictureOf(note: Note, library: Library): string | undefined {
  for (const block of note.blocks) {
    const file = block.type === 'file' ? library.files[block.file] : undefined;
    if (file && isPicture(file)) return file.imagePath ?? file.data;
  }
  return undefined;
}

export function GroupLabel({ children }: { readonly children: string }) {
  return (
    <Text
      size={12}
      weight={700}
      tone="secondary"
      role="heading"
      style={{ layout: { padding: insets(12, 10, 5, 10) } }}
    >
      {children}
    </Text>
  );
}

function Row({
  note,
  picked,
  here,
  session,
  onHere,
}: {
  readonly note: Note;
  readonly picked: boolean;
  readonly here: boolean;
  readonly session: NotesSession;
  readonly onHere: () => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const library = session.store.state();
  const { sort } = library.preferences;
  const colors = usePicked(here);
  const title = titleOf(note);
  const time = shortTime(sort === 'created' ? note.created : note.edited, session.now(), system);
  const picture = pictureOf(note, library);
  return (
    <ContextMenu
      aria-label={title}
      items={localizeMenu(noteMenu(session, note), localize)}
      style={{ layout: { width: pct(100) } }}
    >
      <Pressable
        role="option"
        ariaSelected={picked}
        ariaLabel={`${title}, ${time}`}
        dataAttrs={{ 'data-note': note.id }}
        onActivate={() => {
          onHere();
          session.select(note.id);
        }}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            width: pct(100),
            height: px(54),
            padding: insets(0, 12),
          },
          corners: corners(10, 'superellipse', 1.4),
          material: new SolidMaterial(picked ? colors.fill : CLEAR),
        }}
      >
        <Box style={{ layout: { flexGrow: 1, width: px(0), minWidth: px(0), gap: px(2) } }}>
          <Box
            style={{
              layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(4) },
            }}
          >
            {note.sealed && (
              <KgxIcon
                name={session.isOpen(note) ? 'unlock' : 'lock'}
                size={11}
                color={picked ? colors.text : colorToken('textSecondary')}
              />
            )}
            <Text
              size={13}
              weight={700}
              style={{
                layout: { minWidth: px(0), flexShrink: 1 },
                typography: {
                  truncate: true,
                  color: picked ? colors.text : colorToken('textPrimary'),
                },
              }}
            >
              {title}
            </Text>
          </Box>
          <Box style={{ layout: { display: 'flex', direction: 'row', gap: px(6) } }}>
            <Text
              size={12}
              style={{
                layout: { flexShrink: 0 },
                typography: { color: picked ? colors.text : colorToken('textPrimary') },
              }}
            >
              {time}
            </Text>
            <Text
              size={12}
              style={{
                layout: { minWidth: px(0), flexShrink: 1 },
                typography: {
                  truncate: true,
                  color: picked ? colors.dim : colorToken('textMuted'),
                },
              }}
            >
              {excerptOf(note, library, t)}
            </Text>
          </Box>
        </Box>
        {picture !== undefined && (
          <Image
            src={picture}
            ariaHidden
            objectFit="cover"
            style={{
              layout: { width: px(36), height: px(36), flexShrink: 0 },
              corners: corners(6, 'round'),
            }}
          />
        )}
      </Pressable>
    </ContextMenu>
  );
}

export function Nothing({ children }: { readonly children: string }) {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          flexGrow: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: insets(24),
        },
      }}
    >
      <Text size={14} tone="muted" style={{ typography: { align: 'center' } }}>
        {children}
      </Text>
    </Box>
  );
}

/** Goes through the notes with the keys of a list. */
export function useListKeys(session: NotesSession, across = 1) {
  return (event: {
    readonly key: string;
    readonly metaKey?: boolean;
    readonly ctrlKey?: boolean;
    preventDefault(): void;
  }): void => {
    if (event.metaKey || event.ctrlKey) return;
    const { note, writing } = session.view.state();
    const step = { ArrowUp: -across, ArrowDown: across, ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step !== undefined) {
      if (across === 1 && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      const notes = session.listed();
      const at = notes.findIndex(({ id }) => id === note);
      const next = notes[Math.max(0, Math.min(notes.length - 1, at + step))];
      if (next) session.select(next.id);
    } else if (note !== null && (event.key === 'Backspace' || event.key === 'Delete')) {
      session.remove(note);
    } else if (event.key === 'Enter') session.set({ reading: true, writing: writing + 1 });
    else return;
    event.preventDefault();
  };
}

export function NoteList({
  session,
  here,
  onHere,
}: {
  readonly session: NotesSession;
  readonly here: boolean;
  readonly onHere: () => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const system = useSystemTimeLocale();
  useLibrary(session);
  const { note, query } = useView(session);
  const groups = session.groups(system);
  const keys = useListKeys(session);
  if (groups.length === 0) return <Nothing>{query ? t('No Results') : t('No Notes')}</Nothing>;
  return (
    <ScrollView
      ariaLabel={t('Notes')}
      style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      <Box
        role="listbox"
        ariaLabel={t('Notes')}
        onKeyDown={keys}
        style={{ layout: { width: pct(100), padding: insets(0, 8, 10, 8) } }}
      >
        {groups.map(({ label, notes }, index) => (
          <Box key={label || index} style={{ layout: { width: pct(100) } }}>
            {label !== '' && <GroupLabel>{localize(label)}</GroupLabel>}
            {notes.map((entry) => (
              <Row
                key={entry.id}
                note={entry}
                picked={entry.id === note}
                here={here}
                session={session}
                onHere={onHere}
              />
            ))}
          </Box>
        ))}
      </Box>
    </ScrollView>
  );
}
