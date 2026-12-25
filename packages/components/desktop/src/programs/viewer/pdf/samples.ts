/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PdfDocumentModel, PdfPageModel } from './types.js';
import { writePdf } from './writer.js';

const W = 612;
const H = 792;

const esc = (text: string): string =>
  text.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');

const textLine = (font: string, size: number, x: number, y: number, text: string): string =>
  `BT /${font} ${size} Tf ${x} ${y} Td (${esc(text)}) Tj ET`;

const rectFill = (x: number, y: number, w: number, h: number, rgb: string): string =>
  `q ${rgb} rg ${x} ${y} ${w} ${h} re f Q`;

const rectStroke = (x: number, y: number, w: number, h: number, rgb: string, lineW = 1): string =>
  `q ${rgb} RG ${lineW} w ${x} ${y} ${w} ${h} re S Q`;

const rule = (x1: number, y1: number, x2: number, y2: number, rgb: string, lineW = 1): string =>
  `q ${rgb} RG ${lineW} w ${x1} ${y1} m ${x2} ${y2} l S Q`;

function fieldGuidePages(): readonly PdfPageModel[] {
  const p1 = [
    rectFill(0, 520, W, 272, '0.07 0.11 0.22'),
    rectFill(0, 514, W, 6, '0.96 0.67 0.18'),
    // Decorative editorial horizon rings
    'q 0.16 0.28 0.48 rg 430 610 130 130 re f Q',
    'q 0.96 0.67 0.18 rg 455 635 80 80 re f Q',
    'q 0.99 0.95 0.84 rg 475 655 40 40 re f Q',
    'q 0.96 0.72 0.28 rg ' + textLine('F2', 11, 56, 738, 'DESKTOP EDITION  2026') + ' Q',
    'q 1 1 1 rg ' + textLine('F2', 36, 56, 680, 'Desktop Field Guide') + ' Q',
    'q 0.76 0.83 0.94 rg ' +
      textLine('F1', 15, 56, 646, 'Quick View, Photo Grading, Film Grain & PDF Studio') +
      ' Q',
    'q 0.56 0.65 0.80 rg ' +
      textLine('F1', 11, 56, 562, 'Prepared for KazumiGX Desktop Shell  |  4 Pages') +
      ' Q',
    'q 0.14 0.15 0.19 rg ' + textLine('F2', 16, 56, 466, 'Inside This Document') + ' Q',
    rule(56, 452, 556, 452, '0.86 0.88 0.91', 1),
    'q 0.22 0.24 0.28 rg',
    textLine('F2', 12, 56, 424, '01   Quick View & Thumbnails in Files'),
    textLine(
      'F1',
      11,
      86,
      404,
      'Press Space on any image, movie, PDF, or text file to inspect instantaneously.',
    ),
    textLine('F2', 12, 56, 368, '02   Film Lab & Organic Grain Engine'),
    textLine(
      'F1',
      11,
      86,
      348,
      'Grade exposure, contrast, highlights, shadows, presets, halation, and 35mm grain.',
    ),
    textLine('F2', 12, 56, 312, '03   PDF Markup, Signatures & Page Tools'),
    textLine(
      'F1',
      11,
      86,
      292,
      'Highlight, sketch, redact, stamp handwritten signatures, rotate, reorder, and export.',
    ),
    'Q',
    rectFill(56, 128, 500, 112, '0.96 0.97 0.99'),
    rectStroke(56, 128, 500, 112, '0.84 0.87 0.92', 1),
    'q 0.14 0.36 0.76 rg ' +
      textLine('F2', 11, 76, 212, 'TIP  TRY EDITING THIS PDF RIGHT NOW') +
      ' Q',
    'q 0.24 0.26 0.32 rg',
    textLine(
      'F1',
      11,
      76,
      190,
      'Enable Markup in the toolbar to highlight lines, add sticky notes, draw arrows,',
    ),
    textLine(
      'F1',
      11,
      76,
      172,
      'or create a handwritten signature. Press Cmd+S to save your changes back to disk.',
    ),
    textLine(
      'F1',
      11,
      76,
      150,
      'Press Cmd+F to search across every page of this PDF with live match highlights.',
    ),
    'Q',
    'q 0.5 0.53 0.58 rg ' + textLine('F1', 9, 56, 42, 'Page 1 of 4  |  Field Guide') + ' Q',
  ].join('\n');

  const shortcuts: readonly (readonly [string, string])[] = [
    ['Space', 'Open or dismiss Quick View in Files'],
    ['Left / Right Arrow', 'Step through sibling files or PDF pages'],
    ['Cmd + Plus / Minus', 'Zoom in and out on the current canvas'],
    ['Cmd + 0  /  Cmd + 9', 'Actual Size (100%) or Zoom to Fit'],
    ['Cmd + L  /  Cmd + R', 'Rotate image or current PDF page 90 deg'],
    ['Cmd + F', 'Search text across all PDF pages'],
    ['Cmd + S', 'Save edits directly back to Files disk'],
    ['Cmd + Z  /  Shift+Cmd+Z', 'Undo and redo markup or photo grades'],
  ];
  const p2Rows = shortcuts.flatMap(([key, desc], idx) => {
    const y = 602 - idx * 44;
    return [
      idx % 2 === 0 ? rectFill(56, y - 12, 500, 38, '0.96 0.97 0.99') : '',
      'q 0.12 0.32 0.68 rg ' + textLine('F3', 11, 72, y + 4, key) + ' Q',
      'q 0.18 0.20 0.25 rg ' + textLine('F1', 11, 260, y + 4, desc) + ' Q',
      rule(56, y - 12, 556, y - 12, '0.90 0.91 0.94', 0.7),
    ];
  });
  const p2 = [
    'q 0.45 0.48 0.55 rg ' +
      textLine('F2', 10, 56, 738, 'SECTION 01  |  KEYBOARD REFERENCE') +
      ' Q',
    'q 0.10 0.12 0.16 rg ' + textLine('F2', 24, 56, 704, 'Quick View & Viewer Shortcuts') + ' Q',
    rule(56, 686, 556, 686, '0.14 0.42 0.88', 2),
    rectFill(56, 646, 500, 28, '0.11 0.14 0.22'),
    'q 1 1 1 rg ' +
      textLine('F2', 10, 72, 656, 'SHORTCUT') +
      ' ' +
      textLine('F2', 10, 260, 656, 'ACTION') +
      ' Q',
    ...p2Rows,
    rectFill(56, 128, 500, 96, '0.99 0.96 0.90'),
    rectStroke(56, 128, 500, 96, '0.94 0.78 0.46', 1),
    'q 0.62 0.38 0.04 rg ' + textLine('F2', 11, 74, 198, 'QUICK VIEW WORKFLOW') + ' Q',
    'q 0.28 0.24 0.18 rg',
    textLine(
      'F1',
      11,
      74,
      176,
      'Selecting a photo, movie, or PDF in Files displays a live miniature thumbnail.',
    ),
    textLine(
      'F1',
      11,
      74,
      156,
      'Tap Space to preview instantaneously, or press Enter to launch Viewer directly.',
    ),
    'Q',
    'q 0.5 0.53 0.58 rg ' + textLine('F1', 9, 56, 42, 'Page 2 of 4  |  Field Guide') + ' Q',
  ].join('\n');

  const swatches: readonly (readonly [string, string, string])[] = [
    ['Vivid', '0.16 0.56 0.96', 'Punchy dynamic contrast & crisp chroma'],
    ['Portrait', '0.88 0.64 0.48', 'Warm skin tones & lifted pastel shadows'],
    ['Noir', '0.14 0.15 0.18', 'High-contrast cinema silver monochrome'],
    ['Cine Teal', '0.12 0.52 0.58', 'Cool teal shadows paired with amber highs'],
    ['Matte Fade', '0.46 0.44 0.52', 'Soft editorial blacks with gentle grain'],
  ];
  const p3Swatches = swatches.flatMap(([name, rgb, desc], idx) => {
    const y = 594 - idx * 62;
    return [
      rectFill(56, y, 72, 44, rgb),
      rectStroke(56, y, 72, 44, '0.82 0.84 0.88', 0.8),
      'q 0.12 0.14 0.18 rg ' + textLine('F2', 13, 146, y + 25, name) + ' Q',
      'q 0.35 0.38 0.44 rg ' + textLine('F1', 11, 146, y + 8, desc) + ' Q',
    ];
  });
  const p3 = [
    'q 0.45 0.48 0.55 rg ' + textLine('F2', 10, 56, 738, 'SECTION 02  |  COLOR & FILM LAB') + ' Q',
    'q 0.10 0.12 0.16 rg ' + textLine('F2', 24, 56, 704, 'Color Presets & Organic Grain') + ' Q',
    rule(56, 686, 556, 686, '0.94 0.56 0.18', 2),
    'q 0.24 0.26 0.32 rg ' +
      textLine(
        'F1',
        11,
        56,
        660,
        'Every preset is non-destructive and blendable from 0% to 100%, paired with real RGB histograms.',
      ) +
      ' Q',
    ...p3Swatches,
    rectFill(56, 134, 500, 124, '0.09 0.11 0.15'),
    'q 0.96 0.72 0.28 rg ' +
      textLine('F2', 12, 76, 232, 'LUMINANCE-WEIGHTED 35MM FILM GRAIN') +
      ' Q',
    'q 0.86 0.89 0.94 rg',
    textLine(
      'F1',
      11,
      76,
      206,
      'Viewer generates organic silver-halide grain weighted by pixel luminance:',
    ),
    textLine(
      'F1',
      11,
      76,
      186,
      'strongest across midtones, naturally restrained in pure shadows and specular highlights.',
    ),
    textLine(
      'F1',
      11,
      76,
      162,
      'Switch between Fine 35mm, Coarse 16mm, Monochrome, and Color Dye Grain.',
    ),
    'Q',
    'q 0.5 0.53 0.58 rg ' + textLine('F1', 9, 56, 42, 'Page 3 of 4  |  Field Guide') + ' Q',
  ].join('\n');

  const ruledLines = Array.from({ length: 14 }, (_, idx) =>
    rule(56, 616 - idx * 34, 556, 616 - idx * 34, '0.86 0.88 0.92', 0.75),
  );
  const p4 = [
    'q 0.45 0.48 0.55 rg ' + textLine('F2', 10, 56, 738, 'SECTION 03  |  SANDBOX SHEET') + ' Q',
    'q 0.10 0.12 0.16 rg ' + textLine('F2', 24, 56, 704, 'Annotations & Sketch Pad') + ' Q',
    rule(56, 686, 556, 686, '0.24 0.66 0.46', 2),
    'q 0.34 0.38 0.44 rg ' +
      textLine(
        'F1',
        11,
        56,
        654,
        'Use Pen, Highlighter, Shapes, Text, Redact, or Signature tools on this page.',
      ) +
      ' Q',
    ...ruledLines,
    'q 0.5 0.53 0.58 rg ' + textLine('F1', 9, 56, 42, 'Page 4 of 4  |  Field Guide') + ' Q',
  ].join('\n');

  return [
    { id: 'fg-1', width: W, height: H, rotation: 0, stream: p1, markup: [] },
    { id: 'fg-2', width: W, height: H, rotation: 0, stream: p2, markup: [] },
    { id: 'fg-3', width: W, height: H, rotation: 0, stream: p3, markup: [] },
    { id: 'fg-4', width: W, height: H, rotation: 0, stream: p4, markup: [] },
  ];
}

function designReviewPages(): readonly PdfPageModel[] {
  const p1 = [
    rectFill(0, 684, W, 108, '0.10 0.14 0.24'),
    'q 1 1 1 rg ' + textLine('F2', 26, 56, 734, 'Design Review 2026') + ' Q',
    'q 0.68 0.78 0.94 rg ' +
      textLine('F1', 12, 56, 708, 'Renderer Parity, Liquid Glass Chrome & Media Pipeline') +
      ' Q',
    'q 0.14 0.16 0.20 rg ' + textLine('F2', 15, 56, 636, 'Executive Summary') + ' Q',
    'q 0.24 0.26 0.32 rg',
    textLine(
      'F1',
      11,
      56,
      610,
      'All shell components compile from a single TypeScript IR into Browser DOM,',
    ),
    textLine(
      'F1',
      11,
      56,
      592,
      'KazumiGX WebAssembly GPU/CPU surfaces, and native desktop windows.',
    ),
    'Q',
    rectFill(56, 456, 154, 96, '0.94 0.97 1.0'),
    rectStroke(56, 456, 154, 96, '0.72 0.84 0.98', 1),
    'q 0.08 0.36 0.82 rg ' + textLine('F2', 26, 74, 506, '60 fps') + ' Q',
    'q 0.28 0.32 0.40 rg ' + textLine('F1', 10, 74, 480, 'Canvas grading & playback') + ' Q',

    rectFill(229, 456, 154, 96, '0.95 0.99 0.96'),
    rectStroke(229, 456, 154, 96, '0.72 0.90 0.78', 1),
    'q 0.12 0.56 0.30 rg ' + textLine('F2', 26, 247, 506, '100%') + ' Q',
    'q 0.28 0.32 0.40 rg ' + textLine('F1', 10, 247, 480, 'Offline PDF read & write') + ' Q',

    rectFill(402, 456, 154, 96, '1.0 0.97 0.93'),
    rectStroke(402, 456, 154, 96, '0.96 0.82 0.62', 1),
    'q 0.78 0.42 0.06 rg ' + textLine('F2', 26, 420, 506, '12') + ' Q',
    'q 0.28 0.32 0.40 rg ' + textLine('F1', 10, 420, 480, 'Curated film color presets') + ' Q',

    'q 0.14 0.16 0.20 rg ' + textLine('F2', 15, 56, 404, 'Review Checklist') + ' Q',
    'q 0.22 0.24 0.28 rg',
    textLine(
      'F1',
      11,
      56,
      378,
      '[x]  Thumbnails render across Grid, List, Columns, and Gallery views',
    ),
    textLine(
      'F1',
      11,
      56,
      356,
      '[x]  Spacebar opens Quick View with spring scale & keyboard navigation',
    ),
    textLine(
      'F1',
      11,
      56,
      334,
      '[x]  Viewer edits images with filters, film grain, crop, rotate & markup',
    ),
    textLine(
      'F1',
      11,
      56,
      312,
      '[x]  PDF pages support reorder, rotation, annotations, search & export',
    ),
    'Q',
    'q 0.5 0.53 0.58 rg ' + textLine('F1', 9, 56, 42, 'Page 1 of 3  |  Design Review 2026') + ' Q',
  ].join('\n');

  const p2 = [
    'q 0.45 0.48 0.55 rg ' + textLine('F2', 10, 56, 738, 'ARCHITECTURE DIAGRAM') + ' Q',
    'q 0.10 0.12 0.16 rg ' + textLine('F2', 22, 56, 706, 'Media & Renderer Pipeline') + ' Q',
    rule(56, 688, 556, 688, '0.84 0.86 0.90', 1),
    rectFill(180, 586, 252, 58, '0.11 0.34 0.78'),
    'q 1 1 1 rg ' + textLine('F2', 13, 214, 610, 'VirtualDisk / Host Filesystem') + ' Q',
    rule(306, 586, 306, 540, '0.35 0.40 0.48', 2),
    rectFill(86, 476, 180, 64, '0.94 0.96 0.99'),
    rectStroke(86, 476, 180, 64, '0.20 0.46 0.86', 1.5),
    'q 0.12 0.20 0.36 rg ' + textLine('F2', 12, 118, 512, 'Files + Quick View') + ' Q',
    'q 0.36 0.42 0.50 rg ' + textLine('F1', 10, 114, 494, 'Thumbnails & Space HUD') + ' Q',
    rectFill(346, 476, 180, 64, '0.99 0.96 0.92'),
    rectStroke(346, 476, 180, 64, '0.88 0.52 0.14', 1.5),
    'q 0.36 0.20 0.06 rg ' + textLine('F2', 12, 392, 512, 'Viewer Studio') + ' Q',
    'q 0.50 0.36 0.22 rg ' + textLine('F1', 10, 366, 494, 'Photo Lab, Video & PDF') + ' Q',
    rule(176, 476, 306, 412, '0.35 0.40 0.48', 1.5),
    rule(436, 476, 306, 412, '0.35 0.40 0.48', 1.5),
    rectFill(140, 344, 332, 68, '0.10 0.13 0.18'),
    'q 0.96 0.76 0.32 rg ' + textLine('F2', 13, 198, 384, 'KazumiGX WASM  &  Browser DOM') + ' Q',
    'q 0.76 0.80 0.88 rg ' +
      textLine('F1', 10, 178, 362, 'Unified CanvasSurface, Image & Motion Layers') +
      ' Q',
    'q 0.5 0.53 0.58 rg ' + textLine('F1', 9, 56, 42, 'Page 2 of 3  |  Design Review 2026') + ' Q',
  ].join('\n');

  const p3 = [
    'q 0.45 0.48 0.55 rg ' + textLine('F2', 10, 56, 738, 'APPROVAL & SIGN-OFF') + ' Q',
    'q 0.10 0.12 0.16 rg ' + textLine('F2', 22, 56, 706, 'Release Sign-Off Sheet') + ' Q',
    rule(56, 688, 556, 688, '0.84 0.86 0.90', 1),
    'q 0.22 0.24 0.28 rg',
    textLine('F1', 11, 56, 646, 'Project:       KazumiGX Desktop Shell  —  Viewer & Quick View'),
    textLine('F1', 11, 56, 622, 'Version:       0.1.0-alpha.0'),
    textLine('F1', 11, 56, 598, 'Status:        Ready for Interactive Verification'),
    'Q',
    rectFill(56, 376, 500, 168, '0.98 0.98 0.99'),
    rectStroke(56, 376, 500, 168, '0.80 0.83 0.88', 1),
    'q 0.42 0.46 0.52 rg ' +
      textLine('F2', 10, 74, 520, 'REVIEWER SIGNATURE  (OPEN MARKUP -> SIGNATURE TO SIGN HERE)') +
      ' Q',
    rule(74, 422, 380, 422, '0.32 0.36 0.44', 1),
    rule(410, 422, 536, 422, '0.32 0.36 0.44', 1),
    'q 0.45 0.48 0.54 rg ' +
      textLine('F1', 9, 74, 404, 'Authorized Signature') +
      ' ' +
      textLine('F1', 9, 410, 404, 'Date') +
      ' Q',
    'q 0.5 0.53 0.58 rg ' + textLine('F1', 9, 56, 42, 'Page 3 of 3  |  Design Review 2026') + ' Q',
  ].join('\n');

  return [
    { id: 'dr-1', width: W, height: H, rotation: 0, stream: p1, markup: [] },
    { id: 'dr-2', width: W, height: H, rotation: 0, stream: p2, markup: [] },
    { id: 'dr-3', width: W, height: H, rotation: 0, stream: p3, markup: [] },
  ];
}

function brochurePages(): readonly PdfPageModel[] {
  const p1 = [
    rectFill(0, 0, W, H, '0.98 0.97 0.94'),
    rectFill(48, 396, 516, 344, '0.12 0.24 0.36'),
    rectFill(92, 444, 180, 240, '0.94 0.62 0.22'),
    rectFill(252, 484, 240, 200, '0.24 0.68 0.72'),
    'q 0.10 0.12 0.16 rg ' + textLine('F2', 38, 48, 326, 'STUDIO MONOGRAPH') + ' Q',
    'q 0.38 0.40 0.46 rg ' +
      textLine('F4', 16, 48, 294, 'Light, Materiality & Precision Typography in Digital Space') +
      ' Q',
    rule(48, 272, 564, 272, '0.14 0.16 0.20', 1.5),
    'q 0.26 0.28 0.32 rg',
    textLine('F1', 11, 48, 240, 'Issue 04  —  Winter 2026'),
    textLine('F1', 11, 48, 218, 'Curated prints, glass shaders, and interactive paper documents.'),
    'Q',
    'q 0.5 0.53 0.58 rg ' + textLine('F1', 9, 48, 42, 'Page 1 of 2  |  Studio Brochure') + ' Q',
  ].join('\n');

  const p2 = [
    rectFill(0, 0, W, H, '0.98 0.97 0.94'),
    'q 0.10 0.12 0.16 rg ' + textLine('F2', 22, 48, 718, 'Print & Display Specifications') + ' Q',
    rule(48, 700, 564, 700, '0.78 0.76 0.72', 1),
    'q 0.22 0.24 0.28 rg',
    textLine('F3', 11, 48, 662, 'Format       US Letter (612 x 792 pt)'),
    textLine('F3', 11, 48, 638, 'Color Space  sRGB / Display P3'),
    textLine('F3', 11, 48, 614, 'Renderer     KazumiGX WASM + Browser DOM'),
    textLine('F3', 11, 48, 590, 'Export       Standard PDF 1.4 with vector markup'),
    'Q',
    'q 0.5 0.53 0.58 rg ' + textLine('F1', 9, 48, 42, 'Page 2 of 2  |  Studio Brochure') + ' Q',
  ].join('\n');

  return [
    { id: 'sb-1', width: W, height: H, rotation: 0, stream: p1, markup: [] },
    { id: 'sb-2', width: W, height: H, rotation: 0, stream: p2, markup: [] },
  ];
}

export function buildSamplePdf(kind: 'field-guide' | 'design-review' | 'brochure'): Uint8Array {
  const docs: Readonly<Record<typeof kind, PdfDocumentModel>> = {
    'field-guide': {
      title: 'Desktop Field Guide',
      author: 'KazumiGX Studio',
      subject: 'Quick View, Photo Grading, Film Grain & PDF Editing',
      pages: fieldGuidePages(),
    },
    'design-review': {
      title: 'Design Review 2026',
      author: 'Architecture Group',
      subject: 'Renderer Parity & Media Pipeline',
      pages: designReviewPages(),
    },
    brochure: {
      title: 'Studio Monograph',
      author: 'Design Lab',
      subject: 'Light, Materiality & Typography',
      pages: brochurePages(),
    },
  };
  return writePdf(docs[kind]);
}
