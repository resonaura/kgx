/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupItem, PdfDocumentModel, PdfPageModel } from './types.js';

const f = (n: number): string => (Number.isFinite(n) ? Number(n.toFixed(2)).toString() : '0');

function escapePdfText(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 40) out += '\\(';
    else if (code === 41) out += '\\)';
    else if (code === 92) out += '\\\\';
    else if (code === 10) out += '\\n';
    else if (code === 13) out += '\\r';
    else if (code === 9) out += '\\t';
    else if (code >= 32 && code <= 126) out += text[i];
    else out += '?';
  }
  return out;
}

function parseHexColor(color: string): readonly [number, number, number] {
  const hex = color.trim().replace(/^#/, '');
  if (hex.length === 3) {
    return [
      parseInt((hex[0] ?? '0') + (hex[0] ?? '0'), 16) / 255,
      parseInt((hex[1] ?? '0') + (hex[1] ?? '0'), 16) / 255,
      parseInt((hex[2] ?? '0') + (hex[2] ?? '0'), 16) / 255,
    ];
  }
  if (hex.length >= 6) {
    return [
      parseInt(hex.slice(0, 2), 16) / 255,
      parseInt(hex.slice(2, 4), 16) / 255,
      parseInt(hex.slice(4, 6), 16) / 255,
    ];
  }
  return [0.1, 0.1, 0.12];
}

function gsNameFor(opacity: number): string {
  const step = Math.max(10, Math.min(100, Math.round(opacity * 10) * 10));
  return `/GS${step}`;
}

/** Converts normalized Viewer markup items into standards-compliant PDF drawing operators. */
function compileMarkupToPdfStream(
  markup: readonly MarkupItem[],
  pageW: number,
  pageH: number,
): string {
  if (markup.length === 0) return '';
  const ops: string[] = ['% YuzuOS Viewer Markup'];
  const px = (nx: number): number => nx * pageW;
  const py = (ny: number): number => pageH - ny * pageH;

  for (const item of markup) {
    const [r, g, b] = parseHexColor(item.color);
    const alpha = Math.max(0.1, Math.min(1, item.opacity));
    ops.push('q');
    if (alpha < 0.98) ops.push(`${gsNameFor(alpha)} gs`);
    ops.push(`${f(r)} ${f(g)} ${f(b)} RG ${f(r)} ${f(g)} ${f(b)} rg`);
    ops.push('1 J 1 j');

    if (item.kind === 'pen' || item.kind === 'highlighter') {
      if (item.points.length >= 2) {
        const width =
          item.kind === 'highlighter' ? Math.max(8, item.strokeWidth * 3) : item.strokeWidth;
        ops.push(`${f(width)} w`);
        const first = item.points[0]!;
        ops.push(`${f(px(first.x))} ${f(py(first.y))} m`);
        for (let i = 1; i < item.points.length; i += 1) {
          const pt = item.points[i]!;
          ops.push(`${f(px(pt.x))} ${f(py(pt.y))} l`);
        }
        ops.push('S');
      }
    } else if (item.kind === 'redact') {
      const rx = px(Math.min(item.x, item.x + item.width));
      const rw = Math.abs(item.width) * pageW;
      const rh = Math.abs(item.height) * pageH;
      const ry = pageH - Math.max(item.y, item.y + item.height) * pageH;
      ops.push(`0.05 0.05 0.06 rg ${f(rx)} ${f(ry)} ${f(rw)} ${f(rh)} re f`);
    } else if (item.kind === 'rect') {
      const rx = px(Math.min(item.x, item.x + item.width));
      const rw = Math.abs(item.width) * pageW;
      const rh = Math.abs(item.height) * pageH;
      const ry = pageH - Math.max(item.y, item.y + item.height) * pageH;
      ops.push(
        `${f(item.strokeWidth)} w ${f(rx)} ${f(ry)} ${f(rw)} ${f(rh)} re ${item.filled ? 'B' : 'S'}`,
      );
    } else if (item.kind === 'ellipse') {
      const cx = px(item.x + item.width / 2);
      const cy = py(item.y + item.height / 2);
      const rx = (Math.abs(item.width) * pageW) / 2;
      const ry = (Math.abs(item.height) * pageH) / 2;
      const k = 0.5522847498;
      ops.push(
        `${f(item.strokeWidth)} w`,
        `${f(cx + rx)} ${f(cy)} m`,
        `${f(cx + rx)} ${f(cy + ry * k)} ${f(cx + rx * k)} ${f(cy + ry)} ${f(cx)} ${f(cy + ry)} c`,
        `${f(cx - rx * k)} ${f(cy + ry)} ${f(cx - rx)} ${f(cy + ry * k)} ${f(cx - rx)} ${f(cy)} c`,
        `${f(cx - rx)} ${f(cy - ry * k)} ${f(cx - rx * k)} ${f(cy - ry)} ${f(cx)} ${f(cy - ry)} c`,
        `${f(cx + rx * k)} ${f(cy - ry)} ${f(cx + rx)} ${f(cy - ry * k)} ${f(cx + rx)} ${f(cy)} c`,
        item.filled ? 'B' : 'S',
      );
    } else if (item.kind === 'line' || item.kind === 'arrow') {
      const x1 = px(item.x1);
      const y1 = py(item.y1);
      const x2 = px(item.x2);
      const y2 = py(item.y2);
      ops.push(`${f(item.strokeWidth)} w ${f(x1)} ${f(y1)} m ${f(x2)} ${f(y2)} l S`);
      if (item.kind === 'arrow') {
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const head = Math.max(10, item.strokeWidth * 4);
        const a1 = angle + Math.PI * 0.82;
        const a2 = angle - Math.PI * 0.82;
        ops.push(
          `${f(x2)} ${f(y2)} m ${f(x2 + Math.cos(a1) * head)} ${f(y2 + Math.sin(a1) * head)} l ${f(x2 + Math.cos(a2) * head)} ${f(y2 + Math.sin(a2) * head)} l h f`,
        );
      }
    } else if (item.kind === 'text') {
      const tx = px(item.x);
      const ty = py(item.y);
      const size = Math.max(8, item.fontSize);
      const lines = item.text.split('\n');
      if (item.background) {
        const [br, bg, bb] = parseHexColor(item.background);
        const boxW = Math.max(...lines.map((l) => l.length), 4) * size * 0.58 + 12;
        const boxH = lines.length * size * 1.3 + 8;
        ops.push(
          `${f(br)} ${f(bg)} ${f(bb)} rg ${f(tx - 6)} ${f(ty - boxH + size + 2)} ${f(boxW)} ${f(boxH)} re f`,
        );
        ops.push(`${f(r)} ${f(g)} ${f(b)} rg`);
      }
      ops.push('BT', `/F2 ${f(size)} Tf`, `${f(tx)} ${f(ty)} Td`, `${f(size * 1.3)} TL`);
      lines.forEach((line, idx) => {
        ops.push(idx === 0 ? `(${escapePdfText(line)}) Tj` : `T* (${escapePdfText(line)}) Tj`);
      });
      ops.push('ET');
    } else if (item.kind === 'note') {
      const nx = px(item.x);
      const ny = py(item.y);
      ops.push(
        `1 0.86 0.32 rg ${f(nx)} ${f(ny - 20)} 20 20 re f`,
        `0.65 0.48 0.06 RG 1 w ${f(nx)} ${f(ny - 20)} 20 20 re S`,
        `0.2 0.16 0.04 rg BT /F1 9 Tf ${f(nx + 26)} ${f(ny - 13)} Td (${escapePdfText(item.text.slice(0, 80))}) Tj ET`,
      );
    } else if (item.kind === 'signature') {
      ops.push(`${f(Math.max(1.5, item.strokeWidth))} w`);
      for (const stroke of item.strokes) {
        if (stroke.length < 2) continue;
        const first = stroke[0]!;
        ops.push(
          `${f(px(item.x + first.x * item.width))} ${f(py(item.y + first.y * item.height))} m`,
        );
        for (let i = 1; i < stroke.length; i += 1) {
          const pt = stroke[i]!;
          ops.push(`${f(px(item.x + pt.x * item.width))} ${f(py(item.y + pt.y * item.height))} l`);
        }
        ops.push('S');
      }
    }
    ops.push('Q');
  }
  return ops.join('\n');
}

/** Creates an empty letter-size page ready for notes, sketching, or insertion into a PDF. */
export function createBlankPdfPage(id: string, width = 612, height = 792): PdfPageModel {
  return {
    id,
    width,
    height,
    rotation: 0,
    stream: '',
    markup: [],
  };
}

/**
 * Serializes a `PdfDocumentModel` (including reordered/rotated/inserted pages and all markup)
 * into a standards-compliant `%PDF-1.4` binary with exact byte-offset `xref` table.
 */
export function writePdf(doc: PdfDocumentModel): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // object 0 is the free head
  let cursor = 0;

  const pushRaw = (bytes: Uint8Array): void => {
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const pushStr = (text: string): void => pushRaw(encoder.encode(text));

  const nextObjNum = (): number => offsets.length;
  const reserveObj = (): number => {
    const id = nextObjNum();
    offsets.push(0);
    return id;
  };
  const writeObj = (id: number, body: string): void => {
    offsets[id] = cursor;
    pushStr(`${id} 0 obj\n${body}\nendobj\n`);
  };
  const writeStreamObj = (id: number, dictExtra: string, payload: Uint8Array): void => {
    offsets[id] = cursor;
    const prefix = dictExtra ? `${dictExtra} ` : '';
    pushStr(`${id} 0 obj\n<< ${prefix}/Length ${payload.length} >>\nstream\n`);
    pushRaw(payload);
    pushStr('\nendstream\nendobj\n');
  };

  // Header with 4 high-bit bytes per PDF 1.4 binary marker recommendation
  pushStr('%PDF-1.4\n');
  pushRaw(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const catalogId = reserveObj();
  const pagesId = reserveObj();
  const infoId = reserveObj();
  const fonts = [
    ['F1', 'Helvetica'],
    ['F2', 'Helvetica-Bold'],
    ['F3', 'Courier'],
    ['F4', 'Times-Roman'],
    ['F5', 'Helvetica-Oblique'],
  ] as const;
  const fontIds = fonts.map(() => reserveObj());
  const gsSteps = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
  const gsIds = gsSteps.map(() => reserveObj());

  fonts.forEach(([, baseFont], idx) => {
    writeObj(
      fontIds[idx]!,
      `<< /Type /Font /Subtype /Type1 /BaseFont /${baseFont} /Encoding /WinAnsiEncoding >>`,
    );
  });
  gsSteps.forEach((pctVal, idx) => {
    const a = f(pctVal / 100);
    writeObj(gsIds[idx]!, `<< /Type /ExtGState /ca ${a} /CA ${a} >>`);
  });

  const fontDict = fonts.map(([name], idx) => `/${name} ${fontIds[idx]} 0 R`).join(' ');
  const gsDict = gsSteps.map((pctVal, idx) => `/GS${pctVal} ${gsIds[idx]} 0 R`).join(' ');

  const pageIds: number[] = [];
  for (const page of doc.pages) {
    const pageId = reserveObj();
    const contentId = reserveObj();
    pageIds.push(pageId);

    // Strip any previously baked markup comment block before re-baking current markup
    const baseStream = page.stream.split('% YuzuOS Viewer Markup')[0]?.trimEnd() ?? '';
    const markupOps = compileMarkupToPdfStream(page.markup, page.width, page.height);
    const combined = markupOps ? `${baseStream}\n${markupOps}` : baseStream;
    writeStreamObj(contentId, '', encoder.encode(combined));

    let markupRefPart = '';
    if (page.markup.length > 0) {
      const markupObjId = reserveObj();
      writeStreamObj(markupObjId, '', encoder.encode(JSON.stringify(page.markup)));
      markupRefPart = ` /YuzuMarkup ${markupObjId} 0 R`;
    }
    const rotatePart = page.rotation !== 0 ? ` /Rotate ${page.rotation}` : '';
    writeObj(
      pageId,
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${f(page.width)} ${f(page.height)}]${rotatePart} /Resources << /Font << ${fontDict} >> /ExtGState << ${gsDict} >> >> /Contents ${contentId} 0 R${markupRefPart} >>`,
    );
  }

  writeObj(
    pagesId,
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
  );
  writeObj(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  writeObj(
    infoId,
    `<< /Title (${escapePdfText(doc.title)}) /Author (${escapePdfText(doc.author)}) /Subject (${escapePdfText(doc.subject)}) /Producer (YuzuOS Viewer) >>`,
  );

  const xrefOffset = cursor;
  pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i += 1) {
    pushStr(`${String(offsets[i] ?? 0).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${offsets.length} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  const total = chunks.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of chunks) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
