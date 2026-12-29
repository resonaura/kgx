/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  ContextMenu,
  KgxIcon,
  Pressable,
  resolveWindowColors,
  Text,
  useKgxUi,
  type MenuEntry,
} from '@kgx/ui';
import { CLEAR } from '../editor/look.js';
import { ALL, FIRST_FOLDER, TRASH } from '../library/types.js';
import { allTags, notesIn } from '../library/view.js';
import type { NotesSession } from '../session.js';
import { useLibrary, usePicked, useView } from './parts.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';

function Place({
  id,
  label,
  icon,
  count,
  here,
  picked,
  menu,
  onOpen,
}: {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly count: number | null;
  readonly here: boolean;
  readonly picked: boolean;
  readonly menu: readonly MenuEntry[];
  readonly onOpen: () => void;
}) {
  const t = useTranslation();
  const colors = usePicked(here);
  const { theme } = useKgxUi();
  const row = (
    <Pressable
      role="option"
      ariaSelected={picked}
      ariaLabel={
        count === null
          ? label
          : `${label}, ${count === 1 ? t('1 note') : t('{count} notes', { count })}`
      }
      dataAttrs={{ 'data-place': id }}
      onActivate={onOpen}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(8),
          width: pct(100),
          height: px(30),
          padding: insets(0, 10),
        },
        corners: corners(9, 'superellipse', 1.4),
        material: new SolidMaterial(picked ? colors.fill : CLEAR),
      }}
    >
      <KgxIcon
        name={icon}
        size={16}
        strokeWidth={1.8}
        color={picked && here ? colors.text : resolveWindowColors(theme).sidebarIcon}
      />
      <Text
        size={13}
        weight={picked ? 600 : 500}
        style={{
          layout: { flexGrow: 1, minWidth: px(0) },
          typography: { truncate: true, color: picked ? colors.text : colorToken('textPrimary') },
        }}
      >
        {label}
      </Text>
      {count !== null && (
        <Text
          size={12}
          style={{
            typography: {
              tabularNums: true,
              color: picked ? colors.dim : colorToken('textMuted'),
            },
          }}
        >
          {String(count)}
        </Text>
      )}
    </Pressable>
  );
  return menu.length === 0 ? (
    row
  ) : (
    <ContextMenu aria-label={label} items={menu} style={{ layout: { width: pct(100) } }}>
      {row}
    </ContextMenu>
  );
}

function Title({ children }: { readonly children: string }) {
  return (
    <Text
      size={11}
      weight={600}
      tone="muted"
      style={{ layout: { padding: insets(14, 10, 4, 10) } }}
    >
      {children}
    </Text>
  );
}

const RULE_ICONS: Readonly<Record<string, string>> = {
  recent: 'clock',
  checklists: 'checklist',
  attachments: 'paperclip',
  pinned: 'pin',
  locked: 'lock',
};

/** The folders, the smart ones, the tags in the notes, and what was deleted. */
export function Places({
  session,
  here,
  onHere,
}: {
  readonly session: NotesSession;
  readonly here: boolean;
  readonly onHere: () => void;
}) {
  const t = useTranslation();
  const localize = useLocalize();
  const library = useLibrary(session);
  const { place } = useView(session);
  const { counts } = library.preferences;
  const row = (id: string, label: string, icon: string, menu: readonly MenuEntry[] = []) => (
    <Place
      key={id}
      id={id}
      label={label}
      icon={icon}
      here={here}
      picked={place === id}
      count={counts ? notesIn(library, id, session.now()).length : null}
      menu={menu}
      onOpen={() => {
        onHere();
        session.go(id);
      }}
    />
  );
  const folderMenu = (folder: string): readonly MenuEntry[] => [
    { label: t('Rename…'), onSelect: () => session.set({ dialog: { kind: 'rename', folder } }) },
    ...(folder === FIRST_FOLDER
      ? []
      : [
          {
            label: t('Delete Folder…'),
            destructive: true,
            onSelect: () => session.set({ dialog: { kind: 'remove-folder', folder } }),
          },
        ]),
  ];
  const own = library.folders.filter(({ rule }) => !rule);
  const smart = library.folders.filter(({ rule }) => rule);
  const tags = allTags(library);
  const deleted = notesIn(library, TRASH, session.now()).length > 0;
  return (
    <Box role="listbox" ariaLabel={t('Folders')} style={{ layout: { width: pct(100) } }}>
      <Title>{t('On This Computer')}</Title>
      {row(ALL, t('All Notes'), 'folder')}
      {own.map(({ id, name }) =>
        row(id, id === FIRST_FOLDER ? localize(name) : name, 'folder', folderMenu(id)),
      )}
      {(deleted || place === TRASH) &&
        row(TRASH, t('Recently Deleted'), 'trash', [
          {
            label: t('Empty…'),
            destructive: true,
            onSelect: () => session.set({ dialog: { kind: 'empty' } }),
          },
        ])}
      {smart.length > 0 && <Title>{t('Smart Folders')}</Title>}
      {smart.map(({ id, name, rule = '' }) =>
        row(id, localize(name), RULE_ICONS[rule] ?? 'tags', folderMenu(id)),
      )}
      {tags.length > 0 && <Title>{t('Tags')}</Title>}
      {tags.map((tag) => row(`tag:${tag}`, `#${tag}`, 'tags'))}
      <Title>{t('Synced Sources')}</Title>
      <Pressable
        role="button"
        ariaLabel={t('Sync Accounts (iCloud, Obsidian, ResoMD)')}
        onActivate={() => session.set({ dialog: { kind: 'sync' } })}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            width: pct(100),
            height: px(30),
            padding: insets(0, 10),
          },
          corners: corners(9, 'superellipse', 1.4),
          material: new SolidMaterial(CLEAR),
          states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
        }}
      >
        <KgxIcon name="cloud" size={16} strokeWidth={1.8} color={colorToken('accent')} />
        <Text size={13} weight={500} tone="primary" style={{ layout: { flexGrow: 1 } }}>
          {'iCloud · Obsidian · ResoMD'}
        </Text>
      </Pressable>
    </Box>
  );
}
