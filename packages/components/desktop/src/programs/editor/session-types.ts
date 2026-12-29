/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  readHtmlDocument,
  readMarkdownBlocks,
  writeHtmlDocument,
  writeMarkdownBlocks,
  writePlainBlocks,
} from './formats/index.js';
import { detectDocument, extensionOf } from './model/detect.js';
import type { FindOptions } from './model/find.js';
import { detectIndentation } from './model/indent.js';
import {
  blocksToSource,
  newId,
  sourceToBlocks,
  textBlock,
  type Block,
  type DocumentFormat,
  type DocumentMode,
  type EditorPreferences,
  type ExportFormat,
  type IndentConfig,
  type LineEnding,
  type MarkdownView,
} from './model/types.js';
import { EditorWriter } from './model/writer.js';
import { TEMPLATES } from './samples.js';
import type { Phrase } from '../../locale/phrase.js';

export type EditorDialog =
  | { readonly kind: 'goto' }
  | { readonly kind: 'link' }
  | { readonly kind: 'info' }
  | { readonly kind: 'settings' }
  | { readonly kind: 'rename'; readonly tabId: string }
  | { readonly kind: 'save-as'; readonly tabId: string; readonly thenClose: boolean }
  | { readonly kind: 'close'; readonly tabId: string }
  | { readonly kind: 'replace'; readonly name: string; readonly target: SaveTarget }
  | { readonly kind: 'open-disk' };

/** Where a document goes, and whether it is closed once it is there. */
export interface SaveTarget {
  readonly tabId: string;
  readonly path: string;
  readonly format: ExportFormat;
  readonly thenClose: boolean;
}

export interface FindState extends FindOptions {
  readonly replace: string;
  readonly showReplace: boolean;
  readonly index: number;
}

export interface EditorTab {
  readonly id: string;
  readonly name: string;
  readonly path?: string;
  readonly mode: DocumentMode;
  readonly format: DocumentFormat;
  readonly language: string;
  readonly languageAuto: boolean;
  readonly indent: IndentConfig;
  readonly eol: LineEnding;
  readonly markdownView: MarkdownView;
  readonly dirty: boolean;
  readonly readOnly: boolean;
  readonly writer: EditorWriter;
}

export interface RecentFile {
  readonly name: string;
  readonly path: string;
}

export interface EditorState {
  readonly tabs: readonly EditorTab[];
  readonly activeId: string;
  readonly preferences: EditorPreferences;
  readonly find: FindState | null;
  readonly dialog: EditorDialog | null;
  readonly notice: Phrase | null;
  readonly zoom: number;
  readonly sidebarTab: 'files' | 'outline';
  readonly focusNonce: number;
  readonly recent: readonly RecentFile[];
}

export const ZOOMS = [0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2, 2.5] as const;

export const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export interface TabInit {
  readonly name: string;
  readonly path?: string;
  readonly mode: DocumentMode;
  readonly format: DocumentFormat;
  readonly language: string;
  readonly languageAuto: boolean;
  readonly indent: IndentConfig;
  readonly eol: LineEnding;
  readonly markdownView?: MarkdownView;
  readonly blocks: readonly Block[];
  readonly dirty?: boolean;
}

export function createEditorTab(init: TabInit, onChanged: (id: string) => void): EditorTab {
  const id = newId();
  const writer = new EditorWriter(init.blocks, () => onChanged(id));
  return {
    id,
    name: init.name,
    ...(init.path ? { path: init.path } : {}),
    mode: init.mode,
    format: init.format,
    language: init.language,
    languageAuto: init.languageAuto,
    indent: init.indent,
    eol: init.eol,
    markdownView: init.language === 'markdown' ? (init.markdownView ?? 'split') : 'edit',
    dirty: init.dirty ?? false,
    readOnly: false,
    writer,
  };
}

export function resolveSaveTarget(tab: EditorTab): {
  readonly name: string;
  readonly format: ExportFormat;
  readonly path?: string;
  readonly upgradedDoc: boolean;
} {
  const ext = extensionOf(tab.name);
  if (ext === 'doc') {
    return {
      name: tab.name.replace(/\.doc$/i, '.docx'),
      format: 'docx',
      ...(tab.path ? { path: tab.path.replace(/\.doc$/i, '.docx') } : {}),
      upgradedDoc: true,
    };
  }
  const format: ExportFormat =
    ext === 'docx'
      ? 'docx'
      : ext === 'odt'
        ? 'odt'
        : ext === 'rtf'
          ? 'rtf'
          : ext === 'html' || ext === 'htm'
            ? 'html'
            : ext === 'md' || ext === 'markdown'
              ? 'md'
              : tab.mode === 'rich'
                ? 'rtf'
                : 'txt';
  return { name: tab.name, format, ...(tab.path ? { path: tab.path } : {}), upgradedDoc: false };
}

/** Converts a tab's blocks and metadata between Rich Text and Plain / Code mode. */
export function convertTabRichPlain(tab: EditorTab): {
  readonly blocks: readonly Block[];
  readonly patch: Partial<EditorTab>;
} {
  const blocks = tab.writer.state().draft.blocks;
  if (tab.mode === 'rich') {
    const text =
      tab.format === 'html'
        ? writeHtmlDocument(tab.name, blocks)
        : tab.format === 'md'
          ? writeMarkdownBlocks(blocks)
          : writePlainBlocks(blocks);
    const detected =
      tab.format === 'html'
        ? { mode: 'code' as const, format: 'html' as const, language: 'xml' }
        : detectDocument(tab.name.replace(/\.(rtf|docx|doc|odt)$/i, '.txt'), text);
    return {
      blocks: sourceToBlocks(text),
      patch: {
        mode: detected.mode === 'rich' ? 'plain' : detected.mode,
        format: detected.mode === 'rich' ? 'txt' : detected.format,
        language: detected.language,
        indent: detectIndentation(text, tab.indent),
        dirty: true,
      },
    };
  }
  const source = blocksToSource(blocks, 'lf');
  const nextBlocks =
    tab.format === 'html' || tab.language === 'xml'
      ? readHtmlDocument(source)
      : readMarkdownBlocks(source);
  return {
    blocks: nextBlocks,
    patch: {
      mode: 'rich',
      format: tab.format === 'html' ? 'html' : 'rtf',
      dirty: true,
    },
  };
}

/** Creates a blank or templated EditorTab using the user's current preferences. */
export function buildBlankOrTemplateTab(
  preferences: EditorPreferences,
  onChanged: (id: string) => void,
  options: {
    readonly mode?: 'rich' | 'plain';
    readonly templateId?: string;
    readonly index?: number;
  } = {},
): EditorTab {
  const template = options.templateId
    ? TEMPLATES.find((t) => t.id === options.templateId)
    : undefined;
  if (template) {
    return createEditorTab(
      {
        name: template.name,
        mode: template.mode,
        format: template.format,
        language: template.language,
        languageAuto: template.language === 'plaintext',
        indent: preferences.indent,
        eol: 'lf',
        markdownView: preferences.markdownView,
        blocks: template.blocks(),
      },
      onChanged,
    );
  }
  const targetMode = options.mode ?? preferences.defaultMode;
  const rich = targetMode === 'rich';
  const ext = rich ? 'rtf' : 'txt';
  const suffix = options.index && options.index > 1 ? ` ${options.index}` : '';
  return createEditorTab(
    {
      name: `Untitled${suffix}.${ext}`,
      mode: targetMode,
      format: ext,
      language: 'plaintext',
      languageAuto: true,
      indent: preferences.indent,
      eol: 'lf',
      blocks: [textBlock(rich ? 'body' : 'mono')],
    },
    onChanged,
  );
}

const ENDINGS = ['docx', 'odt', 'rtf', 'html', 'md', 'txt'] as const satisfies ExportFormat[];

export function resolveSaveAsFormat(
  fileName: string,
  mode: DocumentMode,
  explicit?: ExportFormat,
): {
  readonly finalName: string;
  readonly format: ExportFormat;
} {
  const ext = extensionOf(fileName);
  const known = ENDINGS.find((ending) => ending === ext || (ending === 'md' && ext === 'markdown'));
  if (known) return { finalName: fileName, format: known };
  const format = explicit ?? (mode === 'rich' ? 'rtf' : 'txt');
  // A dot in the name of a document is not yet an ending; code may have any.
  const whole = mode === 'rich' ? fileName.endsWith(`.${format}`) : ext !== '';
  return { finalName: whole ? fileName : `${fileName}.${format}`, format };
}
