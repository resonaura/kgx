/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  ruleBlock,
  sourceToBlocks,
  tableBlock,
  textBlock,
  type Block,
  type DocumentFormat,
  type DocumentMode,
} from './model/types.js';

export interface DocumentTemplate {
  readonly id: string;
  readonly label: string;
  readonly name: string;
  readonly mode: DocumentMode;
  readonly format: DocumentFormat;
  readonly language: string;
  readonly blocks: () => readonly Block[];
}

export const TEMPLATES: readonly DocumentTemplate[] = [
  {
    id: 'rich-blank',
    label: 'Blank Rich Document',
    name: 'Untitled.rtf',
    mode: 'rich',
    format: 'rtf',
    language: 'plaintext',
    blocks: () => [textBlock('body')],
  },
  {
    id: 'plain-blank',
    label: 'Blank Plain / Code File',
    name: 'Untitled.txt',
    mode: 'plain',
    format: 'txt',
    language: 'plaintext',
    blocks: () => [textBlock('mono')],
  },
  {
    id: 'markdown',
    label: 'Markdown Document',
    name: 'Notes.md',
    mode: 'code',
    format: 'md',
    language: 'markdown',
    blocks: () =>
      sourceToBlocks(
        [
          '# Project Notes :rocket:',
          '',
          '> [!TIP]',
          '> Click any heading, paragraph, checklist, table cell, or code block in the **Preview** pane to edit it directly — edits sync live both ways with smooth block-level scroll sync[^1].',
          '',
          '## Tasks',
          '- [x] Auto-detect programming languages and Markdown',
          '- [x] Bidirectional block-level scroll sync and resizable split view',
          '- [ ] Edit right inside Preview or switch views with `⌘1` / `⌘2` / `⌘3`',
          '',
          '## Architecture Flow',
          '```mermaid',
          'flowchart LR',
          '  A["Markdown Source"] --> B["Source-Mapped AST"] --> C["Editable Preview"]',
          '```',
          '',
          '## Feature Matrix',
          '| Capability | Status | Mode |',
          '| :--- | :---: | ---: |',
          '| Inline Preview Editing | Ready | Split & Preview |',
          '| Scroll Sync | Active | Bidirectional |',
          '',
          '## Example Snippet',
          '```ts',
          'export function greet(name: string): string {',
          '  return `Hello from YuzuOS, ${name}!`;',
          '}',
          '```',
          '',
          '[^1]: Inspired by ResoMD block-level scroll synchronization and GFM extensions.',
        ].join('\n'),
      ),
  },
  {
    id: 'meeting-rich',
    label: 'Meeting Notes (Rich)',
    name: 'Meeting Notes.docx',
    mode: 'rich',
    format: 'docx',
    language: 'plaintext',
    blocks: () => [
      textBlock('title', 'Design Review'),
      textBlock('body', [
        { text: 'Prepared in ', marks: {} },
        { text: 'YuzuOS Editor', marks: { bold: true } },
        { text: ' — supports ', marks: {} },
        { text: 'RTF', marks: { code: true } },
        { text: ', ', marks: {} },
        { text: 'DOCX', marks: { code: true } },
        { text: ', ', marks: {} },
        { text: 'DOC', marks: { code: true } },
        { text: ', ', marks: {} },
        { text: 'ODT', marks: { code: true } },
        { text: ', and ', marks: {} },
        { text: '250+ code languages', marks: { highlight: 'gold' } },
        { text: '.', marks: {} },
      ]),
      ruleBlock(),
      textBlock('heading', 'Agenda'),
      textBlock('check', 'Confirm typography & theme-backed highlight tokens', { checked: true }),
      textBlock('check', 'Verify DOCX, RTF, DOC and ODT document round-trips', { checked: true }),
      textBlock('check', 'Polish keyboard shortcuts and Find & Replace'),
      textBlock('heading', 'Milestones'),
      tableBlock([
        ['Deliverable', 'Format', 'Status'],
        ['Rich Text Engine', '.rtf / .docx / .odt', 'Ready'],
        ['Smart Code Editor', 'Auto-detected', 'Ready'],
      ]),
    ],
  },
  {
    id: 'code-ts',
    label: 'TypeScript Module',
    name: 'example.ts',
    mode: 'code',
    format: 'code',
    language: 'typescript',
    blocks: () =>
      sourceToBlocks(
        [
          'export interface Task {',
          '  readonly id: string;',
          '  readonly title: string;',
          '  readonly done: boolean;',
          '}',
          '',
          'export function summary(tasks: readonly Task[]): string {',
          '  const completed = tasks.filter((task) => task.done).length;',
          '  return `${completed}/${tasks.length} completed`;',
          '}',
        ].join('\n'),
      ),
  },
];
