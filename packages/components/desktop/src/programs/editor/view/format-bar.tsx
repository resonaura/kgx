/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { ActionMenu, Box, KgxIcon, Text } from '@kgx/ui';
import {
  align,
  chosenAlignment,
  chosenKind,
  chosenMarks,
  chosenSpacing,
  indentRich,
  insertRule,
  insertTable,
  setFontFamily,
  setFontSize,
  setKind,
  setSpacing,
  toggleMark,
  toggleQuote,
} from '../model/style.js';
import {
  FONT_SIZES,
  SPACINGS,
  type Alignment,
  type BlockKind,
  type FontFamily,
} from '../model/types.js';
import type { EditorSession } from '../session.js';
import { CLEAR } from '../surface/look.js';
import { MarkdownFormatBar } from './markdown-bar.js';
import { useEditorState } from './parts.js';
import { ColorTools, FormatButton } from './ruler.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';

const STYLE_LABELS: Readonly<Record<BlockKind, string>> = {
  title: 'Title',
  heading: 'Heading 1',
  subheading: 'Heading 2',
  h3: 'Heading 3',
  body: 'Body',
  mono: 'Code',
  bullet: 'Bullet List',
  dash: 'Dash List',
  number: 'Numbered',
  check: 'Checklist',
};

const FONT_LABELS: Readonly<Record<FontFamily, string>> = {
  sans: 'Sans',
  display: 'Serif',
  mono: 'Mono',
};

const Divider = () => (
  <Box
    ariaHidden
    style={{
      layout: { width: px(1), height: px(16), margin: insets(0, 3), flexShrink: 0 },
      material: new SolidMaterial(colorToken('borderSubtle')),
    }}
  />
);

/** Rich Text formatting ribbon. */
export function FormatBar({ session }: { readonly session: EditorSession }) {
  const localize = useLocalize();
  const t = useTranslation();
  const { preferences } = useEditorState(session);
  const tab = session.activeTab();
  const { draft } = React.useSyncExternalStore(
    tab.writer.subscribe,
    tab.writer.state,
    tab.writer.state,
  );
  const [styleOpen, setStyleOpen] = React.useState(false);
  const [fontOpen, setFontOpen] = React.useState(false);
  const [sizeOpen, setSizeOpen] = React.useState(false);
  const [listOpen, setListOpen] = React.useState(false);
  const [spacingOpen, setSpacingOpen] = React.useState(false);

  if (!preferences.showFormatBar) return null;
  if (tab.mode !== 'rich') {
    return tab.language === 'markdown' ? <MarkdownFormatBar session={session} /> : null;
  }

  const marks = chosenMarks(draft);
  const kind = chosenKind(draft) ?? 'body';
  const curAlign = chosenAlignment(draft);
  const curSpacing = chosenSpacing(draft, preferences.lineSpacing);
  const curFont: FontFamily = marks.font ?? preferences.fontFamily;
  const curSize = marks.size ?? preferences.fontSize;

  return (
    <Box
      role="toolbar"
      ariaLabel={t('Formatting')}
      dataKind="editor-format-bar"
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
        open={styleOpen}
        onOpenChange={setStyleOpen}
        aria-label={t('Paragraph Style')}
        items={(
          [
            ['title', 'Title'],
            ['heading', 'Heading 1'],
            ['subheading', 'Heading 2'],
            ['h3', 'Heading 3'],
            ['body', 'Body'],
            ['mono', 'Code Block'],
          ] as const
        ).map(([id, label]) => ({
          label: localize(label),
          checked: kind === id,
          onSelect: () => session.act((d) => setKind(d, id)),
        }))}
        trigger={
          <FormatButton
            label={t('Paragraph Style')}
            onClick={() => setStyleOpen(!styleOpen)}
            width={76}
          >
            <Text size={12} weight={500} tone="primary">
              {localize(STYLE_LABELS[kind])}
            </Text>
            <KgxIcon name="chevron-down" size={11} color={colorToken('textMuted')} />
          </FormatButton>
        }
      />

      <ActionMenu
        open={fontOpen}
        onOpenChange={setFontOpen}
        aria-label={t('Font Family')}
        items={(['sans', 'display', 'mono'] as const).map((fam) => ({
          label: localize(FONT_LABELS[fam]),
          checked: curFont === fam,
          onSelect: () => session.act((d) => setFontFamily(d, fam)),
        }))}
        trigger={
          <FormatButton label={t('Font Family')} onClick={() => setFontOpen(!fontOpen)} width={56}>
            <Text size={12} tone="primary">
              {localize(FONT_LABELS[curFont])}
            </Text>
            <KgxIcon name="chevron-down" size={11} color={colorToken('textMuted')} />
          </FormatButton>
        }
      />

      <ActionMenu
        open={sizeOpen}
        onOpenChange={setSizeOpen}
        aria-label={t('Font Size')}
        items={FONT_SIZES.map((sz) => ({
          label: t('{size} pt', { size: sz }),
          checked: curSize === sz,
          onSelect: () => session.act((d) => setFontSize(d, sz)),
        }))}
        trigger={
          <FormatButton label={t('Font Size')} onClick={() => setSizeOpen(!sizeOpen)} width={44}>
            <Text size={12} tone="primary" style={{ typography: { tabularNums: true } }}>
              {String(curSize)}
            </Text>
            <KgxIcon name="chevron-down" size={11} color={colorToken('textMuted')} />
          </FormatButton>
        }
      />

      <Divider />

      <FormatButton
        label={t('Bold')}
        active={marks.bold === true}
        onClick={() => session.act((d) => toggleMark(d, 'bold'))}
      >
        <Text
          size={13}
          weight={700}
          style={{
            typography: { color: colorToken(marks.bold ? 'accentForeground' : 'textPrimary') },
          }}
        >
          B
        </Text>
      </FormatButton>
      <FormatButton
        label={t('Italic')}
        active={marks.italic === true}
        onClick={() => session.act((d) => toggleMark(d, 'italic'))}
      >
        <Text
          size={13}
          style={{
            typography: {
              italic: true,
              color: colorToken(marks.italic ? 'accentForeground' : 'textPrimary'),
            },
          }}
        >
          I
        </Text>
      </FormatButton>
      <FormatButton
        label={t('Underline')}
        active={marks.underline === true}
        onClick={() => session.act((d) => toggleMark(d, 'underline'))}
      >
        <Text
          size={13}
          style={{
            typography: {
              decoration: 'underline',
              color: colorToken(marks.underline ? 'accentForeground' : 'textPrimary'),
            },
          }}
        >
          U
        </Text>
      </FormatButton>
      <FormatButton
        label={t('Strikethrough')}
        active={marks.strike === true}
        onClick={() => session.act((d) => toggleMark(d, 'strike'))}
      >
        <Text
          size={13}
          style={{
            typography: {
              decoration: 'line-through',
              color: colorToken(marks.strike ? 'accentForeground' : 'textPrimary'),
            },
          }}
        >
          S
        </Text>
      </FormatButton>
      <FormatButton
        label={t('Inline Code')}
        active={marks.code === true}
        onClick={() => session.act((d) => toggleMark(d, 'code'))}
      >
        <Text
          mono
          size={11.5}
          style={{
            typography: { color: colorToken(marks.code ? 'accentForeground' : 'textPrimary') },
          }}
        >
          {'</>'}
        </Text>
      </FormatButton>

      <Divider />

      <ColorTools session={session} marks={marks} />

      <Divider />

      {(
        [
          ['left', 'Align Left', 'align-left'],
          ['center', 'Align Center', 'align-center'],
          ['right', 'Align Right', 'align-right'],
        ] as readonly (readonly [Alignment, string, string])[]
      ).map(([id, label, icon]) => (
        <FormatButton
          key={id}
          label={localize(label)}
          active={curAlign === id}
          onClick={() => session.act((d) => align(d, id))}
        >
          <KgxIcon
            name={icon}
            size={14}
            color={colorToken(curAlign === id ? 'accentForeground' : 'textPrimary')}
          />
        </FormatButton>
      ))}

      <Divider />

      <ActionMenu
        open={listOpen}
        onOpenChange={setListOpen}
        aria-label={t('Lists')}
        items={[
          {
            label: t('• Bulleted List'),
            checked: kind === 'bullet',
            onSelect: () => session.act((d) => setKind(d, 'bullet')),
          },
          {
            label: t('– Dashed List'),
            checked: kind === 'dash',
            onSelect: () => session.act((d) => setKind(d, 'dash')),
          },
          {
            label: t('1. Numbered List'),
            checked: kind === 'number',
            onSelect: () => session.act((d) => setKind(d, 'number')),
          },
          {
            label: t('☑ Checklist'),
            checked: kind === 'check',
            onSelect: () => session.act((d) => setKind(d, 'check')),
          },
          'separator',
          { label: t('Block Quote'), onSelect: () => session.act(toggleQuote) },
          { label: t('Increase Indent'), onSelect: () => session.act((d) => indentRich(d, 1)) },
          { label: t('Decrease Indent'), onSelect: () => session.act((d) => indentRich(d, -1)) },
        ]}
        trigger={
          <FormatButton label={t('Lists & Quote')} onClick={() => setListOpen(!listOpen)}>
            <KgxIcon name="list" size={14} />
          </FormatButton>
        }
      />

      <ActionMenu
        open={spacingOpen}
        onOpenChange={setSpacingOpen}
        aria-label={t('Line Spacing')}
        items={SPACINGS.map((sp) => ({
          label: `${sp.toFixed(sp === 1 || sp === 2 ? 1 : 2)}×`,
          checked: curSpacing === sp,
          onSelect: () => session.act((d) => setSpacing(d, sp)),
        }))}
        trigger={
          <FormatButton
            label={t('Line Spacing')}
            onClick={() => setSpacingOpen(!spacingOpen)}
            width={40}
          >
            <Text size={11} tone="secondary" style={{ typography: { tabularNums: true } }}>
              {`${curSpacing}×`}
            </Text>
          </FormatButton>
        }
      />

      <FormatButton label={t('Insert Table')} onClick={() => session.act(insertTable)}>
        <KgxIcon name="table" size={14} />
      </FormatButton>
      <FormatButton label={t('Insert Horizontal Rule')} onClick={() => session.act(insertRule)}>
        <KgxIcon name="minus" size={14} />
      </FormatButton>
      <FormatButton
        label={t('Insert Link')}
        active={marks.link !== undefined}
        onClick={() => session.set({ dialog: { kind: 'link' } })}
      >
        <KgxIcon
          name="link"
          size={14}
          color={colorToken(marks.link ? 'accentForeground' : 'textPrimary')}
        />
      </FormatButton>
    </Box>
  );
}
