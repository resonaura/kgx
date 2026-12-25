/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { joinRuns } from '../model/runs.js';
import {
  ruleBlock,
  tableBlock,
  textBlock,
  type Alignment,
  type Block,
  type BlockKind,
  type FontFamily,
  type Highlight,
  type Marks,
  type Run,
  type TextColor,
} from '../model/types.js';
import {
  escapeXml,
  parseXml,
  xmlChildren,
  xmlDescendants,
  xmlFirst,
  type XmlElement,
} from './xml.js';
import { readZip, writeZip } from './zip.js';

/**
 * OpenDocument Text (`.odt`) reader and writer (ODF 1.2).
 * Native Linux / LibreOffice rich document format alongside `.docx` and `.rtf`.
 */

const HIGHLIGHT_HEX: Readonly<Record<Highlight, string>> = {
  gold: '#ffe08a',
  pink: '#ffc2dd',
  orange: '#ffd0a8',
  mint: '#b9f0da',
  blue: '#bfdcff',
};

const TEXT_COLOR_HEX: Readonly<Record<Exclude<TextColor, 'default'>, string>> = {
  muted: '#6e7380',
  red: '#dc3a34',
  orange: '#e1761c',
  amber: '#c49112',
  green: '#2e9e56',
  teal: '#1c98a0',
  blue: '#2674e8',
  violet: '#864ede',
  pink: '#d83e8e',
};

interface OdtStyle {
  readonly marks: Marks;
  readonly align?: Alignment;
  readonly indent?: number;
}

function parseStylesMap(roots: readonly (XmlElement | null)[]): Map<string, OdtStyle> {
  const styles = new Map<string, OdtStyle>();
  for (const root of roots) {
    if (!root) continue;
    for (const styleEl of xmlDescendants(root, 'style')) {
      const name = styleEl.attrs.name;
      if (!name) continue;
      const marks: Record<string, unknown> = {};
      const tp = xmlFirst(styleEl, 'text-properties');
      if (tp) {
        const fw = tp.attrs['font-weight'];
        if (fw === 'bold' || Number(fw) >= 600) marks.bold = true;
        if (tp.attrs['font-style'] === 'italic' || tp.attrs['font-style'] === 'oblique') {
          marks.italic = true;
        }
        const ul = tp.attrs['text-underline-style'];
        if (ul && ul !== 'none') marks.underline = true;
        const st = tp.attrs['text-line-through-style'];
        if (st && st !== 'none') marks.strike = true;
        const color = tp.attrs.color;
        if (color && /^#[0-9a-fA-F]{6}$/.test(color) && color.toLowerCase() !== '#000000') {
          marks.customColor = color.toLowerCase();
        }
        const bg = tp.attrs['background-color'];
        if (bg && bg !== 'transparent') marks.highlight = 'gold';
        const fs = tp.attrs['font-size'];
        const match = fs ? /^(\d+(?:\.\d+)?)(pt|px)/.exec(fs) : null;
        if (match?.[1]) {
          const val = Math.round(Number(match[1]));
          if (val >= 8 && val <= 72 && val !== 12 && val !== 14) marks.size = val;
        }
        const fontName = (tp.attrs['font-name'] ?? tp.attrs['font-family'] ?? '').toLowerCase();
        if (/mono|courier|menlo|consolas|fira/.test(fontName))
          marks.font = 'mono' satisfies FontFamily;
        else if (/serif|georgia|times/.test(fontName)) marks.font = 'display' satisfies FontFamily;
      }

      let align: Alignment | undefined;
      let indent: number | undefined;
      const pp = xmlFirst(styleEl, 'paragraph-properties');
      if (pp) {
        const ta = pp.attrs['text-align'];
        if (ta === 'center') align = 'center';
        else if (ta === 'end' || ta === 'right') align = 'right';
        const ml = pp.attrs['margin-left'];
        const mlMatch = ml ? /^(\d+(?:\.\d+)?)(cm|in|mm|pt)/.exec(ml) : null;
        if (mlMatch?.[1]) {
          const val = Number(mlMatch[1]);
          const pt =
            mlMatch[2] === 'in'
              ? val * 72
              : mlMatch[2] === 'cm'
                ? val * 28.35
                : mlMatch[2] === 'mm'
                  ? val * 2.835
                  : val;
          if (pt > 6) indent = Math.max(0, Math.min(8, Math.round(pt / 18)));
        }
      }

      styles.set(name, {
        marks: marks as Marks,
        ...(align ? { align } : {}),
        ...(indent !== undefined ? { indent } : {}),
      });
    }
  }
  return styles;
}

function collectOdtRuns(
  el: XmlElement,
  styles: Map<string, OdtStyle>,
  inherited: Marks,
): readonly Run[] {
  const runs: Run[] = [];
  for (const child of el.children) {
    if (child.kind === 'text') {
      if (child.value !== '') runs.push({ text: child.value, marks: inherited });
      continue;
    }
    if (child.local === 's') {
      const count = Math.max(1, Number(child.attrs.c ?? 1));
      runs.push({ text: ' '.repeat(count), marks: inherited });
    } else if (child.local === 'tab') {
      runs.push({ text: '\t', marks: inherited });
    } else if (child.local === 'line-break') {
      runs.push({ text: '\n', marks: inherited });
    } else if (child.local === 'span') {
      const style = child.attrs['style-name'] ? styles.get(child.attrs['style-name']) : undefined;
      runs.push(...collectOdtRuns(child, styles, { ...inherited, ...style?.marks }));
    } else if (child.local === 'a') {
      const href = child.attrs.href;
      const safe = href && /^https?:|^mailto:/i.test(href) ? href : undefined;
      runs.push(...collectOdtRuns(child, styles, safe ? { ...inherited, link: safe } : inherited));
    } else {
      runs.push(...collectOdtRuns(child, styles, inherited));
    }
  }
  return runs;
}

/** Reads an OpenDocument Text (`.odt`) binary archive into rich Editor blocks. */
export async function readOdt(bytes: Uint8Array): Promise<readonly Block[]> {
  const files = await readZip(bytes);
  const contentBytes = files.get('content.xml');
  if (!contentBytes) throw new Error('Invalid ODT archive: missing content.xml.');
  const decoder = new TextDecoder('utf-8');
  const contentRoot = parseXml(decoder.decode(contentBytes));
  if (!contentRoot) throw new Error('Could not parse ODT content.xml.');

  const stylesBytes = files.get('styles.xml');
  const stylesRoot = stylesBytes ? parseXml(decoder.decode(stylesBytes)) : null;
  const styles = parseStylesMap([stylesRoot, contentRoot]);

  const body = xmlFirst(contentRoot, 'body');
  const textRoot = body ? xmlFirst(body, 'text') : contentRoot;
  if (!textRoot) return [textBlock('body')];

  const blocks: Block[] = [];

  const visitContainer = (
    container: XmlElement,
    listKind: 'bullet' | 'number' | null,
    listDepth: number,
  ): void => {
    for (const child of container.children) {
      if (child.kind !== 'element') continue;
      if (child.local === 'h' || child.local === 'p') {
        const styleName = child.attrs['style-name'];
        const style = styleName ? styles.get(styleName) : undefined;
        let kind: BlockKind = listKind ?? 'body';
        if (child.local === 'h') {
          const level = Number(child.attrs['outline-level'] ?? 1);
          kind =
            level === 1 ? 'title' : level === 2 ? 'heading' : level === 3 ? 'subheading' : 'h3';
        }
        const runs = joinRuns(collectOdtRuns(child, styles, style?.marks ?? {}));
        blocks.push(
          textBlock(kind, runs, {
            align: style?.align ?? 'left',
            indent: listKind ? Math.max(0, listDepth - 1) : (style?.indent ?? 0),
          }),
        );
      } else if (child.local === 'list') {
        for (const item of xmlChildren(child, 'list-item')) {
          visitContainer(item, 'bullet', listDepth + 1);
        }
      } else if (child.local === 'table') {
        const rows: string[][] = [];
        for (const row of xmlDescendants(child, 'table-row')) {
          const cells = xmlChildren(row, 'table-cell').map((cell) =>
            xmlChildren(cell, 'p')
              .map((p) =>
                collectOdtRuns(p, styles, {})
                  .map((r) => r.text)
                  .join(''),
              )
              .join('\n')
              .trim(),
          );
          if (cells.length > 0) rows.push(cells);
        }
        if (rows.length > 0) {
          const cols = Math.max(1, ...rows.map((r) => r.length));
          blocks.push(
            tableBlock(
              rows.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? '')),
              rows.length > 1,
            ),
          );
        }
      } else if (child.local === 'section') {
        visitContainer(child, listKind, listDepth);
      }
    }
  };

  visitContainer(textRoot, null, 0);
  return blocks.length > 0 ? blocks : [textBlock('body')];
}

function encodeOdtText(text: string): string {
  return escapeXml(text).replaceAll('\t', '<text:tab/>').replaceAll('\n', '<text:line-break/>');
}

/** Serializes Editor blocks into an ODF 1.2 compliant `.odt` archive. */
export async function writeOdt(blocks: readonly Block[], title = 'Document'): Promise<Uint8Array> {
  const autoStyles: string[] = [];
  const textStyleIds = new Map<string, string>();
  const paraStyleIds = new Map<string, string>();

  const getTextStyle = (marks: Marks): string | null => {
    const attrs: string[] = [];
    if (marks.bold) attrs.push('fo:font-weight="bold"');
    if (marks.italic) attrs.push('fo:font-style="italic"');
    if (marks.underline || marks.link) {
      attrs.push('style:text-underline-style="solid" style:text-underline-width="auto"');
    }
    if (marks.strike) attrs.push('style:text-line-through-style="solid"');
    if (marks.size) attrs.push(`fo:font-size="${marks.size}pt"`);
    if (marks.customColor) attrs.push(`fo:color="${escapeXml(marks.customColor)}"`);
    else if (marks.color && marks.color !== 'default') {
      attrs.push(`fo:color="${TEXT_COLOR_HEX[marks.color]}"`);
    }
    if (marks.highlight) attrs.push(`fo:background-color="${HIGHLIGHT_HEX[marks.highlight]}"`);
    if (marks.code || marks.font === 'mono') attrs.push('fo:font-family="Menlo"');
    else if (marks.font === 'display') attrs.push('fo:font-family="Georgia"');
    if (attrs.length === 0) return null;
    const key = attrs.join(' ');
    const existing = textStyleIds.get(key);
    if (existing) return existing;
    const id = `T${textStyleIds.size + 1}`;
    textStyleIds.set(key, id);
    autoStyles.push(
      `<style:style style:name="${id}" style:family="text"><style:text-properties ${key}/></style:style>`,
    );
    return id;
  };

  const getParaStyle = (align: Alignment, indent: number): string | null => {
    const attrs: string[] = [];
    if (align !== 'left') attrs.push(`fo:text-align="${align === 'right' ? 'end' : 'center'}"`);
    if (indent > 0) attrs.push(`fo:margin-left="${(indent * 0.7).toFixed(2)}cm"`);
    if (attrs.length === 0) return null;
    const key = attrs.join(' ');
    const existing = paraStyleIds.get(key);
    if (existing) return existing;
    const id = `P${paraStyleIds.size + 1}`;
    paraStyleIds.set(key, id);
    autoStyles.push(
      `<style:style style:name="${id}" style:family="paragraph"><style:paragraph-properties ${key}/></style:style>`,
    );
    return id;
  };

  const body: string[] = [];
  for (const block of blocks) {
    if (block.type === 'rule') {
      body.push('<text:p>────────────────────────────────</text:p>');
      continue;
    }
    if (block.type === 'table') {
      const cols = Math.max(1, block.rows[0]?.length ?? 1);
      const colDefs = `<table:table-column table:number-columns-repeated="${cols}"/>`;
      const rows = block.rows
        .map(
          (row) =>
            `<table:table-row>${row
              .map(
                (cell) =>
                  `<table:table-cell office:value-type="string"><text:p>${encodeOdtText(cell)}</text:p></table:table-cell>`,
              )
              .join('')}</table:table-row>`,
        )
        .join('');
      body.push(`<table:table>${colDefs}${rows}</table:table>`);
      continue;
    }

    const pStyle = getParaStyle(block.align, block.indent);
    const styleAttr = pStyle ? ` text:style-name="${pStyle}"` : '';
    const runsXml = block.runs
      .map((run) => {
        const tStyle = getTextStyle(run.marks);
        const content = encodeOdtText(run.text);
        const span = tStyle
          ? `<text:span text:style-name="${tStyle}">${content}</text:span>`
          : content;
        return run.marks.link
          ? `<text:a xlink:type="simple" xlink:href="${escapeXml(run.marks.link)}">${span}</text:a>`
          : span;
      })
      .join('');

    if (
      block.kind === 'title' ||
      block.kind === 'heading' ||
      block.kind === 'subheading' ||
      block.kind === 'h3'
    ) {
      const level =
        block.kind === 'title'
          ? 1
          : block.kind === 'heading'
            ? 2
            : block.kind === 'subheading'
              ? 3
              : 4;
      body.push(`<text:h text:outline-level="${level}"${styleAttr}>${runsXml}</text:h>`);
    } else if (block.kind === 'bullet' || block.kind === 'dash' || block.kind === 'number') {
      body.push(
        `<text:list><text:list-item><text:p${styleAttr}>${runsXml}</text:p></text:list-item></text:list>`,
      );
    } else {
      const prefix = block.kind === 'check' ? (block.checked ? '☑ ' : '☐ ') : '';
      body.push(`<text:p${styleAttr}>${prefix}${runsXml}</text:p>`);
    }
  }

  const encoder = new TextEncoder();
  const mimetype = 'application/vnd.oasis.opendocument.text';
  const manifestXml = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="${mimetype}"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;

  const metaXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2">
  <office:meta><dc:title>${escapeXml(title)}</dc:title></office:meta>
</office:document-meta>`;

  const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  xmlns:xlink="http://www.w3.org/1999/xlink"
  office:version="1.2">
  <office:automatic-styles>
    ${autoStyles.join('\n    ')}
  </office:automatic-styles>
  <office:body><office:text>
    ${body.join('\n    ')}
  </office:text></office:body>
</office:document-content>`;

  return writeZip([
    { name: 'mimetype', data: encoder.encode(mimetype), store: true },
    { name: 'META-INF/manifest.xml', data: encoder.encode(manifestXml) },
    { name: 'meta.xml', data: encoder.encode(metaXml) },
    { name: 'content.xml', data: encoder.encode(contentXml) },
  ]);
}

export { ruleBlock };
