/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  Button,
  KgxIcon,
  Pressable,
  Row,
  SidebarLayout,
  Stack,
  Text,
  TextInput,
  WindowControls,
  WINDOW_HEADER_HEIGHT,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { FontsSpecimenGrid, FontsSpecimenList } from './cards.js';
import type { FontsSection, FontsSession } from './session.js';
import type { FontFamilyRecord } from './types.js';
import { EmojiStudioView, FontDetailView, GoogleCatalogView } from './views.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';

const SIDEBAR = 216;

const COLLECTIONS = [
  { id: 'category:sans', label: 'Sans Serif', icon: 'file' },
  { id: 'category:serif', label: 'Serif', icon: 'book-open' },
  { id: 'category:mono', label: 'Monospace', icon: 'terminal' },
  { id: 'category:display', label: 'Display', icon: 'sparkles' },
  { id: 'category:rounded', label: 'Rounded', icon: 'circle' },
  { id: 'category:handwriting', label: 'Handwriting', icon: 'pencil' },
] as const;

const SCRIPTS = [
  'Latin',
  'Cyrillic',
  'Greek',
  'Arabic',
  'Hebrew',
  'Devanagari',
  'Thai',
  'Japanese',
  'Korean',
  'Chinese',
] as const;

function filterFamilies(
  families: readonly FontFamilyRecord[],
  section: FontsSection,
  query: string,
): readonly FontFamilyRecord[] {
  const needle = query.trim().toLowerCase();
  return families.filter((font) => {
    if (section === 'user' && font.source === 'system') return false;
    if (section === 'system' && font.source !== 'system') return false;
    if (section.startsWith('category:') && font.category !== section.slice('category:'.length)) {
      return false;
    }
    if (section.startsWith('script:')) {
      const target = section.slice('script:'.length).toLowerCase();
      if (!font.scripts.some((s) => s.toLowerCase().includes(target))) return false;
    }
    if (!needle) return true;
    return `${font.family} ${font.designer} ${font.category} ${font.scripts.join(' ')}`
      .toLowerCase()
      .includes(needle);
  });
}

function sectionTitleOf(section: FontsSection): string {
  if (section === 'all') return 'All Fonts';
  if (section === 'user') return 'My Fonts';
  if (section === 'system') return 'System Fonts';
  if (section === 'emoji') return 'Emoji Studio';
  if (section === 'google') return 'Google Fonts';
  if (section.startsWith('category:')) {
    return COLLECTIONS.find((c) => c.id === section)?.label ?? section.slice('category:'.length);
  }
  if (section.startsWith('script:')) return section.slice('script:'.length);
  return 'Fonts';
}

/** Apple Font Book–inspired Fonts manager for YuzuOS (Web + Linux). */
export function FontsApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: FontsSession;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { controls } = window;
  useBackdrop(window, SIDEBAR);

  const data = React.useSyncExternalStore(
    session.host.subscribe,
    session.host.state,
    session.host.state,
  );
  const view = React.useSyncExternalStore(
    session.view.subscribe,
    session.view.state,
    session.view.state,
  );

  const selectedFont =
    view.selectedId !== null ? (data.families.find((f) => f.id === view.selectedId) ?? null) : null;

  const visible = React.useMemo(
    () => filterFamilies(data.families, view.section, view.query),
    [data.families, view.section, view.query],
  );

  const gridColumns = window.width < 680 ? 2 : window.width < 940 ? 3 : 4;

  const sidebarSections = React.useMemo(
    () => [
      {
        title: t('Library'),
        items: [
          {
            id: 'all',
            label: t('All Fonts'),
            icon: 'layout-grid' as const,
            badge: data.families.length,
          },
          {
            id: 'user',
            label: t('My Fonts'),
            icon: 'user' as const,
            badge: data.families.filter((f) => f.source !== 'system').length,
          },
          { id: 'system', label: t('System'), icon: 'monitor' as const },
          { id: 'emoji', label: t('Emoji'), icon: 'sparkles' as const },
          { id: 'google', label: t('Google Fonts'), icon: 'globe' as const },
        ],
      },
      {
        title: t('Collections'),
        items: COLLECTIONS.map((c) => ({ ...c, label: localize(c.label) })),
      },
      {
        title: t('Languages'),
        items: SCRIPTS.map((script) => ({
          id: `script:${script}`,
          label: localize(script),
          icon: 'globe' as const,
        })),
      },
    ],
    [data.families, t, localize],
  );

  return (
    <SidebarLayout
      style={BARE}
      sidebar={{
        width: SIDEBAR,
        backdrop: window.backdrop !== undefined,
        header: controls ? <WindowControls {...controls} /> : <Box />,
        sections: sidebarSections,
        selection: view.section,
        onSelectionChange: (next) => session.setSection(next as FontsSection),
      }}
      toolbar={(trigger) => (
        <Row
          align="center"
          justify="between"
          gapPx={10}
          style={{
            layout: {
              height: px(WINDOW_HEADER_HEIGHT),
              padding: insets(0, 14, 0, WINDOW_LIGHTS_INSET),
              flexShrink: 0,
              width: pct(100),
            },
          }}
        >
          <Row align="center" gapPx={8} style={{ layout: { minWidth: px(0) } }}>
            {trigger && controls && <WindowControls {...controls} />}
            {trigger}
            {selectedFont && (
              <Button
                size="sm"
                variant="glass"
                icon={<KgxIcon name="chevron-left" size={14} />}
                aria-label={t('Back to fonts')}
                onPress={() => session.select(null)}
              />
            )}
            <Text size={15} weight={600} tone="primary" style={{ typography: { truncate: true } }}>
              {selectedFont ? selectedFont.family : localize(sectionTitleOf(view.section))}
            </Text>
          </Row>

          <Row align="center" gapPx={8}>
            {!selectedFont && view.section !== 'emoji' && view.section !== 'google' && (
              <Row
                align="center"
                gapPx={2}
                style={{
                  layout: { padding: insets(2) },
                  corners: corners(9, 'round'),
                  material: new SolidMaterial(colorToken('segmentTrack')),
                }}
              >
                {(['grid', 'list'] as const).map((mode) => (
                  <Pressable
                    key={mode}
                    ariaLabel={mode === 'grid' ? t('Grid view') : t('List view')}
                    ariaPressed={view.layout === mode}
                    onActivate={() => session.setLayout(mode)}
                    style={{
                      layout: {
                        width: px(28),
                        height: px(24),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: insets(0),
                      },
                      corners: corners(7, 'round'),
                      material: new SolidMaterial(
                        view.layout === mode ? colorToken('segmentThumb') : transparentColor,
                      ),
                    }}
                  >
                    <KgxIcon
                      name={mode === 'grid' ? 'layout-grid' : 'list'}
                      size={13}
                      color={
                        view.layout === mode
                          ? colorToken('textPrimary')
                          : colorToken('textSecondary')
                      }
                    />
                  </Pressable>
                ))}
              </Row>
            )}

            <Button
              size="sm"
              variant="glass"
              icon={<KgxIcon name="plus" size={14} />}
              onPress={() => void session.installFromPicker(view.section === 'emoji')}
            >
              {t('Install')}
            </Button>

            {!selectedFont && view.section !== 'emoji' && (
              <Box
                style={{
                  layout: {
                    width: px(168),
                    height: px(28),
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    gap: px(6),
                    padding: insets(0, 9),
                  },
                  corners: corners(9, 'round'),
                  material: new SolidMaterial(colorToken('controlFill')),
                  border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
                }}
              >
                <KgxIcon name="search" size={13} color={colorToken('textMuted')} />
                <TextInput
                  ariaLabel={t('Search fonts')}
                  placeholder={t('Search')}
                  value={view.query}
                  onChange={(next) => session.setQuery(next)}
                  style={{
                    layout: { flexGrow: 1, minWidth: px(0), height: px(24), padding: insets(0) },
                    material: new SolidMaterial(transparentColor),
                    border: { width: 0, style: 'none', color: transparentColor },
                    typography: { size: 12.5 },
                  }}
                />
              </Box>
            )}
          </Row>
        </Row>
      )}
    >
      <Box
        style={{
          layout: {
            flexGrow: 1,
            minHeight: px(0),
            overflow: 'auto',
            width: pct(100),
          },
        }}
      >
        {/* Status / toast banner */}
        {view.notice && (
          <Row
            align="center"
            justify="between"
            gapPx={8}
            style={{
              layout: { margin: insets(4, 22, 10, 22), padding: insets(8, 12) },
              corners: corners(10, 'round'),
              material: new SolidMaterial(colorToken('selectionHighlight')),
            }}
          >
            <Text size={12.5} tone="primary">
              {phraseWords(view.notice, t)}
            </Text>
            <Pressable ariaLabel={t('Dismiss notice')} onActivate={() => session.notify(null)}>
              <KgxIcon name="close" size={13} color={colorToken('textSecondary')} />
            </Pressable>
          </Row>
        )}

        {selectedFont ? (
          <FontDetailView
            font={selectedFont}
            roles={data.roles}
            session={session}
            detailTab={view.detailTab}
            specimenSize={view.specimenSize}
            sampleText={view.sampleText}
          />
        ) : view.section === 'emoji' ? (
          <EmojiStudioView families={data.families} roles={data.roles} session={session} />
        ) : view.section === 'google' ? (
          <GoogleCatalogView
            installed={data.families}
            query={view.query}
            busy={data.busy}
            session={session}
          />
        ) : (
          <Stack gapPx={14} style={{ layout: { width: pct(100), padding: insets(6, 22, 24, 22) } }}>
            {/* System Defaults quick bar */}
            <Row
              align="center"
              justify="between"
              gapPx={10}
              wrap
              style={{
                layout: { padding: insets(10, 14) },
                corners: corners(14, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('surfaceSecondary')),
                border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
              }}
            >
              <Row align="center" gapPx={16} wrap>
                <Row align="center" gapPx={6}>
                  <Text size={11.5} tone="muted">
                    {'UI'}
                  </Text>
                  <Text size={12.5} weight={600} fontFamilyName={data.roles.ui}>
                    {data.roles.ui}
                  </Text>
                </Row>
                <Row align="center" gapPx={6}>
                  <Text size={11.5} tone="muted">
                    {t('Mono')}
                  </Text>
                  <Text size={12.5} weight={600} fontFamilyName={data.roles.mono}>
                    {data.roles.mono}
                  </Text>
                </Row>
                <Row align="center" gapPx={6}>
                  <Text size={11.5} tone="muted">
                    {t('Emoji')}
                  </Text>
                  <Text size={12.5} weight={600}>
                    {data.roles.emoji}
                  </Text>
                  <Text fontFamily="emoji" size={14} style={{ typography: { lineHeight: 1 } }}>
                    🥳🔥🇺🇦
                  </Text>
                </Row>
              </Row>
              <Text size={11.5} tone="muted">
                {visible.length === 1
                  ? t('1 family')
                  : t('{count} families', { count: visible.length })}
              </Text>
            </Row>

            {visible.length === 0 ? (
              <Stack
                align="center"
                justify="center"
                gapPx={8}
                style={{ layout: { padding: insets(56, 20), width: pct(100) } }}
              >
                <KgxIcon name="search" size={26} color={colorToken('textMuted')} />
                <Text size={14} weight={600}>
                  {t('No fonts found')}
                </Text>
                <Text size={12.5} tone="muted">
                  {t('Install a .ttf, .otf, .ttc or .woff2 file, or browse Google Fonts.')}
                </Text>
              </Stack>
            ) : view.layout === 'grid' ? (
              <FontsSpecimenGrid
                families={visible}
                roles={data.roles}
                columns={gridColumns}
                onSelect={(id) => session.select(id)}
              />
            ) : (
              <FontsSpecimenList families={visible} onSelect={(id) => session.select(id)} />
            )}
          </Stack>
        )}
      </Box>
    </SidebarLayout>
  );
}
