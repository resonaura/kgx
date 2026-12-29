/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { ActionMenu, Box, Input, KgxIcon, KgxPopover, Pressable, ScrollView, Text } from '@kgx/ui';
import { cursorPosition } from '../model/choice.js';
import { allLanguages, languageLabel } from '../model/detect.js';
import { documentStats } from '../model/outline.js';
import type { EditorSession } from '../session.js';
import { ACCENT, CLEAR } from '../surface/look.js';
import { useEditorState } from './parts.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';

function StatusChip({
  label,
  title,
  onClick,
  accented,
}: {
  readonly label: string;
  readonly title?: string;
  readonly onClick?: () => void;
  readonly accented?: boolean;
}) {
  const localize = useLocalize();
  return (
    <Pressable
      ariaLabel={localize(title) ?? localize(label)}
      title={localize(title) ?? localize(label)}
      disabled={!onClick}
      onActivate={onClick}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          height: px(20),
          padding: insets(0, 6),
          flexShrink: 0,
        },
        corners: corners(5, 'superellipse', 1.4),
        material: new SolidMaterial(CLEAR),
        states: onClick
          ? { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) } }
          : undefined,
      }}
    >
      <Text
        size={11}
        weight={accented ? 600 : 400}
        style={{
          typography: {
            tabularNums: true,
            color: colorToken(accented ? 'accent' : 'textSecondary'),
          },
        }}
      >
        {localize(label)}
      </Text>
    </Pressable>
  );
}

function LanguagePicker({ session }: { readonly session: EditorSession }) {
  const localize = useLocalize();
  const t = useTranslation();
  const tab = session.activeTab();
  const [open, setOpen] = React.useState(false);
  const [filter, setFilter] = React.useState('');
  const languages = React.useMemo(() => allLanguages(), []);
  const filtered = React.useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return languages.slice(0, 40);
    return languages
      .filter((l) => l.label.toLowerCase().includes(q) || l.id.toLowerCase().includes(q))
      .slice(0, 50);
  }, [languages, filter]);

  const currentLabel =
    tab.mode === 'rich'
      ? 'Rich Text'
      : tab.languageAuto && tab.language !== 'plaintext'
        ? t('{language} (Auto)', { language: localize(languageLabel(tab.language)) })
        : languageLabel(tab.language);

  return (
    <KgxPopover
      viewportLayer
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setFilter('');
      }}
      placement="top"
      align="end"
      trigger={
        <StatusChip
          label={localize(currentLabel)}
          title={t('Select syntax language or switch mode')}
          accented={tab.mode === 'code'}
          onClick={() => setOpen(!open)}
        />
      }
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(6),
            width: px(230),
            maxHeight: px(320),
            padding: insets(8),
          },
        }}
      >
        <Input
          autoFocus
          fullWidth
          clearable
          aria-label={t('Filter languages')}
          placeholder={t('Search language…')}
          value={filter}
          onChange={setFilter}
        />
        <ScrollView style={{ layout: { height: px(240), width: pct(100) } }}>
          <Box style={{ layout: { display: 'flex', direction: 'column', gap: px(2) } }}>
            {filter.trim() === '' && (
              <>
                <Pressable
                  onActivate={() => {
                    session.setLanguage('auto');
                    setOpen(false);
                  }}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      justifyContent: 'between',
                      padding: insets(5, 8),
                      width: pct(100),
                    },
                    corners: corners(6, 'superellipse', 1.4),
                    material: new SolidMaterial(
                      tab.languageAuto && tab.mode !== 'rich' ? colorToken('accent', 0.15) : CLEAR,
                    ),
                    states: {
                      hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) },
                    },
                  }}
                >
                  <Text size={12} weight={600} tone="primary">
                    {t('Auto-Detect Language')}
                  </Text>
                  {tab.languageAuto && tab.mode !== 'rich' && (
                    <KgxIcon name="check" size={12} color={ACCENT} />
                  )}
                </Pressable>
                <Pressable
                  onActivate={() => {
                    if (tab.mode !== 'rich') session.toggleRichPlain();
                    setOpen(false);
                  }}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      justifyContent: 'between',
                      padding: insets(5, 8),
                      width: pct(100),
                    },
                    corners: corners(6, 'superellipse', 1.4),
                    material: new SolidMaterial(
                      tab.mode === 'rich' ? colorToken('accent', 0.15) : CLEAR,
                    ),
                    states: {
                      hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) },
                    },
                  }}
                >
                  <Text size={12} tone="primary">
                    {t('Rich Text Document')}
                  </Text>
                  {tab.mode === 'rich' && <KgxIcon name="check" size={12} color={ACCENT} />}
                </Pressable>
              </>
            )}
            {filtered.map((lang) => {
              const selected = tab.mode !== 'rich' && !tab.languageAuto && tab.language === lang.id;
              return (
                <Pressable
                  key={lang.id}
                  onActivate={() => {
                    session.setLanguage(lang.id);
                    setOpen(false);
                  }}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      justifyContent: 'between',
                      padding: insets(4, 8),
                      width: pct(100),
                    },
                    corners: corners(6, 'superellipse', 1.4),
                    material: new SolidMaterial(selected ? colorToken('accent', 0.15) : CLEAR),
                    states: {
                      hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) },
                    },
                  }}
                >
                  <Text size={12} tone="primary">
                    {localize(lang.label)}
                  </Text>
                  {selected && <KgxIcon name="check" size={12} color={ACCENT} />}
                </Pressable>
              );
            })}
          </Box>
        </ScrollView>
      </Box>
    </KgxPopover>
  );
}

/** Crisp bottom status bar showing cursor position, word counts, language, indentation, EOL, and zoom. */
export function StatusBar({ session }: { readonly session: EditorSession }) {
  const localize = useLocalize();
  const t = useTranslation();
  const { preferences, zoom } = useEditorState(session);
  const tab = session.activeTab();
  const { draft } = React.useSyncExternalStore(
    tab.writer.subscribe,
    tab.writer.state,
    tab.writer.state,
  );
  const [indentOpen, setIndentOpen] = React.useState(false);

  if (!preferences.showStatusBar) return null;

  const pos = cursorPosition(draft);
  const stats = documentStats(draft.blocks);
  const indentLabel = tab.indent.useTabs
    ? t('Tabs: {count}', { count: tab.indent.width })
    : t('Spaces: {count}', { count: tab.indent.width });

  return (
    <Box
      role="status"
      dataKind="editor-status-bar"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'between',
          gap: px(8),
          height: px(26),
          padding: insets(0, 10),
          width: pct(100),
          flexShrink: 0,
        },
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.65)),
        border: {
          width: 0,
          style: 'solid',
          color: CLEAR,
          sides: { top: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      <Box
        style={{ layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(4) } }}
      >
        <StatusChip
          label={
            pos.selectedChars > 0
              ? t('Ln {line}, Col {column} ({count} selected)', {
                  line: pos.line,
                  column: pos.column,
                  count: pos.selectedChars,
                })
              : t('Ln {line}, Col {column}', { line: pos.line, column: pos.column })
          }
          title={t('Go to Line (⌘L)')}
          onClick={() => session.set({ dialog: { kind: 'goto' } })}
        />
        <StatusChip
          label={t('Words: {words} · Characters: {characters}', {
            words: stats.words,
            characters: stats.characters,
          })}
          title={t('Document Statistics')}
          onClick={() => session.set({ dialog: { kind: 'info' } })}
        />
      </Box>

      <Box
        style={{ layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(2) } }}
      >
        {tab.mode !== 'rich' && (
          <ActionMenu
            open={indentOpen}
            onOpenChange={setIndentOpen}
            aria-label={t('Indentation')}
            items={[
              {
                label: t('Indent Using Spaces: 2'),
                checked: !tab.indent.useTabs && tab.indent.width === 2,
                onSelect: () => session.setIndent({ useTabs: false, width: 2 }, false),
              },
              {
                label: t('Indent Using Spaces: 4'),
                checked: !tab.indent.useTabs && tab.indent.width === 4,
                onSelect: () => session.setIndent({ useTabs: false, width: 4 }, false),
              },
              {
                label: t('Indent Using Tabs: 4'),
                checked: tab.indent.useTabs && tab.indent.width === 4,
                onSelect: () => session.setIndent({ useTabs: true, width: 4 }, false),
              },
              'separator',
              {
                label: t('Convert Document to 2 Spaces'),
                onSelect: () => session.setIndent({ useTabs: false, width: 2 }, true),
              },
              {
                label: t('Convert Document to 4 Spaces'),
                onSelect: () => session.setIndent({ useTabs: false, width: 4 }, true),
              },
              {
                label: t('Convert Document to Tabs'),
                onSelect: () => session.setIndent({ useTabs: true, width: tab.indent.width }, true),
              },
            ]}
            trigger={
              <StatusChip
                label={localize(indentLabel)}
                title={t('Indentation settings')}
                onClick={() => setIndentOpen(!indentOpen)}
              />
            }
          />
        )}

        {tab.mode !== 'rich' && (
          <StatusChip
            label={tab.eol.toUpperCase()}
            title={t('Switch line ending (LF / CRLF)')}
            onClick={() => session.setEol(tab.eol === 'lf' ? 'crlf' : 'lf')}
          />
        )}

        {tab.mode !== 'rich' && tab.language === 'markdown' && tab.markdownView === 'split' && (
          <StatusChip
            label={preferences.syncScroll ? t('Scroll Sync') : t('Sync Off')}
            title={t('Toggle bidirectional Markdown scroll synchronization')}
            accented={preferences.syncScroll}
            onClick={() => session.prefer({ syncScroll: !preferences.syncScroll })}
          />
        )}

        {preferences.autoSave && tab.path && (
          <StatusChip
            label={tab.dirty ? t('Saving…') : t('Auto-Saved')}
            title={t('Auto-save is enabled (click to turn off)')}
            accented={!tab.dirty}
            onClick={() => session.prefer({ autoSave: false })}
          />
        )}

        <LanguagePicker session={session} />

        {zoom !== 1 && (
          <StatusChip
            label={`${Math.round(zoom * 100)}%`}
            title={t('Reset zoom (⌘0)')}
            onClick={() => session.zoom(0)}
          />
        )}
      </Box>
    </Box>
  );
}
