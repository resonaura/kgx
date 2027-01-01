/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale } from '../../../locale/system.js';
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  ContextMenu,
  Image,
  KgxIcon,
  Pressable,
  ScrollView,
  Text,
  formatFileSize,
  useUiLanguage,
} from '@kgx/ui';
import { FileCard, isPicture } from '../editor/file.js';
import { baseOf, CLEAR, ACCENT } from '../editor/look.js';
import type { Library, Note } from '../library/types.js';
import { notesIn, shortTime, titleOf } from '../library/view.js';
import { noteMenu } from '../menus.js';
import type { NotesSession } from '../session.js';
import { numbered } from '../text/markdown.js';
import { blockText } from '../text/runs.js';
import { GroupLabel, Nothing, useListKeys } from './list.js';
import { useLibrary, useView } from './parts.js';
import { useTranslation, useLocalize, localizeMenu } from '../../../locale/i18n.js';

const WIDTH = 148;
const HEIGHT = 112;
const SMALL = 5.5;
const LINES = 13;

const SIGNS: Readonly<Record<string, string>> = { bullet: '• ', dash: '– ' };
/** Lines keep their height; what does not fit goes over the edge of the sheet. */
const WHOLE = { width: pct(100), flexShrink: 0 } as const;

/** The beginning of a note as on a sheet far away. */
function Miniature({ note, library }: { readonly note: Note; readonly library: Library }) {
  if (note.sealed) {
    return <KgxIcon name="lock" size={26} color={colorToken('textMuted')} />;
  }
  const blocks = note.blocks.slice(0, LINES);
  const numbers = numbered(blocks);
  return blocks.map((block) => {
    if (block.type === 'file') {
      const file = library.files[block.file];
      return file && isPicture(file) ? (
        <Image
          key={block.id}
          src={file.imagePath ?? file.data}
          ariaHidden
          objectFit="cover"
          style={{ layout: { ...WHOLE, height: px(46) }, corners: corners(4, 'round') }}
        />
      ) : null;
    }
    if (block.type === 'table') {
      return (
        <Box
          key={block.id}
          style={{
            layout: { ...WHOLE, padding: insets(2) },
            border: { width: 0.5, style: 'solid', color: colorToken('textMuted') },
          }}
        >
          {block.rows.slice(0, 4).map((row, index) => (
            <Text key={index} ariaHidden style={{ typography: { size: SMALL, truncate: true } }}>
              {row.join('   ')}
            </Text>
          ))}
        </Box>
      );
    }
    const number = numbers.get(block.id);
    const sign =
      number !== undefined
        ? `${number}. `
        : block.kind === 'check'
          ? block.checked
            ? '● '
            : '○ '
          : (SIGNS[block.kind] ?? '');
    return (
      <Text
        key={block.id}
        ariaHidden
        style={{
          typography: {
            ...baseOf(block.kind, SMALL),
            maxLines: 3,
            color: colorToken('textPrimary', 0.9),
          },
          layout: { ...WHOLE, padding: insets(0, 0, 0, block.indent * 6) },
        }}
      >
        {`${sign}${blockText(block)}` || ' '}
      </Text>
    );
  });
}

function Sheet({ note, session }: { readonly note: Note; readonly session: NotesSession }) {
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const library = session.store.state();
  const { note: current, writing } = useView(session);
  const picked = note.id === current;
  const pressed = React.useRef(0);
  const title = titleOf(note);
  return (
    <ContextMenu aria-label={title} items={localizeMenu(noteMenu(session, note), localize)}>
      <Pressable
        role="option"
        ariaSelected={picked}
        ariaLabel={title}
        dataAttrs={{ 'data-note': note.id }}
        onActivate={() => {
          // The second press on a sheet opens it.
          const again = picked && Date.now() - pressed.current < 500;
          pressed.current = Date.now();
          session.select(note.id, again ? { reading: true, writing: writing + 1 } : {});
        }}
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            alignItems: 'center',
            width: px(WIDTH + 12),
            padding: insets(0),
            gap: px(5),
          },
          material: new SolidMaterial(CLEAR),
        }}
      >
        <Box
          style={{
            layout: { padding: insets(3) },
            corners: corners(14, 'superellipse', 1.4),
            border: { width: 3, style: 'solid', color: picked ? ACCENT : CLEAR },
          }}
        >
          <Box
            style={{
              layout: {
                width: px(WIDTH),
                height: px(HEIGHT),
                overflow: 'hidden',
                display: 'flex',
                direction: 'column',
                alignItems: note.sealed ? 'center' : 'start',
                justifyContent: note.sealed ? 'center' : 'start',
                gap: px(1),
                padding: insets(8, 9),
              },
              corners: corners(9, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('surfaceElevated')),
              border: { width: 0.5, style: 'solid', color: colorToken('separator') },
            }}
          >
            <Miniature note={note} library={library} />
          </Box>
        </Box>
        <Text
          size={12}
          weight={600}
          tone="primary"
          style={{ layout: { maxWidth: px(WIDTH) }, typography: { truncate: true } }}
        >
          {title}
        </Text>
        <Text size={11} tone="muted">
          {shortTime(note.edited, session.now(), system)}
        </Text>
      </Pressable>
    </ContextMenu>
  );
}

const grid = {
  display: 'flex',
  direction: 'row',
  wrap: 'wrap',
  alignItems: 'start',
  gap: px(12),
  width: pct(100),
} as const;

export function Gallery({ session }: { readonly session: NotesSession }) {
  const localize = useLocalize();
  const t = useTranslation();
  const system = useSystemTimeLocale();
  useLibrary(session);
  const { query } = useView(session);
  const [across, setAcross] = React.useState(4);
  const keys = useListKeys(session, across);
  const groups = session.groups(system);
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
        onLayout={({ width }) => setAcross(Math.max(1, Math.floor((width - 24) / (WIDTH + 24))))}
        style={{ layout: { width: pct(100), padding: insets(0, 18, 18, 18) } }}
      >
        {groups.map(({ label, notes }, index) => (
          <Box key={label || index} style={{ layout: { width: pct(100) } }}>
            {label !== '' && <GroupLabel>{localize(label)}</GroupLabel>}
            <Box style={{ layout: grid }}>
              {notes.map((note) => (
                <Sheet key={note.id} note={note} session={session} />
              ))}
            </Box>
          </Box>
        ))}
      </Box>
    </ScrollView>
  );
}

/** All files in the notes of a place. A press goes to the note that a file is in. */
export function Files({ session }: { readonly session: NotesSession }) {
  const language = useUiLanguage();
  const t = useTranslation();
  const library = useLibrary(session);
  const { place, writing } = useView(session);
  const files = notesIn(library, place, session.now()).flatMap((note) =>
    note.sealed
      ? []
      : note.blocks.flatMap((block) => {
          const file = block.type === 'file' ? library.files[block.file] : undefined;
          return file ? [{ note, file, id: block.id }] : [];
        }),
  );
  if (files.length === 0) return <Nothing>{t('No Attachments')}</Nothing>;
  return (
    <ScrollView
      ariaLabel={t('Attachments')}
      style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      <Box style={{ layout: { ...grid, padding: insets(12, 24) } }}>
        {files.map(({ note, file, id }) => (
          <Pressable
            key={id}
            ariaLabel={t('{name}, {size}, in {note}', {
              name: file.name,
              size: formatFileSize(file.size, language),
              note: titleOf(note),
            })}
            onActivate={() =>
              session.select(note.id, { files: false, reading: true, writing: writing + 1 })
            }
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                alignItems: 'start',
                gap: px(5),
                width: px(180),
                padding: insets(0),
              },
              material: new SolidMaterial(CLEAR),
            }}
          >
            {isPicture(file) ? (
              <Image
                src={file.imagePath ?? file.data}
                alt={file.name}
                objectFit="cover"
                style={{
                  layout: { width: px(180), height: px(120) },
                  corners: corners(10, 'round'),
                }}
              />
            ) : (
              <FileCard file={file} />
            )}
            <Text size={12} weight={600} tone="primary" style={{ typography: { truncate: true } }}>
              {titleOf(note)}
            </Text>
          </Pressable>
        ))}
      </Box>
    </ScrollView>
  );
}
