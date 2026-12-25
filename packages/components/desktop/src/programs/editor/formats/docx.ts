/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { joinRuns } from '../model/runs.js';
import {
  ruleBlock,
  tableBlock,
  textBlock,
  type Alignment,
  type Block,
  type BlockKind,
  type Highlight,
  type LineSpacing,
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
  xmlText,
  type XmlElement,
} from './xml.js';
import { readZip, writeZip } from './zip.js';

/**
 * Office Open XML (`.docx`) reader and writer.
 * Reads & writes `word/document.xml`, `word/styles.xml`, `word/numbering.xml`, and hyperlinks.
 */

const WORD_HIGHLIGHT_MAP: Readonly<Record<string, Highlight>> = {
  yellow: 'gold',
  darkYellow: 'gold',
  magenta: 'pink',
  red: 'pink',
  darkRed: 'pink',
  green: 'mint',
  darkGreen: 'mint',
  cyan: 'blue',
  blue: 'blue',
  darkBlue: 'blue',
  darkCyan: 'mint',
};

const HIGHLIGHT_TO_WORD: Readonly<Record<Highlight, string>> = {
  gold: 'yellow',
  pink: 'magenta',
  orange: 'yellow',
  mint: 'green',
  blue: 'cyan',
};

const COLOR_HEX: Readonly<Record<Exclude<TextColor, 'default'>, string>> = {
  muted: '6E7380',
  red: 'DC3A34',
  orange: 'E1761C',
  amber: 'C49112',
  green: '2E9E56',
  teal: '1C98A0',
  blue: '2674E8',
  violet: '864EDE',
  pink: 'D83E8E',
};

function boolProp(el: XmlElement | undefined): boolean {
  if (!el) return false;
  const val = el.attrs.val?.toLowerCase();
  return val !== '0' && val !== 'false' && val !== 'none';
}

function parseRelationships(xml: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!xml) return map;
  const root = parseXml(xml);
  if (!root) return map;
  for (const rel of xmlDescendants(root, 'Relationship')) {
    const id = rel.attrs.Id;
    const target = rel.attrs.Target;
    if (id && target && /^https?:|^mailto:/i.test(target)) {
      map.set(id, target);
    }
  }
  return map;
}

function parseNumbering(xml: string | undefined): Map<string, 'bullet' | 'number'> {
  const result = new Map<string, 'bullet' | 'number'>();
  if (!xml) return result;
  const root = parseXml(xml);
  if (!root) return result;
  const abstractFormats = new Map<string, 'bullet' | 'number'>();
  for (const abs of xmlChildren(root, 'abstractNum')) {
    const id = abs.attrs.abstractNumId;
    const lvl = xmlFirst(abs, 'lvl');
    const fmt = lvl ? xmlFirst(lvl, 'numFmt')?.attrs.val : undefined;
    if (id) abstractFormats.set(id, fmt === 'bullet' ? 'bullet' : 'number');
  }
  for (const num of xmlChildren(root, 'num')) {
    const id = num.attrs.numId;
    const absId = xmlFirst(num, 'abstractNumId')?.attrs.val;
    if (id && absId) {
      result.set(id, abstractFormats.get(absId) ?? 'bullet');
    }
  }
  return result;
}

function parseRunProps(rPr: XmlElement | undefined, link?: string): Marks {
  const marks: Record<string, unknown> = {};
  if (link) marks.link = link;
  if (!rPr) return marks as Marks;
  if (boolProp(xmlFirst(rPr, 'b'))) marks.bold = true;
  if (boolProp(xmlFirst(rPr, 'i'))) marks.italic = true;
  if (boolProp(xmlFirst(rPr, 'u'))) marks.underline = true;
  if (boolProp(xmlFirst(rPr, 'strike')) || boolProp(xmlFirst(rPr, 'dstrike'))) marks.strike = true;

  const sz = xmlFirst(rPr, 'sz')?.attrs.val;
  if (sz && /^\d+$/.test(sz)) {
    const pt = Math.round(Number(sz) / 2);
    if (pt >= 8 && pt <= 72 && pt !== 11 && pt !== 12 && pt !== 14) marks.size = pt;
  }

  const color = xmlFirst(rPr, 'color')?.attrs.val;
  if (color && /^[0-9a-fA-F]{6}$/.test(color) && color.toLowerCase() !== '000000') {
    marks.customColor = `#${color.toLowerCase()}`;
  }

  const highlight = xmlFirst(rPr, 'highlight')?.attrs.val;
  if (highlight && highlight in WORD_HIGHLIGHT_MAP) {
    marks.highlight = WORD_HIGHLIGHT_MAP[highlight];
  }

  const fonts = xmlFirst(rPr, 'rFonts');
  const face = (fonts?.attrs.ascii ?? fonts?.attrs.hAnsi ?? fonts?.attrs.cs ?? '').toLowerCase();
  if (/mono|courier|menlo|monaco|consolas|fira|jetbrains/.test(face)) marks.font = 'mono';
  else if (/georgia|times|palatino|garamond|cambria|serif/.test(face)) marks.font = 'display';

  return marks as Marks;
}

function extractRun(runEl: XmlElement, link?: string): Run | null {
  const rPr = xmlFirst(runEl, 'rPr');
  const marks = parseRunProps(rPr, link);
  let text = '';
  for (const child of runEl.children) {
    if (child.kind !== 'element') continue;
    if (child.local === 't' || child.local === 'delText') text += xmlText(child);
    else if (child.local === 'tab') text += '\t';
    else if (child.local === 'br' || child.local === 'cr') text += '\n';
  }
  return text === '' ? null : { text, marks };
}

function kindFromStyle(styleName: string | undefined): { kind: BlockKind; quote: boolean } {
  const s = (styleName ?? '').toLowerCase();
  if (s === 'title') return { kind: 'title', quote: false };
  if (s === 'heading1' || s === 'heading 1') return { kind: 'heading', quote: false };
  if (s === 'heading2' || s === 'heading 2') return { kind: 'subheading', quote: false };
  if (/^heading\s*[3-6]$/.test(s)) return { kind: 'h3', quote: false };
  if (s.includes('quote')) return { kind: 'body', quote: true };
  if (s.includes('code') || s.includes('preformat')) return { kind: 'mono', quote: false };
  return { kind: 'body', quote: false };
}

function parseParagraph(
  p: XmlElement,
  rels: Map<string, string>,
  numbering: Map<string, 'bullet' | 'number'>,
): Block {
  const pPr = xmlFirst(p, 'pPr');
  const styleId = pPr ? xmlFirst(pPr, 'pStyle')?.attrs.val : undefined;
  let { kind, quote } = kindFromStyle(styleId);
  let align: Alignment = 'left';
  let indent = 0;
  let spacing: LineSpacing | undefined;

  if (pPr) {
    const jc = xmlFirst(pPr, 'jc')?.attrs.val;
    if (jc === 'center') align = 'center';
    else if (jc === 'right' || jc === 'end') align = 'right';

    const ind = xmlFirst(pPr, 'ind');
    const leftTwips = Number(ind?.attrs.left ?? ind?.attrs.start ?? 0);
    if (leftTwips > 0) indent = Math.max(0, Math.min(8, Math.round(leftTwips / 360)));

    const sp = xmlFirst(pPr, 'spacing');
    const lineVal = Number(sp?.attrs.line ?? 0);
    if (lineVal > 0) {
      const ratio = lineVal / 240;
      spacing =
        ratio >= 1.8 ? 2 : ratio >= 1.5 ? 1.6 : ratio >= 1.25 ? 1.4 : ratio >= 1.1 ? 1.15 : 1;
    }

    const numPr = xmlFirst(pPr, 'numPr');
    if (numPr) {
      const numId = xmlFirst(numPr, 'numId')?.attrs.val;
      const ilvl = Number(xmlFirst(numPr, 'ilvl')?.attrs.val ?? 0);
      kind = (numId ? numbering.get(numId) : undefined) ?? 'bullet';
      indent = Math.max(0, Math.min(8, ilvl));
    }
  }

  const runs: Run[] = [];
  for (const child of p.children) {
    if (child.kind !== 'element') continue;
    if (child.local === 'r') {
      const run = extractRun(child);
      if (run) runs.push(run);
    } else if (child.local === 'hyperlink') {
      const rId = child.attrs.id ?? child.attrs['r:id'];
      const href = rId ? rels.get(rId) : undefined;
      for (const r of xmlChildren(child, 'r')) {
        const run = extractRun(r, href);
        if (run) runs.push(run);
      }
    }
  }

  // Horizontal rule detection (empty paragraph with bottom border)
  const pBdr = pPr ? xmlFirst(pPr, 'pBdr') : undefined;
  if (runs.length === 0 && pBdr && xmlFirst(pBdr, 'bottom')) {
    return ruleBlock();
  }

  return textBlock(kind, joinRuns(runs), {
    align,
    indent,
    quote,
    ...(spacing ? { spacing } : {}),
  });
}

function parseTable(tbl: XmlElement): Block {
  const rows: string[][] = [];
  for (const tr of xmlChildren(tbl, 'tr')) {
    const cells: string[] = [];
    for (const tc of xmlChildren(tr, 'tc')) {
      const parts = xmlChildren(tc, 'p').map((p) =>
        xmlDescendants(p, 't')
          .map((t) => xmlText(t))
          .join(''),
      );
      cells.push(parts.join('\n').trim());
    }
    if (cells.length > 0) rows.push(cells);
  }
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const normalized =
    rows.length > 0 ? rows.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? '')) : [['']];
  return tableBlock(normalized, normalized.length > 1);
}

/** Reads a `.docx` binary buffer into rich Editor blocks. */
export async function readDocx(bytes: Uint8Array): Promise<readonly Block[]> {
  const files = await readZip(bytes);
  const docBytes = files.get('word/document.xml');
  if (!docBytes) throw new Error('Invalid DOCX archive: missing word/document.xml.');
  const decoder = new TextDecoder('utf-8');
  const root = parseXml(decoder.decode(docBytes));
  if (!root) throw new Error('Could not parse word/document.xml.');

  const relsBytes = files.get('word/_rels/document.xml.rels');
  const rels = parseRelationships(relsBytes ? decoder.decode(relsBytes) : undefined);

  const numBytes = files.get('word/numbering.xml');
  const numbering = parseNumbering(numBytes ? decoder.decode(numBytes) : undefined);

  const body = xmlFirst(root, 'body') ?? root;
  const blocks: Block[] = [];
  for (const child of body.children) {
    if (child.kind !== 'element') continue;
    if (child.local === 'p') blocks.push(parseParagraph(child, rels, numbering));
    else if (child.local === 'tbl') blocks.push(parseTable(child));
  }
  return blocks.length > 0 ? blocks : [textBlock('body')];
}

const STYLE_IDS: Readonly<Partial<Record<BlockKind, string>>> = {
  title: 'Title',
  heading: 'Heading1',
  subheading: 'Heading2',
  h3: 'Heading3',
  mono: 'Code',
};

function renderRunXml(run: Run): string {
  const m = run.marks;
  const rPr: string[] = [];
  if (m.bold) rPr.push('<w:b/>');
  if (m.italic) rPr.push('<w:i/>');
  if (m.underline || m.link) rPr.push('<w:u w:val="single"/>');
  if (m.strike) rPr.push('<w:strike/>');
  if (m.size)
    rPr.push(
      `<w:sz w:val="${Math.round(m.size * 2)}"/><w:szCs w:val="${Math.round(m.size * 2)}"/>`,
    );
  if (m.customColor) {
    rPr.push(`<w:color w:val="${escapeXml(m.customColor.replace(/^#/, '').toUpperCase())}"/>`);
  } else if (m.color && m.color !== 'default') {
    rPr.push(`<w:color w:val="${COLOR_HEX[m.color]}"/>`);
  } else if (m.link) {
    rPr.push('<w:color w:val="2674E8"/>');
  }
  if (m.highlight) rPr.push(`<w:highlight w:val="${HIGHLIGHT_TO_WORD[m.highlight]}"/>`);
  if (m.code || m.font === 'mono') {
    rPr.push('<w:rFonts w:ascii="Menlo" w:hAnsi="Menlo" w:cs="Menlo"/>');
  } else if (m.font === 'display') {
    rPr.push('<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/>');
  }
  const propsXml = rPr.length > 0 ? `<w:rPr>${rPr.join('')}</w:rPr>` : '';
  const pieces = run.text.split('\n').map((line) =>
    line
      .split('\t')
      .map((seg) => `<w:t xml:space="preserve">${escapeXml(seg)}</w:t>`)
      .join('<w:tab/>'),
  );
  return `<w:r>${propsXml}${pieces.join('<w:br/>')}</w:r>`;
}

/** Serializes Editor blocks into a genuine `.docx` WordprocessingML archive. */
export async function writeDocx(blocks: readonly Block[], title = 'Document'): Promise<Uint8Array> {
  const linkRels: { id: string; url: string }[] = [];
  const registerLink = (url: string): string => {
    const existing = linkRels.find((r) => r.url === url);
    if (existing) return existing.id;
    const id = `rId${linkRels.length + 3}`;
    linkRels.push({ id, url });
    return id;
  };

  const bodyXml: string[] = [];
  for (const block of blocks) {
    if (block.type === 'rule') {
      bodyXml.push(
        '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CCCCCC"/></w:pBdr></w:pPr></w:p>',
      );
      continue;
    }
    if (block.type === 'table') {
      const trs = block.rows
        .map((row, rowIdx) => {
          const tcs = row
            .map((cell) => {
              const bold = block.headerRow && rowIdx === 0 ? '<w:rPr><w:b/></w:rPr>' : '';
              return `<w:tc><w:p><w:r>${bold}<w:t xml:space="preserve">${escapeXml(cell)}</w:t></w:r></w:p></w:tc>`;
            })
            .join('');
          return `<w:tr>${tcs}</w:tr>`;
        })
        .join('');
      bodyXml.push(
        `<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CCCCCC"/><w:left w:val="single" w:sz="4" w:color="CCCCCC"/><w:bottom w:val="single" w:sz="4" w:color="CCCCCC"/><w:right w:val="single" w:sz="4" w:color="CCCCCC"/><w:insideH w:val="single" w:sz="4" w:color="CCCCCC"/><w:insideV w:val="single" w:sz="4" w:color="CCCCCC"/></w:tblBorders></w:tblPr>${trs}</w:tbl>`,
      );
      continue;
    }

    const pPr: string[] = [];
    const styleId = block.quote ? 'Quote' : STYLE_IDS[block.kind];
    if (styleId) pPr.push(`<w:pStyle w:val="${styleId}"/>`);
    if (block.kind === 'bullet' || block.kind === 'dash' || block.kind === 'number') {
      const numId = block.kind === 'number' ? 2 : 1;
      pPr.push(`<w:numPr><w:ilvl w:val="${block.indent}"/><w:numId w:val="${numId}"/></w:numPr>`);
    } else if (block.indent > 0) {
      pPr.push(`<w:ind w:left="${block.indent * 360}"/>`);
    }
    if (block.align !== 'left') pPr.push(`<w:jc w:val="${block.align}"/>`);
    if (block.spacing && block.spacing !== 1.4) {
      pPr.push(`<w:spacing w:line="${Math.round(block.spacing * 240)}" w:lineRule="auto"/>`);
    }

    const prefix =
      block.kind === 'check'
        ? `<w:r><w:t xml:space="preserve">${block.checked ? '☑ ' : '☐ '}</w:t></w:r>`
        : '';

    const runsXml = block.runs
      .map((run) => {
        const xml = renderRunXml(run);
        if (run.marks.link) {
          const rId = registerLink(run.marks.link);
          return `<w:hyperlink r:id="${rId}">${xml}</w:hyperlink>`;
        }
        return xml;
      })
      .join('');

    const props = pPr.length > 0 ? `<w:pPr>${pPr.join('')}</w:pPr>` : '';
    bodyXml.push(`<w:p>${props}${prefix}${runsXml}</w:p>`);
  }

  const encoder = new TextEncoder();
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
  ${linkRels
    .map(
      ({ id, url }) =>
        `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(url)}" TargetMode="External"/>`,
    )
    .join('\n  ')}
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="48"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:sz w:val="38"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:rPr><w:i/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:rPr><w:rFonts w:ascii="Menlo" w:hAnsi="Menlo"/><w:sz w:val="24"/></w:rPr></w:style>
</w:styles>`;

  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum>
  <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body><!-- ${escapeXml(title)} -->
    ${bodyXml.join('\n    ')}
  </w:body>
</w:document>`;

  return writeZip([
    { name: '[Content_Types].xml', data: encoder.encode(contentTypes) },
    { name: '_rels/.rels', data: encoder.encode(rootRels) },
    { name: 'word/_rels/document.xml.rels', data: encoder.encode(docRels) },
    { name: 'word/styles.xml', data: encoder.encode(stylesXml) },
    { name: 'word/numbering.xml', data: encoder.encode(numberingXml) },
    { name: 'word/document.xml', data: encoder.encode(documentXml) },
  ]);
}
