/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TextFace } from '../markup/shapes.js';
import { f, widthOf, writeLine, type PdfInk } from './bake.js';
import { getField, isDict, type PdfDict, type PdfRef, type PdfValue } from './objects.js';
import { ascii } from './say.js';

/** What the look of a place on a form is made from. */
export interface Looks {
  readonly add: (value: PdfValue) => PdfRef;
  readonly find: (value: PdfValue | undefined) => PdfValue | undefined;
  readonly place: PdfDict;
  /** What all the fields of the form have in common. */
  readonly common: PdfDict;
  readonly box: readonly [number, number, number, number];
}

const FACE: TextFace = { bold: false };
const name = (value: string): PdfValue => ({ kind: 'name', name: value });
const dict = (entries: Readonly<Record<string, PdfValue>>): PdfDict => ({ kind: 'dict', entries });

const form = (looks: Looks, content: string, resources: PdfDict): PdfRef => {
  const [left, bottom, right, top] = looks.box;
  return looks.add({
    kind: 'stream',
    dict: dict({
      Type: name('XObject'),
      Subtype: name('Form'),
      BBox: [0, 0, right - left, top - bottom],
      Resources: resources,
    }),
    bytes: ascii(content),
  });
};

const partsOf = (value: PdfValue | undefined): readonly number[] =>
  Array.isArray(value) ? value.filter((one): one is number => typeof one === 'number') : [];

/** A colour of the file by how many parts it has: grey, red with green and blue, or printed. */
const inkFor = (parts: readonly number[], signs: readonly [string, string, string]): string => {
  const sign = parts.length === 1 ? signs[0] : parts.length === 3 ? signs[1] : signs[2];
  return `${parts.map(f).join(' ')} ${sign}`;
};

/** The ground and the frame that the form gave to the place. */
function ground({ find, place, box }: Looks): string {
  const own = find(getField(place, 'MK'));
  if (!isDict(own)) return '';
  const [wide, high] = [box[2] - box[0], box[3] - box[1]];
  const back = partsOf(find(getField(own, 'BG')));
  const frame = partsOf(find(getField(own, 'BC')));
  const style = find(getField(place, 'BS'));
  const given = isDict(style) ? find(getField(style, 'W')) : undefined;
  const line = typeof given === 'number' ? given : 1;
  return [
    ...(back.length > 0
      ? [`q ${inkFor(back, ['g', 'rg', 'k'])} 0 0 ${f(wide)} ${f(high)} re f Q`]
      : []),
    ...(frame.length > 0 && line > 0
      ? [
          `q ${inkFor(frame, ['G', 'RG', 'K'])} ${f(line)} w`,
          `${f(line / 2)} ${f(line / 2)} ${f(wide - line)} ${f(high - line)} re S Q`,
        ]
      : []),
  ].join('\n');
}

/** Lines that fit into a width, broken between words. */
export function broken(text: string, width: number, size: number): readonly string[] {
  return text.split('\n').flatMap((whole) => {
    const lines: string[] = [];
    let line = '';
    for (const word of whole.split(/(?<=\s)/)) {
      if (line !== '' && widthOf((line + word).trimEnd(), size, FACE) > width) {
        lines.push(line.trimEnd());
        line = word;
      } else line += word;
    }
    return [...lines, line.trimEnd()];
  });
}

function picture(looks: Looks, ink: PdfInk): PdfRef {
  const sheet = {
    Type: name('XObject'),
    Subtype: name('Image'),
    BitsPerComponent: 8,
  };
  const mask = looks.add({
    kind: 'stream',
    dict: dict({
      ...sheet,
      Width: ink.width,
      Height: ink.height,
      ColorSpace: name('DeviceGray'),
    }),
    bytes: ink.alpha,
  });
  return looks.add({
    kind: 'stream',
    dict: dict({ ...sheet, Width: 1, Height: 1, ColorSpace: name('DeviceRGB'), SMask: mask }),
    bytes: Uint8Array.from(ink.color, (part) => Math.round(part * 255)),
  });
}

/** What is written in a place, as it looks on paper. */
export function fieldLook(
  looks: Looks,
  field: {
    readonly lines: boolean;
    readonly secret: boolean;
    readonly size: number;
    readonly kind: string;
  },
  value: string,
): PdfRef {
  const { find, place, common, box } = looks;
  const [wide, high] = [box[2] - box[0], box[3] - box[1]];
  const text = field.secret ? '•'.repeat([...value].length) : value;
  const room = Math.max(1, wide - 4);
  let size = field.size > 0 ? field.size : field.lines ? 11 : Math.min(12, high * 0.68);
  if (field.size === 0 && !field.lines) {
    const width = widthOf(text, size, FACE);
    if (width > room) size = Math.max(4, (size * room) / width);
  }
  const lines = field.lines ? broken(text, room, size) : [text.replace(/\s*\n\s*/g, ' ')];
  const start = field.lines ? high - size - 1 : (high - size * 0.72) / 2;
  const align = find(getField(place, 'Q')) ?? find(getField(common, 'Q'));
  const part = align === 1 ? 0.5 : align === 2 ? 1 : 0;
  const inks: PdfInk[] = [];
  const drawn = lines.flatMap((line, row) => {
    if (line === '') return [];
    const left = 2 + (part === 0 ? 0 : (room - widthOf(line, size, FACE)) * part);
    return writeLine(line, left, start - row * size * 1.2, size, '#000000', FACE, inks);
  });
  const font = looks.add(
    dict({
      Type: name('Font'),
      Subtype: name('Type1'),
      BaseFont: name('Helvetica'),
      Encoding: name('WinAnsiEncoding'),
    }),
  );
  const content = [
    ground(looks),
    // By these signs a reader knows where the words of a field are.
    '/Tx BMC q',
    `1 1 ${f(Math.max(0, wide - 2))} ${f(Math.max(0, high - 2))} re W n 0 g`,
    ...drawn,
    'Q EMC',
  ].join('\n');
  return form(
    looks,
    content,
    dict({
      Font: dict({ YVF1: font }),
      ...(inks.length > 0
        ? {
            XObject: dict(
              Object.fromEntries(inks.map((ink) => [ink.name, picture(looks, ink)] as const)),
            ),
          }
        : {}),
    }),
  );
}

/** The looks of a tick, for a form that has none of its own: on and off. */
export function tickLook(looks: Looks, on: string, round: boolean): PdfDict {
  const [wide, high] = [looks.box[2] - looks.box[0], looks.box[3] - looks.box[1]];
  const side = Math.min(wide, high);
  const at = (x: number, y: number): string =>
    `${f(wide / 2 + (x - 0.5) * side)} ${f(high / 2 + (y - 0.5) * side)}`;
  const back = ground(looks);
  // A line of no length with round ends is a dot.
  const sign = round
    ? `${f(side * 0.5)} w ${at(0.5, 0.5)} m ${at(0.5, 0.5)} l S`
    : `${f(side * 0.12)} w ${at(0.22, 0.5)} m ${at(0.42, 0.28)} l ${at(0.78, 0.74)} l S`;
  const none = dict({});
  return dict({
    [on]: form(looks, `${back}\nq 1 J 1 j 0 G ${sign} Q`, none),
    Off: form(looks, back, none),
  });
}
