/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import {
  insertMarkdownBlockAfter,
  insertMarkdownLink,
  toggleMarkdownPrefix,
  wrapMarkdownSelection,
} from './markdown/patch.js';
import { indexOf } from './model/choice.js';
import { POPULAR_LANGUAGES } from './model/detect.js';
import {
  commentCodeLines,
  duplicateLines,
  indentCodeLines,
  moveLines,
  sortLines,
  transformCase,
} from './model/edit.js';
import {
  align,
  chosenKind,
  chosenMarks,
  clearFormatting,
  indentRich,
  insertRule,
  insertTable,
  setKind,
  toggleMark,
  toggleQuote,
} from './model/style.js';
import { TEMPLATES } from './samples.js';
import type { EditorSession } from './session.js';

const SEP = 'separator' as const;

const EXPORT_FORMATS: readonly (readonly [
  string,
  'rtf' | 'docx' | 'odt' | 'html' | 'md' | 'txt',
])[] = [
  ['Rich Text Format (.rtf)', 'rtf'],
  ['Word Document (.docx)', 'docx'],
  ['OpenDocument Text (.odt)', 'odt'],
  ['HTML Web Page (.html)', 'html'],
  ['Markdown (.md)', 'md'],
  ['Plain Text (.txt)', 'txt'],
];

const TRANSFORM_CASES: readonly (readonly [string, 'upper' | 'lower' | 'title'])[] = [
  ['Make Upper Case', 'upper'],
  ['Make Lower Case', 'lower'],
  ['Capitalize', 'title'],
];

const ALIGN_ENTRIES: readonly (readonly [string, 'left' | 'center' | 'right'])[] = [
  ['Align Left', 'left'],
  ['Center', 'center'],
  ['Align Right', 'right'],
];

/** Menu bar definition for YuzuOS top bar when Editor is the frontmost application. */
export function editorMenus(session: EditorSession): readonly BarMenu[] {
  const state = session.state();
  const tab = session.activeTab();
  const { preferences, zoom, recent } = state;
  const { draft, canUndo, canRedo } = tab.writer.state();
  const rich = tab.mode === 'rich';
  const isMarkdown = !rich && tab.language === 'markdown';
  const kind = rich ? chosenKind(draft) : null;
  const marks = rich ? chosenMarks(draft) : {};

  const insertMd = (lines: readonly string[]): void => {
    session.act((current) => {
      const lineNo = Math.max(1, indexOf(current.blocks, current.choice.head.block) + 1);
      return insertMarkdownBlockAfter(current, lineNo, lines).draft;
    });
  };

  const recentEntries: MenuEntry[] =
    recent.length > 0
      ? recent.map((item) => ({
          label: item.name,
          onSelect: () => void session.openPath(item.path),
        }))
      : [{ label: 'No Recent Documents', disabled: true }];

  const inlineFormat = (richMark: 'bold' | 'italic' | 'strike' | 'code', mdWrap: string): void =>
    session.act((d) => (rich ? toggleMark(d, richMark) : wrapMarkdownSelection(d, mdWrap)));

  const fontSubmenu: MenuEntry[] = [
    {
      label: 'Bold',
      shortcut: '⌘B',
      checked: marks.bold === true,
      onSelect: () => inlineFormat('bold', '**'),
    },
    {
      label: 'Italic',
      shortcut: '⌘I',
      checked: marks.italic === true,
      onSelect: () => inlineFormat('italic', '*'),
    },
    {
      label: 'Underline',
      shortcut: '⌘U',
      disabled: !rich,
      checked: marks.underline === true,
      onSelect: () => session.act((d) => toggleMark(d, 'underline')),
    },
    {
      label: 'Strikethrough',
      shortcut: '⇧⌘X',
      checked: marks.strike === true,
      onSelect: () => inlineFormat('strike', '~~'),
    },
    {
      label: 'Inline Code',
      shortcut: '⌘E',
      checked: marks.code === true,
      onSelect: () => inlineFormat('code', '`'),
    },
    ...(rich
      ? [SEP, { label: 'Clear Formatting', onSelect: () => session.act(clearFormatting) }]
      : []),
  ];

  const togglePref = (
    key:
      | 'showSidebar'
      | 'showFormatBar'
      | 'showRuler'
      | 'showStatusBar'
      | 'wordWrap'
      | 'hangingIndentWrap'
      | 'lineNumbers'
      | 'indentGuides'
      | 'showInvisibles'
      | 'lightPaper'
      | 'syncScroll'
      | 'autoSave',
    label: string,
    extra: { readonly shortcut?: string; readonly disabled?: boolean } = {},
  ): MenuEntry => ({
    label,
    checked: preferences[key],
    ...extra,
    onSelect: () => session.prefer({ [key]: !preferences[key] }),
  });

  const markdownViewItems: MenuEntry[] = isMarkdown
    ? [
        SEP,
        {
          label: 'Markdown: Editor Only',
          shortcut: '⌘1',
          checked: tab.markdownView === 'edit',
          onSelect: () => session.setMarkdownView('edit'),
        },
        {
          label: 'Markdown: Split View',
          shortcut: '⌘2',
          checked: tab.markdownView === 'split',
          onSelect: () => session.setMarkdownView('split'),
        },
        {
          label: 'Markdown: Editable Preview',
          shortcut: '⌘3',
          checked: tab.markdownView === 'preview',
          onSelect: () => session.setMarkdownView('preview'),
        },
        togglePref('syncScroll', 'Synchronize Scroll', { disabled: tab.markdownView !== 'split' }),
      ]
    : [];

  return [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'New Document', shortcut: '⌘N', onSelect: () => session.newDocument() },
        {
          label: 'New From Template',
          submenu: TEMPLATES.map((tpl) => ({
            label: tpl.label,
            onSelect: () => session.newDocument(undefined, tpl.id),
          })),
        },
        SEP,
        { label: 'Open…', shortcut: '⌘O', onSelect: () => session.askToOpen() },
        ...(session.picksInside
          ? [
              {
                label: 'Import from Computer…',
                shortcut: '⇧⌘O',
                onSelect: () => void session.openFromHost(),
              },
            ]
          : []),
        { label: 'Open Recent', submenu: recentEntries },
        SEP,
        { label: 'Save', shortcut: '⌘S', onSelect: () => void session.saveActive() },
        { label: 'Save As…', shortcut: '⇧⌘S', onSelect: () => session.askToSaveAs() },
        {
          label: 'Auto-Save',
          checked: preferences.autoSave,
          onSelect: () => session.prefer({ autoSave: !preferences.autoSave }),
        },
        {
          label: 'Export As',
          submenu: EXPORT_FORMATS.map(([label, fmt]) => ({
            label,
            onSelect: () => void session.exportActive(fmt),
          })),
        },
        SEP,
        {
          label: 'Document Info…',
          shortcut: '⌘I',
          onSelect: () => session.set({ dialog: { kind: 'info' } }),
        },
        ...(session.host.print
          ? [{ label: 'Print…', shortcut: '⌘P', onSelect: () => session.printActive() }]
          : []),
        SEP,
        {
          label: 'Settings…',
          shortcut: '⌘,',
          onSelect: () => session.set({ dialog: { kind: 'settings' } }),
        },
        { label: 'Close Tab', shortcut: '⌘W', onSelect: () => session.closeTab(tab.id) },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: '⌘Z', disabled: !canUndo, onSelect: () => tab.writer.undo() },
        { label: 'Redo', shortcut: '⇧⌘Z', disabled: !canRedo, onSelect: () => tab.writer.redo() },
        SEP,
        { label: 'Find…', shortcut: '⌘F', onSelect: () => session.openFind(false) },
        { label: 'Find and Replace…', shortcut: '⌥⌘F', onSelect: () => session.openFind(true) },
        { label: 'Find Next', shortcut: '⌘G', onSelect: () => session.findStep(1) },
        { label: 'Find Previous', shortcut: '⇧⌘G', onSelect: () => session.findStep(-1) },
        {
          label: 'Go to Line…',
          shortcut: '⌘L',
          onSelect: () => session.set({ dialog: { kind: 'goto' } }),
        },
        SEP,
        ...(!rich
          ? [
              {
                label: 'Toggle Line Comment',
                shortcut: '⌘/',
                onSelect: () => session.act((d) => commentCodeLines(d, tab.language)),
              },
              {
                label: 'Duplicate Line',
                shortcut: '⇧⌘D',
                onSelect: () => session.act(duplicateLines),
              },
              {
                label: 'Move Line Up',
                shortcut: '⌥↑',
                onSelect: () => session.act((d) => moveLines(d, -1)),
              },
              {
                label: 'Move Line Down',
                shortcut: '⌥↓',
                onSelect: () => session.act((d) => moveLines(d, 1)),
              },
              { label: 'Sort Lines', onSelect: () => session.act(sortLines) },
              SEP,
            ]
          : []),
        {
          label: 'Transformations',
          submenu: TRANSFORM_CASES.map(([label, kindCase]) => ({
            label,
            onSelect: () => session.act((d) => transformCase(d, kindCase)),
          })),
        },
      ],
    },
    {
      id: 'format',
      label: 'Format',
      items: [
        {
          label: rich ? 'Make Plain Text' : 'Make Rich Text',
          shortcut: '⇧⌘T',
          onSelect: () => session.toggleRichPlain(),
        },
        ...(tab.format === 'html'
          ? [
              {
                label: rich ? 'Edit HTML Source' : 'Preview as Rich Text',
                onSelect: () => session.toggleRichPlain(),
              },
            ]
          : []),
        SEP,
        {
          label: 'Font',
          disabled: !rich && !isMarkdown,
          submenu: fontSubmenu,
        },
        {
          label: 'Style',
          disabled: !rich,
          submenu: (
            [
              ['title', 'Title', '⇧⌘1'],
              ['heading', 'Heading 1', '⇧⌘2'],
              ['subheading', 'Heading 2', '⇧⌘3'],
              ['h3', 'Heading 3', '⇧⌘4'],
              ['body', 'Body', '⇧⌘0'],
              ['mono', 'Code Block', '⇧⌘M'],
            ] as const
          ).map(([id, label, shortcut]) => ({
            label,
            shortcut,
            checked: kind === id,
            onSelect: () => session.act((d) => setKind(d, id)),
          })),
        },
        {
          label: 'Text',
          disabled: !rich,
          submenu: [
            ...ALIGN_ENTRIES.map(([label, side]) => ({
              label,
              onSelect: () => session.act((d) => align(d, side)),
            })),
            SEP,
            { label: 'Block Quote', shortcut: "⌘'", onSelect: () => session.act(toggleQuote) },
            {
              label: 'Bulleted List',
              shortcut: '⇧⌘7',
              onSelect: () => session.act((d) => setKind(d, 'bullet')),
            },
            {
              label: 'Numbered List',
              shortcut: '⇧⌘9',
              onSelect: () => session.act((d) => setKind(d, 'number')),
            },
            {
              label: 'Checklist',
              shortcut: '⇧⌘L',
              onSelect: () => session.act((d) => setKind(d, 'check')),
            },
          ],
        },
        {
          label: 'Indentation',
          submenu: [
            {
              label: 'Increase Indent',
              shortcut: '⌘]',
              onSelect: () =>
                session.act((d) => (rich ? indentRich(d, 1) : indentCodeLines(d, tab.indent, 1))),
            },
            {
              label: 'Decrease Indent',
              shortcut: '⌘[',
              onSelect: () =>
                session.act((d) => (rich ? indentRich(d, -1) : indentCodeLines(d, tab.indent, -1))),
            },
            ...(!rich
              ? [
                  SEP,
                  {
                    label: 'Convert to 2 Spaces',
                    onSelect: () => session.setIndent({ useTabs: false, width: 2 }, true),
                  },
                  {
                    label: 'Convert to 4 Spaces',
                    onSelect: () => session.setIndent({ useTabs: false, width: 4 }, true),
                  },
                  {
                    label: 'Convert to Tabs',
                    onSelect: () =>
                      session.setIndent({ useTabs: true, width: tab.indent.width }, true),
                  },
                ]
              : []),
          ],
        },
        SEP,
        {
          label: 'Insert Table',
          disabled: !rich && !isMarkdown,
          onSelect: () =>
            rich
              ? session.act(insertTable)
              : insertMd(['| Column 1 | Column 2 | Column 3 |', '| --- | --- | --- |', '| | | |']),
        },
        {
          label: 'Insert Horizontal Rule',
          disabled: !rich && !isMarkdown,
          onSelect: () => (rich ? session.act(insertRule) : insertMd(['---'])),
        },
        {
          label: 'Add Link…',
          disabled: !rich && !isMarkdown,
          shortcut: '⌘K',
          onSelect: () =>
            rich
              ? session.set({ dialog: { kind: 'link' } })
              : session.act((d) => insertMarkdownLink(d)),
        },
        ...(isMarkdown
          ? [
              {
                label: 'Insert Callout Alert',
                onSelect: () => insertMd(['> [!NOTE]', '> Note details…']),
              },
              {
                label: 'Insert Checklist Item',
                onSelect: () => session.act((d) => toggleMarkdownPrefix(d, '- [ ] ')),
              },
              {
                label: 'Insert Code Block',
                onSelect: () => insertMd(['```ts', '// code', '```']),
              },
            ]
          : []),
        SEP,
        {
          label: preferences.wrapToPage ? 'Wrap to Window' : 'Wrap to Page',
          shortcut: '⇧⌘W',
          disabled: !rich,
          onSelect: () => session.prefer({ wrapToPage: !preferences.wrapToPage }),
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        togglePref('showSidebar', 'Show Sidebar', { shortcut: '⌥⌘S' }),
        togglePref('showFormatBar', 'Show Format Bar', { disabled: !rich && !isMarkdown }),
        ...markdownViewItems,
        togglePref('showRuler', 'Show Ruler', { shortcut: '⌘R', disabled: !rich }),
        togglePref('showStatusBar', 'Show Status Bar'),
        SEP,
        togglePref('wordWrap', 'Word Wrap', { disabled: rich }),
        togglePref('hangingIndentWrap', 'Smart Hanging Indent on Wrap', {
          disabled: rich || !preferences.wordWrap,
        }),
        togglePref('lineNumbers', 'Line Numbers', { disabled: rich }),
        togglePref('indentGuides', 'Indent Guides', { disabled: rich }),
        togglePref('showInvisibles', 'Show Invisibles', { disabled: rich }),
        togglePref('lightPaper', 'Light Paper Background', { disabled: !rich }),
        SEP,
        { label: 'Zoom In', shortcut: '⌘+', onSelect: () => session.zoom(1) },
        { label: 'Zoom Out', shortcut: '⌘−', onSelect: () => session.zoom(-1) },
        {
          label: 'Actual Size',
          shortcut: '⌘0',
          disabled: zoom === 1,
          onSelect: () => session.zoom(0),
        },
      ],
    },
    {
      id: 'language',
      label: 'Language',
      items: [
        {
          label: 'Auto-Detect',
          checked: tab.languageAuto,
          onSelect: () => session.setLanguage('auto'),
        },
        SEP,
        ...POPULAR_LANGUAGES.slice(0, 22).map((lang) => ({
          label: lang.label,
          checked: tab.mode !== 'rich' && tab.language === lang.id && !tab.languageAuto,
          onSelect: () => session.setLanguage(lang.id),
        })),
      ],
    },
  ];
}
