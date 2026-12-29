/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { ActionMenu, Box, KgxIcon, Text } from '@kgx/ui';
import { indexOf } from '../model/choice.js';
import {
  insertMarkdownBlockAfter,
  insertMarkdownLink,
  toggleMarkdownPrefix,
  wrapMarkdownSelection,
} from '../markdown/patch.js';
import type { AlertKind } from '../markdown/types.js';
import type { EditorSession } from '../session.js';
import { CLEAR } from '../surface/look.js';
import { useEditorState } from './parts.js';
import { FormatButton } from './ruler.js';
import { useTranslation } from '../../../locale/i18n.js';

const Divider = () => (
  <Box
    ariaHidden
    style={{
      layout: { width: px(1), height: px(16), margin: insets(0, 3), flexShrink: 0 },
      material: new SolidMaterial(colorToken('borderSubtle')),
    }}
  />
);

/** Markdown formatting ribbon active when editing Markdown files (source & live preview). */
export function MarkdownFormatBar({ session }: { readonly session: EditorSession }) {
  const t = useTranslation();
  const { preferences } = useEditorState(session);
  const tab = session.activeTab();
  const [headingOpen, setHeadingOpen] = React.useState(false);
  const [listOpen, setListOpen] = React.useState(false);
  const [calloutOpen, setCalloutOpen] = React.useState(false);

  const insertBlock = (lines: readonly string[]): void => {
    session.act((draft) => {
      const lineNo = Math.max(1, indexOf(draft.blocks, draft.choice.head.block) + 1);
      return insertMarkdownBlockAfter(draft, lineNo, lines).draft;
    });
  };

  const insertAlert = (kind: AlertKind): void => {
    insertBlock([`> [!${kind.toUpperCase()}]`, '> Write details…']);
  };

  return (
    <Box
      role="toolbar"
      ariaLabel={t('Markdown Formatting')}
      dataKind="editor-markdown-bar"
      motion={{
        initial: { opacity: 0.85, y: -4 },
        animate: { opacity: 1, y: 0 },
        durationMs: 140,
        ease: 'easeOut',
      }}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(2),
          wrap: 'wrap',
          padding: insets(5, 12),
          width: pct(100),
          flexShrink: 0,
        },
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.5)),
        border: {
          width: 0,
          style: 'solid',
          color: CLEAR,
          sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      <ActionMenu
        open={headingOpen}
        onOpenChange={setHeadingOpen}
        aria-label={t('Heading Level')}
        items={(
          [
            ['# ', 'Heading 1'],
            ['## ', 'Heading 2'],
            ['### ', 'Heading 3'],
            ['#### ', 'Heading 4'],
          ] as const
        ).map(([prefix, label]) => ({
          label: t(label),
          onSelect: () => session.act((d) => toggleMarkdownPrefix(d, prefix)),
        }))}
        trigger={
          <FormatButton
            label={t('Heading')}
            onClick={() => setHeadingOpen(!headingOpen)}
            width={50}
          >
            <Text size={12} weight={600} tone="primary">
              H
            </Text>
            <KgxIcon name="chevron-down" size={11} color={colorToken('textMuted')} />
          </FormatButton>
        }
      />

      <Divider />

      <FormatButton
        label={t('Bold (⌘B)')}
        onClick={() => session.act((d) => wrapMarkdownSelection(d, '**'))}
      >
        <Text size={13} weight={700} tone="primary">
          B
        </Text>
      </FormatButton>
      <FormatButton
        label={t('Italic (⌘I)')}
        onClick={() => session.act((d) => wrapMarkdownSelection(d, '*'))}
      >
        <Text size={13} style={{ typography: { italic: true, color: colorToken('textPrimary') } }}>
          I
        </Text>
      </FormatButton>
      <FormatButton
        label={t('Strikethrough (⇧⌘X)')}
        onClick={() => session.act((d) => wrapMarkdownSelection(d, '~~'))}
      >
        <Text
          size={13}
          style={{ typography: { decoration: 'line-through', color: colorToken('textPrimary') } }}
        >
          S
        </Text>
      </FormatButton>
      <FormatButton
        label={t('Inline Code (⌘E)')}
        onClick={() => session.act((d) => wrapMarkdownSelection(d, '`'))}
      >
        <Text mono size={11.5} tone="primary">
          {'</>'}
        </Text>
      </FormatButton>
      <FormatButton
        label={t('Highlight (⇧⌘E)')}
        onClick={() => session.act((d) => wrapMarkdownSelection(d, '=='))}
      >
        <KgxIcon name="highlighter" size={13.5} />
      </FormatButton>

      <Divider />

      <ActionMenu
        open={listOpen}
        onOpenChange={setListOpen}
        aria-label={t('Markdown Lists')}
        items={[
          {
            label: t('• Bulleted List'),
            onSelect: () => session.act((d) => toggleMarkdownPrefix(d, '- ')),
          },
          {
            label: t('1. Numbered List'),
            onSelect: () => session.act((d) => toggleMarkdownPrefix(d, '1. ')),
          },
          {
            label: t('☑ Task Checklist'),
            onSelect: () => session.act((d) => toggleMarkdownPrefix(d, '- [ ] ')),
          },
          'separator',
          {
            label: t('Blockquote'),
            onSelect: () => session.act((d) => toggleMarkdownPrefix(d, '> ')),
          },
        ]}
        trigger={
          <FormatButton label={t('Lists & Quote')} onClick={() => setListOpen(!listOpen)}>
            <KgxIcon name="list" size={14} />
          </FormatButton>
        }
      />

      <ActionMenu
        open={calloutOpen}
        onOpenChange={setCalloutOpen}
        aria-label={t('Insert GitHub Alert Callout')}
        items={(
          [
            ['note', 'Note Callout'],
            ['tip', 'Tip Callout'],
            ['important', 'Important Callout'],
            ['warning', 'Warning Callout'],
            ['caution', 'Caution Callout'],
          ] as const
        ).map(([kind, label]) => ({
          label: t(label),
          onSelect: () => insertAlert(kind),
        }))}
        trigger={
          <FormatButton
            label={t('Insert Callout Alert')}
            onClick={() => setCalloutOpen(!calloutOpen)}
          >
            <KgxIcon name="info" size={14} />
          </FormatButton>
        }
      />

      <Divider />

      <FormatButton
        label={t('Insert Link (⌘K)')}
        onClick={() => session.act((d) => insertMarkdownLink(d))}
      >
        <KgxIcon name="link" size={14} />
      </FormatButton>
      <FormatButton
        label={t('Insert Image')}
        onClick={() => insertBlock(['![Image description](https://example.com/image.png)'])}
      >
        <KgxIcon name="image" size={14} />
      </FormatButton>
      <FormatButton
        label={t('Insert Code Block')}
        onClick={() => insertBlock(['```ts', '// code', '```'])}
      >
        <KgxIcon name="terminal" size={14} />
      </FormatButton>
      <FormatButton
        label={t('Insert Table')}
        onClick={() =>
          insertBlock(['| Column 1 | Column 2 | Column 3 |', '| --- | --- | --- |', '| | | |'])
        }
      >
        <KgxIcon name="table" size={14} />
      </FormatButton>
      <FormatButton
        label={t('Insert Flowchart Diagram')}
        onClick={() =>
          insertBlock([
            '```mermaid',
            'flowchart LR',
            '  A["Input"] --> B["Process"] --> C["Output"]',
            '```',
          ])
        }
      >
        <KgxIcon name="sparkles" size={14} />
      </FormatButton>
      <FormatButton label={t('Insert Horizontal Rule')} onClick={() => insertBlock(['---'])}>
        <KgxIcon name="minus" size={14} />
      </FormatButton>

      <Box style={{ layout: { flexGrow: 1 } }} />

      {tab.markdownView === 'split' && (
        <FormatButton
          label={preferences.syncScroll ? t('Scroll Sync On') : t('Scroll Sync Off')}
          active={preferences.syncScroll}
          width={92}
          onClick={() => session.prefer({ syncScroll: !preferences.syncScroll })}
        >
          <KgxIcon
            name={preferences.syncScroll ? 'lock' : 'unlock'}
            size={11.5}
            color={colorToken(preferences.syncScroll ? 'accentForeground' : 'textSecondary')}
          />
          <Text
            size={11}
            weight={500}
            style={{
              typography: {
                color: colorToken(preferences.syncScroll ? 'accentForeground' : 'textSecondary'),
              },
            }}
          >
            {t('Sync Scroll')}
          </Text>
        </FormatButton>
      )}
    </Box>
  );
}
