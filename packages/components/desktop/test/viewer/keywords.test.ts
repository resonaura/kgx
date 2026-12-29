/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { keywordsOf, withKeywords } from '../../src/programs/media/keywords.js';
import { encodePng } from '../../src/programs/media/png.js';

const png = encodePng(new Uint8Array(4 * 4).fill(120), 2, 2);
const JFIF = [0xff, 0xe0, 0, 7, 0x4a, 0x46, 0x49, 0x46, 0];
const jpeg = Uint8Array.from([0xff, 0xd8, ...JFIF, 0xff, 0xda, 0, 2, 9, 9, 0xff, 0xd9]);
const WORDS = ['Гори', 'R&D <lab>', '海'];
const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

describe('keywords of a picture', () => {
  it.each([
    ['PNG', png],
    ['JPEG', jpeg],
  ])('are written into a %s and read from it, and leave the picture alone', (_, bytes) => {
    const tagged = withKeywords(bytes, WORDS);
    expect(keywordsOf(tagged)).toEqual(WORDS);
    // Taken out again and again put in, they do not pile up.
    expect(withKeywords(tagged, WORDS)).toEqual(tagged);
    expect(keywordsOf(withKeywords(tagged, []))).toEqual([]);
    expect([...tagged.subarray(-6)]).toEqual([...bytes.subarray(-6)]);
  });

  it('stand after the head of a JPEG', () => {
    expect([...withKeywords(jpeg, ['a']).subarray(0, 13)]).toEqual([
      0xff,
      0xd8,
      ...JFIF,
      0xff,
      0xe1,
    ]);
  });

  it('take the place of the old ones, and keep what another program wrote beside them', () => {
    const first = text(withKeywords(jpeg, ['old']));
    const note = '<rdf:Description rdf:about="" xmp:Rating="5"/>';
    const packet = first.slice(first.indexOf('<?xpacket'), first.lastIndexOf('?>') + 2);
    const body = new TextEncoder().encode(
      `http://ns.adobe.com/xap/1.0/\0${packet.replace('</rdf:RDF>', `${note}</rdf:RDF>`)}`,
    );
    const size = body.length + 2;
    const theirs = Uint8Array.from([
      0xff,
      0xd8,
      0xff,
      0xe1,
      size >> 8,
      size & 255,
      ...body,
      0xff,
      0xda,
      0,
      2,
    ]);
    const tagged = withKeywords(theirs, ['new']);
    expect(keywordsOf(tagged)).toEqual(['new']);
    expect(text(tagged)).toContain('xmp:Rating="5"');
  });

  it('are each there once', () => {
    expect(keywordsOf(withKeywords(png, [' Sea ', 'sea', '']))).toEqual(['Sea']);
  });
});
