/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isDict, isName, isRef, isStream, type PdfDict, type PdfValue } from './objects.js';
import { pdfString } from './text.js';

/** The letters stand for bytes, as in every string that came from a file. */
export const ascii = (text: string): Uint8Array =>
  Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);

/** A value as a file says it. `numberOf` gives objects the numbers they have there, 0 for none. */
export function sayValue(
  value: PdfValue | undefined,
  numberOf: (ref: number) => number = (ref) => ref,
): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number')
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)));
  if (typeof value === 'string') return pdfString(value);
  if (isName(value)) return `/${value.name}`;
  if (isRef(value)) {
    const to = numberOf(value.ref);
    return to > 0 ? `${to} 0 R` : 'null';
  }
  if (isDict(value)) {
    const parts = Object.entries(value.entries).map(
      ([key, one]) => `/${key} ${sayValue(one, numberOf)}`,
    );
    return `<< ${parts.join(' ')} >>`;
  }
  if (isStream(value)) return 'null';
  return `[${value.map((one) => sayValue(one, numberOf)).join(' ')}]`;
}

/** A whole file of these objects, which keep their numbers. */
export function packPdf(objects: ReadonlyMap<number, PdfValue>, trailer: PdfDict): Uint8Array {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const push = (bytes: Uint8Array): void => {
    chunks.push(bytes);
    size += bytes.length;
  };
  push(ascii('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'));
  const count = Math.max(0, ...objects.keys()) + 1;
  const offsets = new Map<number, number>();
  for (const [id, value] of objects) {
    offsets.set(id, size);
    if (isStream(value)) {
      const entries = { ...value.dict.entries, Length: value.bytes.length };
      push(ascii(`${id} 0 obj\n${sayValue({ kind: 'dict', entries })}\nstream\n`));
      push(value.bytes);
      push(ascii('\nendstream\nendobj\n'));
    } else push(ascii(`${id} 0 obj\n${sayValue(value)}\nendobj\n`));
  }
  const start = size;
  let rows = '0000000000 65535 f \n';
  for (let id = 1; id < count; id += 1) {
    const at = offsets.get(id);
    rows +=
      at === undefined ? '0000000000 00000 f \n' : `${String(at).padStart(10, '0')} 00000 n \n`;
  }
  const last = sayValue({ kind: 'dict', entries: { ...trailer.entries, Size: count } });
  push(ascii(`xref\n0 ${count}\n${rows}trailer\n${last}\nstartxref\n${start}\n%%EOF\n`));
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}
