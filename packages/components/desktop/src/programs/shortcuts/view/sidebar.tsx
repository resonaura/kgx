/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, ContextMenu, KgxIcon, Pressable, Row, ScrollView, SearchField, Text } from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation, type Message } from '../../../locale/i18n.js';
import { GLYPHS, type Glyph } from '../glyphs.js';
import { placeOf, shownIn, type Place } from '../library/change.js';
import type { ShortcutsSession } from '../session.js';
import { useLibrary, useLook } from './parts.js';

const PLACES: readonly (readonly [Place, Message, Glyph])[] = [
  ['all', 'All Shortcuts', 'spark'],
  ['share', 'Share Sheet', 'share'],
  ['quick', 'Quick Actions', 'bolt'],
  ['menu', 'Menu Bar', 'menu'],
];

function Line({
  name,
  glyph,
  count,
  on,
  action,
}: {
  readonly name: string;
  readonly glyph: Glyph;
  readonly count?: number;
  readonly on: boolean;
  readonly action: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={count === undefined ? name : `${name}, ${count}`}
      ariaSelected={on}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(9),
          width: pct(100),
          height: px(30),
          padding: insets(0, 9),
        },
        corners: corners(9, 'superellipse', 1.4),
        material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
        states: on
          ? {}
          : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
      }}
    >
      <KgxIcon icon={GLYPHS[glyph]} size={17} color={colorToken('accent')} />
      <Text
        size={13}
        weight={500}
        style={{
          layout: { flexGrow: 1, width: px(0) },
          typography: { truncate: true, align: 'left' },
        }}
      >
        {name}
      </Text>
      {count !== undefined && (
        <Text size={12} tone="muted" style={{ typography: { tabularNums: true } }}>
          {String(count)}
        </Text>
      )}
    </Pressable>
  );
}

function Head({ children }: { readonly children: string }): React.ReactElement {
  return (
    <Row align="center" style={{ layout: { padding: insets(14, 6, 4, 9) } }}>
      <Text size={11} weight={600} tone="muted">
        {children}
      </Text>
    </Row>
  );
}

export function ShortcutsSidebar({
  session,
}: {
  readonly session: ShortcutsSession;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const library = useLibrary(session);
  const { place, query, searching } = useLook(session);
  const on = (one: Place): boolean => place === one && query === '';
  return (
    <Box
      style={{
        layout: { display: 'flex', direction: 'column', height: pct(100), minHeight: px(0) },
      }}
    >
      <Box style={{ layout: { padding: insets(2, 10, 6, 10), flexShrink: 0 } }}>
        <SearchField
          key={searching}
          autoFocus={searching > 0}
          aria-label={t('Search')}
          placeholder={t('Search')}
          value={query}
          onChange={(next) => session.set({ query: next, open: null })}
        />
      </Box>
      <ScrollView
        style={{ layout: { flexGrow: 1, minHeight: px(0), padding: insets(0, 10, 12, 10) } }}
      >
        {PLACES.map(([id, name, glyph]) => (
          <Line
            key={id}
            name={t(name)}
            glyph={glyph}
            count={shownIn(library, id, '').length}
            on={on(id)}
            action={() => session.go(id)}
          />
        ))}
        <Head>{t('Automations')}</Head>
        <Line
          name={t('Automations')}
          glyph="clock"
          count={library.automations.length}
          on={on('automations')}
          action={() => session.go('automations')}
        />
        <Line
          name={t('Run History')}
          glyph="list"
          on={on('runs')}
          action={() => session.go('runs')}
        />
        <Head>{t('Folders')}</Head>
        {library.folders.map(({ id, name }) => (
          <ContextMenu
            key={id}
            aria-label={name}
            style={{ layout: { width: pct(100) } }}
            items={localizeMenu(
              [
                {
                  label: 'Rename…',
                  onSelect: () => session.set({ dialog: { kind: 'folder', folder: id } }),
                },
                {
                  label: 'Delete Folder…',
                  destructive: true,
                  onSelect: () => session.set({ dialog: { kind: 'remove-folder', folder: id } }),
                },
              ],
              localize,
            )}
          >
            <Line
              name={name}
              glyph="folder"
              count={shownIn(library, placeOf(id), '').length}
              on={on(placeOf(id))}
              action={() => session.go(placeOf(id))}
            />
          </ContextMenu>
        ))}
        <Line
          name={t('New Folder…')}
          glyph="folder"
          on={false}
          action={() => session.set({ dialog: { kind: 'folder', folder: null } })}
        />
        <Head>{t('Discover')}</Head>
        <Line
          name={t('Gallery')}
          glyph="star"
          on={on('gallery')}
          action={() => session.go('gallery')}
        />
      </ScrollView>
    </Box>
  );
}
