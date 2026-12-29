/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { boxesOf } from '../../src/services/mail/imap/boxes.js';
import { readName, writeName } from '../../src/services/mail/imap/read.js';
import {
  letterOf,
  readAddresses,
  readHeader,
  readParameters,
} from '../../src/services/mail/mime/header.js';
import { decodeText, decodeWords, fromQuoted } from '../../src/services/mail/mime/letters.js';
import {
  encodeWords,
  toQuoted,
  writeDate,
  writeMessage,
} from '../../src/services/mail/mime/write.js';
import { flagsFrom, flagsOf, keywordsOf, lookOf } from '../../src/services/mail/remote.js';
import { message } from './given.js';
import { partOf } from './imap.js';

describe('what letters are written in', () => {
  it('reads words in any letters, also when a letter is cut between two of them', () => {
    expect(decodeWords('=?UTF-8?Q?Caf=C3=A9_noir?= and =?iso-8859-1?q?=E9t=E9?=')).toBe(
      'Café noir and été',
    );
    const whole = Buffer.from('Жук').toString('base64');
    expect(decodeWords(`=?utf-8?B?${whole}?=\r\n =?utf-8?B?${whole}?=`)).toBe('ЖукЖук');
    const [one, two] = [Buffer.from('Жук').subarray(0, 3), Buffer.from('Жук').subarray(3)];
    expect(
      decodeWords(`=?utf-8?B?${one.toString('base64')}?= =?utf-8?B?${two.toString('base64')}?=`),
    ).toBe('Жук');
    expect(decodeText(Buffer.from([0xc7, 0xd2]), 'no-such-charset')).toBe('ÇÒ');
    expect(fromQuoted('one =\r\ntwo  \r\nthree=3D').toString()).toBe('one two\r\nthree=');
  });

  it('reads people, however they are written', () => {
    expect(
      readAddresses(
        String.raw`"Weber, \"Ines\"" <ines@example.org>, jun@example.org (Jun Takeda), Team: a@example.org, B <b@example.org>;, <c@example.org>`,
      ),
    ).toEqual([
      { name: 'Weber, "Ines"', address: 'ines@example.org' },
      { name: 'Jun Takeda', address: 'jun@example.org' },
      { name: '', address: 'a@example.org' },
      { name: 'B', address: 'b@example.org' },
      { name: '', address: 'c@example.org' },
    ]);
    expect(
      readParameters(`attachment; filename*0*=utf-8''%D0%BF; filename*1="lan.pdf"; size=3`),
    ).toEqual({ value: 'attachment', parameters: { filename: 'пlan.pdf', size: '3' } });
  });

  it('takes no letter from the future, and finds the page where a list is left', () => {
    const now = Date.UTC(2026, 11, 29);
    const header = readHeader(
      Buffer.from(
        'Date: Fri, 01 Jan 2100 00:00:00 +0000\r\nList-Unsubscribe: <mailto:x@example.org>,\r\n <https://example.org/x>\r\n\r\n',
      ),
    );
    expect(letterOf(header, now - 5, now)).toMatchObject({
      at: now - 5,
      leave: 'https://example.org/x',
    });
  });

  it('writes a letter that comes back the same', () => {
    const picture = {
      id: 'p',
      name: 'p.png',
      type: 'image/png',
      size: 3,
      inside: 'p@yuzu',
      bytes: Buffer.from([1, 2, 3]),
    };
    const plan = {
      ...picture,
      id: 'f',
      name: 'план "1".pdf',
      type: 'application/pdf',
      inside: null,
    };
    const text = `Привет!\nFrom here it is ${'long '.repeat(40)}\n.\nend `;
    const body = { text, html: `<p>Привет</p><img src="cid:p@yuzu">` };
    const raw = writeMessage({ message, body, files: [picture, plan] }).toString('latin1');
    expect(
      raw.split('\r\n').every((line) => line.length <= 998 && !/[^\x20-\x7e\t]/.test(line)),
    ).toBe(true);
    expect(raw.includes('secret@example.org')).toBe(false);
    expect(writeMessage({ message, body, files: [] }, true).toString()).toContain('Bcc: secret@');
    expect(letterOf(readHeader(Buffer.from(raw, 'latin1')), 0)).toMatchObject({
      subject: message.subject,
      from: message.from,
      to: message.to,
      cc: message.cc,
      at: message.at,
      name: message.name,
      after: message.after,
    });
    const whole = partOf(raw);
    const [letter, file] = whole.parts;
    expect(
      fromQuoted(letter?.parts[0]?.body ?? '')
        .toString()
        .replaceAll('\r\n', '\n'),
    ).toBe(text);
    expect(letter?.parts[1]?.parts[1]?.head).toContain('Content-ID: <p@yuzu>');
    expect(file?.head).toContain("filename*=utf-8''%D0%BF%D0%BB%D0%B0%D0%BD%20_1_.pdf");
    expect(file?.body).toBe('AQID');
  });

  it('lets nothing in a field begin another one', () => {
    const bad = {
      ...message,
      subject: 'Hello\r\nBcc: all@example.org',
      to: [{ name: 'A\nB: c', address: 'a@example.org>\r\nX: y' }],
    };
    const header = readHeader(
      writeMessage({ message: bad, body: { text: '', html: null }, files: [] }),
    );
    expect([...header.keys()]).not.toContain('bcc');
    expect([...header.keys()]).not.toContain('x');
    expect([...header.keys()]).not.toContain('b');
  });

  it('writes long subjects in short words, and dates as people have them', () => {
    expect(
      encodeWords(message.subject)
        .split('\r\n ')
        .every((word) => word.length <= 75),
    ).toBe(true);
    expect(decodeWords(encodeWords(message.subject))).toBe(message.subject);
    expect(Date.parse(writeDate(message.at))).toBe(message.at);
    expect(toQuoted('a ')).toBe('a=20');
  });
});

describe('mailboxes and flags', () => {
  it('has names of mailboxes in the letters of IMAP', () => {
    for (const name of ['Тест & Co', '日本語', 'Plain', '📬'])
      expect(readName(writeName(name))).toBe(name);
  });

  const list = (...rows: readonly (readonly [marks: readonly string[], path: string])[]) =>
    boxesOf({
      code: [],
      said: rows.map(([marks, path]) => ({
        tag: '*',
        status: null,
        code: [],
        text: '',
        values: ['LIST', marks, rows.some(([, one]) => one.includes('INBOX.')) ? '.' : '/', path],
      })),
    }).boxes;

  it('knows what the mailboxes of Gmail are for, and does not bring its letters twice', () => {
    const boxes = list(
      [[], 'INBOX'],
      [['\\Noselect'], '[Gmail]'],
      [['\\All'], '[Gmail]/All Mail'],
      [['\\Sent'], '[Gmail]/Sent Mail'],
      [['\\Important'], '[Gmail]/Important'],
      [[], 'Trips'],
    );
    expect(boxes.map(({ box, role, own }) => [box, role, own])).toEqual([
      ['INBOX', 'inbox', true],
      ['[Gmail]/All Mail', 'archive', false],
      ['[Gmail]/Sent Mail', 'sent', true],
      ['Trips', null, true],
    ]);
  });

  it('knows them by their names where everything is inside of the inbox', () => {
    const boxes = list(
      [[], 'INBOX'],
      [[], 'INBOX.Sent Items'],
      [[], 'INBOX.Plans'],
      [[], 'INBOX.Plans.Old'],
    );
    expect(boxes.map(({ name, role, parent }) => [name, role, parent])).toEqual([
      ['', 'inbox', null],
      ['', 'sent', null],
      ['Plans', null, null],
      ['Old', null, 'INBOX.Plans'],
    ]);
  });

  it('has the colours of flags as other programs have them', () => {
    for (const flag of ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'gray'] as const) {
      const flags = flagsOf({ read: true, flag, answered: true, forwarded: false });
      expect(flagsFrom(keywordsOf(flags, true), true)).toBe(flags);
      expect(lookOf(flags)).toEqual({ read: true, flag, answered: true, forwarded: false });
    }
    expect(lookOf(flagsFrom(['\\Flagged'], false), 'blue').flag).toBe('blue');
  });
});
