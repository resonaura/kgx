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
          '# Project Notes',
          '',
          'Write with **Markdown syntax highlighting**, smart list indentation, and a live side-by-side preview.',
          '',
          '## Tasks',
          '- [x] Auto-detect programming languages and Markdown',
          '- [x] Preserve smart indentation on Enter and wrapped lines',
          '- [ ] Export as `.docx`, `.rtf`, `.odt`, `.html`, or `.md`',
          '',
          '## Example Snippet',
          '```ts',
          'export function greet(name: string): string {',
          '  return `Hello from YuzuOS, ${name}!`;',
          '}',
          '```',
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

/** Default initial document when Editor opens fresh with no files passed. */
export function initialRichBlocks(): readonly Block[] {
  return [
    textBlock('title', 'Untitled'),
    textBlock('body', [
      { text: 'Start writing a ', marks: {} },
      { text: 'rich document', marks: { bold: true } },
      { text: ', open ', marks: {} },
      { text: '.rtf', marks: { code: true } },
      { text: ' / ', marks: {} },
      { text: '.docx', marks: { code: true } },
      { text: ' / ', marks: {} },
      { text: '.doc', marks: { code: true } },
      { text: ' / ', marks: {} },
      { text: '.odt', marks: { code: true } },
      { text: ', or press ', marks: {} },
      { text: '⇧⌘T', marks: { bold: true } },
      { text: ' for Plain & Code mode with automatic language detection.', marks: {} },
    ]),
    textBlock('body'),
  ];
}
