/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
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

/** Menu bar definition for YuzuOS top bar when Editor is the frontmost application. */
export function editorMenus(session: EditorSession): readonly BarMenu[] {
  const state = session.state();
  const tab = session.activeTab();
  const { preferences, zoom, recent } = state;
  const { draft, canUndo, canRedo } = tab.writer.state();
  const rich = tab.mode === 'rich';
  const kind = rich ? chosenKind(draft) : null;
  const marks = rich ? chosenMarks(draft) : {};

  const recentEntries: MenuEntry[] =
    recent.length > 0
      ? recent.map((item) => ({
          label: item.name,
          onSelect: () => void session.openPath(item.path),
        }))
      : [{ label: 'No Recent Documents', disabled: true }];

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
        ...(session.host.disk
          ? [
              {
                label: 'Open from Disk…',
                shortcut: '⌘O',
                onSelect: () => session.set({ dialog: { kind: 'open-disk' } }),
              },
              {
                label: 'Import from Computer…',
                shortcut: '⇧⌘O',
                onSelect: () => void session.openFromHost(),
              },
            ]
          : [
              {
                label: 'Open…',
                shortcut: '⌘O',
                onSelect: () => void session.openFromHost(),
              },
            ]),
        { label: 'Open Recent', submenu: recentEntries },
        SEP,
        { label: 'Save', shortcut: '⌘S', onSelect: () => void session.saveActive() },
        ...(session.host.disk
          ? [
              {
                label: 'Save As…',
                shortcut: '⇧⌘S',
                onSelect: () => session.set({ dialog: { kind: 'save-as', tabId: tab.id } }),
              },
            ]
          : []),
        {
          label: 'Export As',
          submenu: [
            { label: 'Rich Text Format (.rtf)', onSelect: () => void session.exportActive('rtf') },
            { label: 'Word Document (.docx)', onSelect: () => void session.exportActive('docx') },
            { label: 'OpenDocument Text (.odt)', onSelect: () => void session.exportActive('odt') },
            { label: 'HTML Web Page (.html)', onSelect: () => void session.exportActive('html') },
            { label: 'Markdown (.md)', onSelect: () => void session.exportActive('md') },
            { label: 'Plain Text (.txt)', onSelect: () => void session.exportActive('txt') },
          ],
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
          submenu: [
            {
              label: 'Make Upper Case',
              onSelect: () => session.act((d) => transformCase(d, 'upper')),
            },
            {
              label: 'Make Lower Case',
              onSelect: () => session.act((d) => transformCase(d, 'lower')),
            },
            { label: 'Capitalize', onSelect: () => session.act((d) => transformCase(d, 'title')) },
          ],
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
          disabled: !rich,
          submenu: [
            {
              label: 'Bold',
              shortcut: '⌘B',
              checked: marks.bold === true,
              onSelect: () => session.act((d) => toggleMark(d, 'bold')),
            },
            {
              label: 'Italic',
              shortcut: '⌘I',
              checked: marks.italic === true,
              onSelect: () => session.act((d) => toggleMark(d, 'italic')),
            },
            {
              label: 'Underline',
              shortcut: '⌘U',
              checked: marks.underline === true,
              onSelect: () => session.act((d) => toggleMark(d, 'underline')),
            },
            {
              label: 'Strikethrough',
              shortcut: '⇧⌘X',
              checked: marks.strike === true,
              onSelect: () => session.act((d) => toggleMark(d, 'strike')),
            },
            {
              label: 'Inline Code',
              shortcut: '⌘E',
              checked: marks.code === true,
              onSelect: () => session.act((d) => toggleMark(d, 'code')),
            },
            SEP,
            { label: 'Clear Formatting', onSelect: () => session.act(clearFormatting) },
          ],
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
            { label: 'Align Left', onSelect: () => session.act((d) => align(d, 'left')) },
            { label: 'Center', onSelect: () => session.act((d) => align(d, 'center')) },
            { label: 'Align Right', onSelect: () => session.act((d) => align(d, 'right')) },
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
        { label: 'Insert Table', disabled: !rich, onSelect: () => session.act(insertTable) },
        {
          label: 'Insert Horizontal Rule',
          disabled: !rich,
          onSelect: () => session.act(insertRule),
        },
        {
          label: 'Add Link…',
          disabled: !rich,
          shortcut: '⌘K',
          onSelect: () => session.set({ dialog: { kind: 'link' } }),
        },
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
        {
          label: 'Show Sidebar',
          shortcut: '⌥⌘S',
          checked: preferences.showSidebar,
          onSelect: () => session.prefer({ showSidebar: !preferences.showSidebar }),
        },
        {
          label: 'Show Format Bar',
          checked: preferences.showFormatBar,
          disabled: !rich,
          onSelect: () => session.prefer({ showFormatBar: !preferences.showFormatBar }),
        },
        {
          label: 'Show Ruler',
          shortcut: '⌘R',
          checked: preferences.showRuler,
          disabled: !rich,
          onSelect: () => session.prefer({ showRuler: !preferences.showRuler }),
        },
        {
          label: 'Show Status Bar',
          checked: preferences.showStatusBar,
          onSelect: () => session.prefer({ showStatusBar: !preferences.showStatusBar }),
        },
        SEP,
        {
          label: 'Word Wrap',
          checked: preferences.wordWrap,
          disabled: rich,
          onSelect: () => session.prefer({ wordWrap: !preferences.wordWrap }),
        },
        {
          label: 'Smart Hanging Indent on Wrap',
          checked: preferences.hangingIndentWrap,
          disabled: rich || !preferences.wordWrap,
          onSelect: () => session.prefer({ hangingIndentWrap: !preferences.hangingIndentWrap }),
        },
        {
          label: 'Line Numbers',
          checked: preferences.lineNumbers,
          disabled: rich,
          onSelect: () => session.prefer({ lineNumbers: !preferences.lineNumbers }),
        },
        {
          label: 'Indent Guides',
          checked: preferences.indentGuides,
          disabled: rich,
          onSelect: () => session.prefer({ indentGuides: !preferences.indentGuides }),
        },
        {
          label: 'Show Invisibles',
          checked: preferences.showInvisibles,
          disabled: rich,
          onSelect: () => session.prefer({ showInvisibles: !preferences.showInvisibles }),
        },
        {
          label: 'Light Paper Background',
          checked: preferences.lightPaper,
          disabled: !rich,
          onSelect: () => session.prefer({ lightPaper: !preferences.lightPaper }),
        },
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
