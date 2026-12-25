/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Block, Highlight, TextColor } from '../model/types.js';

const HIGHLIGHT_RGB: Readonly<Record<Highlight, readonly [number, number, number]>> = {
  gold: [255, 224, 138],
  pink: [255, 194, 221],
  orange: [255, 208, 168],
  mint: [185, 240, 218],
  blue: [191, 220, 255],
};

const TEXT_COLOR_RGB: Readonly<
  Record<Exclude<TextColor, 'default'>, readonly [number, number, number]>
> = {
  muted: [130, 135, 145],
  red: [220, 58, 52],
  orange: [225, 118, 28],
  amber: [196, 145, 18],
  green: [46, 158, 86],
  teal: [28, 152, 160],
  blue: [38, 116, 232],
  violet: [134, 78, 222],
  pink: [216, 62, 142],
};

export function hexToRgb(hex: string): readonly [number, number, number] | null {
  const clean = hex.replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

export function nearestHighlight(hex: string): Highlight {
  const rgb = hexToRgb(hex);
  if (!rgb) return 'gold';
  let best: Highlight = 'gold';
  let bestDist = Infinity;
  for (const [name, target] of Object.entries(HIGHLIGHT_RGB) as [
    Highlight,
    readonly [number, number, number],
  ][]) {
    const dist = (rgb[0] - target[0]) ** 2 + (rgb[1] - target[1]) ** 2 + (rgb[2] - target[2]) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = name;
    }
  }
  return best;
}

function encodeRtfText(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 0x5c) out += '\\\\';
    else if (code === 0x7b) out += '\\{';
    else if (code === 0x7d) out += '\\}';
    else if (code === 0x09) out += '\\tab ';
    else if (code === 0x0a) out += '\\line ';
    else if (code >= 0x20 && code < 0x80) out += text[i]!;
    else {
      const signed = code > 32_767 ? code - 65_536 : code;
      out += `\\u${signed}?`;
    }
  }
  return out;
}

/** Serializes Editor blocks into standards-compliant RTF 1.9 readable by TextEdit, Word, and LibreOffice. */
export function writeRtf(blocks: readonly Block[], title = 'Document'): string {
  const palette: (readonly [number, number, number])[] = [];
  const colorIndex = (rgb: readonly [number, number, number]): number => {
    const found = palette.findIndex(([r, g, b]) => r === rgb[0] && g === rgb[1] && b === rgb[2]);
    if (found >= 0) return found + 1;
    palette.push(rgb);
    return palette.length;
  };

  const kindSize: Readonly<Record<string, number>> = {
    title: 24,
    heading: 19,
    subheading: 16,
    h3: 15,
    mono: 12,
    body: 14,
  };

  let numberCounter = 0;
  const bodyParts: string[] = [];

  for (const block of blocks) {
    if (block.type === 'rule') {
      numberCounter = 0;
      bodyParts.push('\\pard\\brdrb\\brdrs\\brdrw10\\brsp20 \\par');
      continue;
    }
    if (block.type === 'table') {
      numberCounter = 0;
      const colWidth = 2800;
      for (const row of block.rows) {
        const defs = row.map((_, idx) => `\\cellx${(idx + 1) * colWidth}`).join('');
        const cells = row.map((cell) => `\\pard\\intbl ${encodeRtfText(cell)}\\cell`).join('');
        bodyParts.push(`\\trowd\\trgaph108${defs}${cells}\\row`);
      }
      continue;
    }

    if (block.kind === 'number') numberCounter += 1;
    else numberCounter = 0;

    const alignCmd = block.align === 'center' ? '\\qc' : block.align === 'right' ? '\\qr' : '\\ql';
    const indentCmd = block.indent > 0 ? `\\li${block.indent * 360}` : '';
    const spacingCmd =
      block.spacing && block.spacing !== 1.4
        ? `\\sl${Math.round(block.spacing * 240)}\\slmult1`
        : '';

    const prefix =
      block.kind === 'bullet'
        ? '• '
        : block.kind === 'dash'
          ? '– '
          : block.kind === 'number'
            ? `${numberCounter}. `
            : block.kind === 'check'
              ? block.checked
                ? '☑ '
                : '☐ '
              : '';

    const baseSize = kindSize[block.kind] ?? 14;
    const baseBold =
      block.kind === 'title' || block.kind === 'heading' || block.kind === 'subheading';
    const baseFont = block.kind === 'mono' ? 2 : 0;

    const runParts = block.runs.map((run) => {
      const m = run.marks;
      const cmds: string[] = [];
      const fontIdx = m.code || m.font === 'mono' ? 2 : m.font === 'display' ? 1 : baseFont;
      if (fontIdx !== 0) cmds.push(`\\f${fontIdx}`);
      const pt = m.size ?? baseSize;
      cmds.push(`\\fs${Math.round(pt * 2)}`);
      if (baseBold || m.bold) cmds.push('\\b');
      if (m.italic) cmds.push('\\i');
      if (m.underline || m.link) cmds.push('\\ul');
      if (m.strike) cmds.push('\\strike');
      if (m.customColor) {
        const rgb = hexToRgb(m.customColor);
        if (rgb) cmds.push(`\\cf${colorIndex(rgb)}`);
      } else if (m.color && m.color !== 'default') {
        cmds.push(`\\cf${colorIndex(TEXT_COLOR_RGB[m.color])}`);
      }
      if (m.highlight) {
        cmds.push(`\\highlight${colorIndex(HIGHLIGHT_RGB[m.highlight])}`);
      }
      const encoded = encodeRtfText(run.text);
      const inner = `{${cmds.join('')} ${encoded}}`;
      if (m.link) {
        return `{\\field{\\*\\fldinst HYPERLINK "${encodeRtfText(m.link)}"}{\\fldrslt ${inner}}}`;
      }
      return inner;
    });

    const prefixPart = prefix
      ? `{${baseFont ? `\\f${baseFont}` : ''}\\fs${baseSize * 2} ${encodeRtfText(prefix)}}`
      : '';
    bodyParts.push(
      `\\pard${alignCmd}${indentCmd}${spacingCmd} ${prefixPart}${runParts.join('')}\\par`,
    );
  }

  const colorTableRtf =
    palette.length > 0
      ? `{\\colortbl;${palette.map(([r, g, b]) => `\\red${r}\\green${g}\\blue${b};`).join('')}}`
      : '';

  return [
    '{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1',
    '{\\fonttbl{\\f0\\fswiss Helvetica Neue;}{\\f1\\froman Georgia;}{\\f2\\fmodern Menlo;}}',
    colorTableRtf,
    `{\\info{\\title ${encodeRtfText(title)}}}`,
    bodyParts.join('\n'),
    '}',
  ]
    .filter(Boolean)
    .join('\n');
}
