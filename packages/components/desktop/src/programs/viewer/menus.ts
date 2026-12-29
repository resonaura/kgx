/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { ViewerSession } from './session.js';

const RULE = 'separator' as const;

/** Menu bar entries for Viewer. */
export function viewerMenus(session: ViewerSession): readonly BarMenu[] {
  const s = session.state();
  const isImage = s.kind === 'image';
  const picked = s.pick !== null && !s.pick.loose;
  const isPdf = s.kind === 'pdf';
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'Open From Computer…',
          shortcut: '⌘O',
          onSelect: () => void session.importLocalFiles(),
        },
        RULE,
        {
          label: 'Save',
          shortcut: '⌘S',
          disabled: !s.dirty,
          onSelect: () => void session.save(),
        },
        { label: 'Export…', onSelect: () => void session.exportDocument() },
        {
          label: 'Export as PDF…',
          disabled: !isImage && !isPdf,
          onSelect: () => void session.exportDocument('pdf'),
        },
        {
          label: 'Revert to Original',
          disabled: !s.dirty,
          onSelect: () => session.revertOriginal(),
        },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: '⌘Z', disabled: !s.canUndo, onSelect: () => session.undo() },
        { label: 'Redo', shortcut: '⇧⌘Z', disabled: !s.canRedo, onSelect: () => session.redo() },
        RULE,
        {
          label: 'Find in PDF…',
          shortcut: '⌘F',
          disabled: !isPdf,
          onSelect: () => session.set({ pdfSearchOpen: true }),
        },
        ...(isImage
          ? [
              RULE,
              {
                label: 'Copy',
                shortcut: '⌘C',
                disabled: !picked,
                onSelect: () => void session.copyPick(),
              },
              { label: 'Delete', disabled: !picked, onSelect: () => session.erasePick() },
              { label: 'Select All', shortcut: '⌘A', onSelect: () => session.pickAll() },
              {
                label: 'Invert Selection',
                disabled: !picked,
                onSelect: () => session.invertPick(),
              },
            ]
          : []),
        ...(isPdf
          ? [
              RULE,
              { label: 'Insert Blank Page', onSelect: () => session.insertBlankPage() },
              { label: 'Duplicate Page', onSelect: () => session.duplicatePdfPage() },
              {
                label: 'Delete Page',
                destructive: true,
                disabled: (s.pdf?.pages.length ?? 0) <= 1,
                onSelect: () => session.deletePdfPage(),
              },
            ]
          : []),
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: 'Thumbnails',
          checked: s.sidebar,
          shortcut: '⌥⌘2',
          onSelect: () => session.set({ sidebar: !s.sidebar }),
        },
        {
          label: 'Contact Sheet',
          checked: s.contactSheet,
          shortcut: '⌥⌘6',
          onSelect: () => session.set({ contactSheet: !s.contactSheet }),
        },
        {
          label: 'Inspector',
          checked: s.inspector && s.inspectorTab === 'info',
          shortcut: '⌘I',
          onSelect: () => session.toggleInspector('info'),
        },
        RULE,
        { label: 'Zoom In', shortcut: '⌘+', onSelect: () => session.stepZoom(1) },
        { label: 'Zoom Out', shortcut: '⌘−', onSelect: () => session.stepZoom(-1) },
        { label: 'Actual Size', shortcut: '⌘0', onSelect: () => session.stepZoom(0) },
        { label: 'Zoom to Fit', shortcut: '⌘9', onSelect: () => session.stepZoom('fit') },
        ...(isImage
          ? [
              RULE,
              {
                label: 'Compare Original',
                checked: s.comparing,
                onSelect: () => session.set({ comparing: !s.comparing }),
              },
            ]
          : []),
      ],
    },
    {
      id: 'tools',
      label: 'Tools',
      items: [
        {
          label: 'Rotate Left',
          shortcut: '⌘L',
          disabled: !isImage && !isPdf,
          onSelect: () => session.rotate(-90),
        },
        {
          label: 'Rotate Right',
          shortcut: '⌘R',
          disabled: !isImage && !isPdf,
          onSelect: () => session.rotate(90),
        },
        ...(isImage
          ? [
              { label: 'Flip Horizontal', onSelect: () => session.flip('h') },
              { label: 'Flip Vertical', onSelect: () => session.flip('v') },
              RULE,
              { label: 'Auto Enhance', onSelect: () => session.autoEnhance() },
              {
                label: 'Filters & Film Grain',
                onSelect: () => session.set({ inspector: true, inspectorTab: 'filters' }),
              },
              {
                label: 'Adjust Color',
                shortcut: '⌥⌘C',
                checked: s.colorHud,
                onSelect: () => session.set({ colorHud: !s.colorHud }),
              },
              { label: 'Adjust Size…', onSelect: () => session.set({ sizeSheet: true }) },
              {
                label: 'Crop',
                shortcut: '⌘K',
                checked: s.cropping,
                onSelect: () => (s.pick ? session.cropToPick() : session.crop(!s.cropping)),
              },
            ]
          : []),
        RULE,
        {
          label: 'Show Markup Toolbar',
          checked: s.markupOpen,
          disabled: !isImage && !isPdf,
          onSelect: () =>
            session.set({
              markupOpen: !s.markupOpen,
              pick: null,
            }),
        },
        {
          label: 'Create Signature…',
          disabled: !isImage && !isPdf,
          onSelect: () => session.set({ signaturePadOpen: true }),
        },
      ],
    },
    {
      id: 'go',
      label: 'Go',
      items: isPdf
        ? [
            {
              label: 'Previous Page',
              disabled: s.pageIndex <= 0,
              onSelect: () => session.goPage(s.pageIndex - 1),
            },
            {
              label: 'Next Page',
              disabled: s.pageIndex >= (s.pdf?.pages.length ?? 1) - 1,
              onSelect: () => session.goPage(s.pageIndex + 1),
            },
            RULE,
            { label: 'First Page', onSelect: () => session.goPage(0) },
            { label: 'Last Page', onSelect: () => session.goPage((s.pdf?.pages.length ?? 1) - 1) },
          ]
        : [
            {
              label: 'Previous Item',
              disabled: s.siblings.length <= 1,
              onSelect: () => session.stepSibling(-1),
            },
            {
              label: 'Next Item',
              disabled: s.siblings.length <= 1,
              onSelect: () => session.stepSibling(1),
            },
          ],
    },
  ];
}
