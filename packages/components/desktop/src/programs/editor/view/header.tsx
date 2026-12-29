/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  KgxIcon,
  Pressable,
  Text,
  WindowControls,
  type WindowControlsProps,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { languageLabel } from '../model/detect.js';
import type { MarkdownView } from '../model/types.js';
import { TEMPLATES } from '../samples.js';
import type { EditorSession, EditorTab } from '../session.js';
import { CLEAR } from '../surface/look.js';
import { HEADER, MenuTool, Tool, Tools, useEditorState } from './parts.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';
import { shownName } from '../untitled.js';

const space = <Box style={{ layout: { flexGrow: 1, minWidth: px(6) } }} />;

function modeBadgeLabel(
  tab: EditorTab,
  t: ReturnType<typeof useTranslation>,
  localize: (text: string) => string,
): string {
  if (tab.mode === 'rich') {
    const map: Readonly<Record<string, string>> = {
      docx: 'DOCX',
      doc: 'DOC',
      odt: 'ODT',
      rtf: t('Rich Text'),
      html: t('HTML · Rich'),
    };
    return map[tab.format] ?? t('Rich Text');
  }
  const label = localize(languageLabel(tab.language));
  return tab.languageAuto && tab.language !== 'plaintext' ? t('{label} · Auto', { label }) : label;
}

function MarkdownModeSwitch({
  value,
  onChange,
}: {
  readonly value: MarkdownView;
  readonly onChange: (next: MarkdownView) => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const options: readonly (readonly [MarkdownView, string, string])[] = [
    ['edit', 'Edit', 'Meta+1'],
    ['split', 'Split', 'Meta+2'],
    ['preview', 'Preview', 'Meta+3'],
  ];
  return (
    <Tools>
      {options.map(([id, label, keys]) => (
        <Tool
          key={id}
          label={t('Markdown: {name}', { name: localize(label) })}
          keys={keys}
          on={value === id}
          width={44}
          action={() => onChange(id)}
        >
          <Text
            size={11.5}
            weight={value === id ? 600 : 500}
            tone={value === id ? 'primary' : 'secondary'}
          >
            {localize(label)}
          </Text>
        </Tool>
      ))}
    </Tools>
  );
}

/** Unified 52px Liquid Glass header bar with document controls, title, mode badge, and tools. */
export function EditorHeader({
  session,
  controls,
  narrow = false,
}: {
  readonly session: EditorSession;
  /** Without the kind of the document, which the bar below tells too: its name needs the space. */
  readonly narrow?: boolean;
  readonly controls?: WindowControlsProps;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const state = useEditorState(session);
  const tab = session.activeTab();
  const { preferences } = state;
  const rich = tab.mode === 'rich';
  const isMarkdown = !rich && tab.language === 'markdown';

  const exportItems = [
    { label: t('Rich Text Format (.rtf)'), onSelect: () => void session.exportActive('rtf') },
    { label: t('Word Document (.docx)'), onSelect: () => void session.exportActive('docx') },
    { label: t('OpenDocument Text (.odt)'), onSelect: () => void session.exportActive('odt') },
    { label: t('HTML Web Page (.html)'), onSelect: () => void session.exportActive('html') },
    { label: t('Markdown (.md)'), onSelect: () => void session.exportActive('md') },
    { label: t('Plain Text (.txt)'), onSelect: () => void session.exportActive('txt') },
  ];

  return (
    <Box
      dataKind="editor-header"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(8),
          height: px(HEADER),
          padding: insets(0, 12, 0, preferences.showSidebar ? 12 : WINDOW_LIGHTS_INSET),
          flexShrink: 0,
          width: pct(100),
        },
        border: {
          width: 0,
          style: 'solid',
          color: CLEAR,
          sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      {!preferences.showSidebar && controls && <WindowControls {...controls} />}

      <Tools>
        {!preferences.showSidebar && (
          <Tool
            label={t('Show Sidebar')}
            icon="panel-left"
            keys="Alt+Meta+S"
            action={() => session.prefer({ showSidebar: true })}
          />
        )}
        <MenuTool
          label={t('New Document')}
          icon="compose"
          items={[
            { label: t('New Rich Document'), onSelect: () => session.newDocument('rich') },
            { label: t('New Plain / Code File'), onSelect: () => session.newDocument('plain') },
            'separator',
            ...TEMPLATES.map((tpl) => ({
              label: localize(tpl.label),
              onSelect: () => session.newDocument(undefined, tpl.id),
            })),
          ]}
        />
        <Tool label={t('Open')} icon="folder" keys="Meta+O" action={() => session.askToOpen()} />
        <Tool
          label={t('Save')}
          icon="save"
          keys="Meta+S"
          action={() => void session.saveActive()}
        />
      </Tools>

      {space}

      {/* Centered document title + dirty dot + clickable Rich/Code mode badge */}
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            minWidth: px(0),
            flexShrink: 1,
          },
        }}
      >
        <Pressable
          ariaLabel={t('Rename document')}
          title={t('Click to rename')}
          onActivate={() => session.set({ dialog: { kind: 'rename', tabId: tab.id } })}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(5),
              padding: insets(3, 7),
              minWidth: px(0),
            },
            corners: corners(6, 'superellipse', 1.4),
            material: new SolidMaterial(CLEAR),
            states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
          }}
        >
          <Text size={13.5} weight={600} tone="primary" style={{ typography: { truncate: true } }}>
            {shownName(tab, t)}
          </Text>
          {tab.dirty && (
            <Box
              ariaLabel={t('Unsaved changes')}
              style={{
                layout: { width: px(6), height: px(6), flexShrink: 0 },
                corners: corners(3, 'round'),
                material: new SolidMaterial(colorToken('accent')),
              }}
            />
          )}
        </Pressable>

        {!narrow && (
          <Pressable
            ariaLabel={rich ? t('Switch to Plain or Code mode') : t('Switch to Rich Text mode')}
            title={
              rich
                ? t('Rich Text — click to convert to Plain/Code (⇧⌘T)')
                : t('Code/Plain — click to convert to Rich Text (⇧⌘T)')
            }
            onActivate={() => session.toggleRichPlain()}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                padding: insets(2, 8),
                flexShrink: 0,
              },
              corners: corners(10, 'round'),
              material: new SolidMaterial(colorToken('accent', 0.14)),
              states: { hover: { material: new SolidMaterial(colorToken('accent', 0.24)) } },
            }}
          >
            <Text size={11} weight={600} style={{ typography: { color: colorToken('accent') } }}>
              {modeBadgeLabel(tab, t, localize)}
            </Text>
          </Pressable>
        )}
      </Box>

      {space}

      {/* Contextual mode tools */}
      {isMarkdown && (
        <>
          <MarkdownModeSwitch
            value={tab.markdownView}
            onChange={(next) => session.setMarkdownView(next)}
          />
          <Tools>
            <Tool
              label={preferences.showFormatBar ? t('Hide Format Bar') : t('Show Format Bar')}
              on={preferences.showFormatBar}
              width={34}
              action={() => session.prefer({ showFormatBar: !preferences.showFormatBar })}
            >
              <Text size={12.5} weight={600} tone="primary">
                {'Aa'}
              </Text>
            </Tool>
          </Tools>
        </>
      )}

      {rich && (
        <Tools>
          <Tool
            label={preferences.showFormatBar ? t('Hide Format Bar') : t('Show Format Bar')}
            on={preferences.showFormatBar}
            width={34}
            action={() => session.prefer({ showFormatBar: !preferences.showFormatBar })}
          >
            <Text size={12.5} weight={600} tone="primary">
              {'Aa'}
            </Text>
          </Tool>
          <Tool
            label={preferences.wrapToPage ? t('Wrap to Window') : t('Wrap to Page')}
            icon="book-open"
            on={preferences.wrapToPage}
            keys="Meta+Shift+W"
            action={() => session.prefer({ wrapToPage: !preferences.wrapToPage })}
          />
          <Tool
            label={preferences.showRuler ? t('Hide Ruler') : t('Show Ruler')}
            icon="sliders"
            on={preferences.showRuler}
            keys="Meta+R"
            action={() => session.prefer({ showRuler: !preferences.showRuler })}
          />
        </Tools>
      )}

      <Tools>
        <Tool
          label={t('Find and Replace')}
          icon="search"
          keys="Meta+F"
          on={state.find !== null}
          action={() => (state.find ? session.closeFind() : session.openFind(false))}
        />
        <MenuTool
          label={t('Document Actions')}
          icon="more-horizontal"
          items={[
            {
              label: rich ? t('Make Plain Text') : t('Make Rich Text'),
              shortcut: '⇧⌘T',
              onSelect: () => session.toggleRichPlain(),
            },
            'separator',
            ...(session.picksInside
              ? [
                  {
                    label: t('Import from Computer…'),
                    onSelect: () => void session.openFromHost(),
                  },
                ]
              : []),
            { label: t('Save As…'), shortcut: '⇧⌘S', onSelect: () => session.askToSaveAs() },
            { label: t('Export As'), submenu: exportItems },
            ...(session.host.print
              ? [{ label: t('Print…'), shortcut: '⌘P', onSelect: () => session.printActive() }]
              : []),
            'separator',
            {
              label: t('Document Info…'),
              onSelect: () => session.set({ dialog: { kind: 'info' } }),
            },
            {
              label: t('Editor Settings…'),
              shortcut: '⌘,',
              onSelect: () => session.set({ dialog: { kind: 'settings' } }),
            },
          ]}
        />
      </Tools>
    </Box>
  );
}

/** Multi-document tab bar shown when more than one document is open. */
export function TabStrip({ session }: { readonly session: EditorSession }) {
  const t = useTranslation();
  const { tabs, activeId } = useEditorState(session);
  if (tabs.length <= 1) return null;

  return (
    <Box
      role="tablist"
      ariaLabel={t('Open documents')}
      dataKind="editor-tabs"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(4),
          padding: insets(4, 10),
          width: pct(100),
          flexShrink: 0,
          overflowX: 'auto',
        },
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.65)),
        border: {
          width: 0,
          style: 'solid',
          color: CLEAR,
          sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <Box
            key={tab.id}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(4),
                padding: insets(3, 6, 3, 10),
                flexShrink: 0,
                maxWidth: px(200),
              },
              corners: corners(7, 'superellipse', 1.4),
              material: new SolidMaterial(
                active ? colorToken('surface') : colorToken('textPrimary', 0.04),
              ),
              border: {
                width: 1,
                style: 'solid',
                color: active ? colorToken('border') : CLEAR,
              },
            }}
          >
            <Pressable
              role="tab"
              ariaSelected={active}
              onActivate={() => session.selectTab(tab.id)}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(5),
                  minWidth: px(0),
                  padding: insets(0),
                },
                material: new SolidMaterial(CLEAR),
              }}
            >
              <Text
                size={12}
                weight={active ? 600 : 400}
                tone={active ? 'primary' : 'secondary'}
                style={{ typography: { truncate: true } }}
              >
                {shownName(tab, t)}
              </Text>
              {tab.dirty && (
                <Box
                  style={{
                    layout: { width: px(5), height: px(5), flexShrink: 0 },
                    corners: corners(3, 'round'),
                    material: new SolidMaterial(colorToken('accent')),
                  }}
                />
              )}
            </Pressable>
            <Pressable
              ariaLabel={t('Close {name}', { name: shownName(tab, t) })}
              onActivate={() => session.closeTab(tab.id)}
              style={{
                layout: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: px(16),
                  height: px(16),
                  padding: insets(0),
                },
                corners: corners(8, 'round'),
                material: new SolidMaterial(CLEAR),
                states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.12)) } },
              }}
            >
              <KgxIcon name="close" size={11} strokeWidth={2} color={colorToken('textMuted')} />
            </Pressable>
          </Box>
        );
      })}
      <Pressable
        ariaLabel={t('New tab')}
        title={t('New tab')}
        onActivate={() => session.newDocument()}
        style={{
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(24),
            height: px(24),
            padding: insets(0),
            flexShrink: 0,
          },
          corners: corners(6, 'superellipse', 1.4),
          material: new SolidMaterial(CLEAR),
          states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) } },
        }}
      >
        <KgxIcon name="plus" size={13} strokeWidth={2} color={colorToken('textSecondary')} />
      </Pressable>
    </Box>
  );
}
