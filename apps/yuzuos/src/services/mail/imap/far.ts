/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MailAttachment } from '@kgx/desktop/programs';
import {
  Refused,
  type Far,
  type FarBox,
  type FarLetter,
  type FarLook,
  type Place,
} from '../far.js';
import { letterOf, readHeader } from '../mime/header.js';
import { decodePart, decodeText } from '../mime/letters.js';
import { bodyOf } from '../mime/shape.js';
import { flagsFrom, keywordsOf } from '../remote.js';
import { boxesOf, type Boxes } from './boxes.js';
import { ImapError, saidOf, word, type Imap, type Reply } from './client.js';
import { isList, pairs, textOf, writeName, type Value } from './read.js';
import { shapeOf, type TextPart } from './shape.js';

/** Of a mailbox the newest are shown; the others stay on the server. */
export const MOST = 1000;
const LONGEST_TEXT = 1_000_000;
const STEP = 40;

const bytesOf = (value: Value | undefined): Buffer =>
  Buffer.isBuffer(value) ? value : Buffer.from(textOf(value));
const listOf = (value: Value | undefined): readonly string[] =>
  isList(value) ? value.map(textOf) : [];
const steps = <Item>(all: readonly Item[], size: number): readonly (readonly Item[])[] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, at) =>
    all.slice(at * size, (at + 1) * size),
  );

/** `3:5,9` as the numbers that it stands for. */
export function readSet(text: string): readonly string[] {
  return text.split(',').flatMap((part) => {
    const [from = 0, to = from] = part.split(':').map(Number);
    if (!Number.isInteger(from) || !Number.isInteger(to) || Math.abs(to - from) > 100_000)
      return [];
    const [low, high] = [Math.min(from, to), Math.max(from, to)];
    return Array.from({ length: high - low + 1 }, (_, at) => String(low + at));
  });
}
/** `Tue, 29 Dec` as `"29-Dec-2026 08:15:00 +0000"`. */
const stampOf = (at: number): string => {
  const [, day = '01', month = 'Jan', year = '1970', time = '00:00:00'] =
    /(\d{2}) (\w{3}) (\d{4}) ([\d:]+)/.exec(new Date(at).toUTCString()) ?? [];
  return `"${day}-${month}-${year} ${time} +0000"`;
};

/** Mailboxes over IMAP. */
export class ImapFar implements Far {
  private places: Boxes = { boxes: [], delimiter: '/', root: '' };
  private open: { box: string; era: string; count: number; colors: boolean } | null = null;
  private last: Promise<unknown> = Promise.resolve();
  readonly keepsSent: boolean;

  constructor(
    private readonly imap: Imap,
    private readonly now: () => number = Date.now,
  ) {
    this.keepsSent = imap.has('X-GM-EXT-1');
  }

  closed(): boolean {
    return this.imap.closed;
  }
  close(): void {
    this.imap.close();
  }

  private async run(command: string | readonly (string | Buffer)[]): Promise<Reply> {
    try {
      return await this.imap.run(command);
    } catch (error) {
      throw error instanceof ImapError ? new Refused(error.message) : error;
    }
  }
  /** Only one at a time works in a mailbox: a connection has one that is open. */
  private alone<Result>(work: () => Promise<Result>): Promise<Result> {
    const next = this.last.then(work, work);
    this.last = next.catch(() => undefined);
    return next;
  }
  private async enter(box: string, again = false): Promise<NonNullable<ImapFar['open']>> {
    if (this.open?.box === box && !again) return this.open;
    this.open = null;
    const reply = await this.run(['SELECT ', word(box)]);
    const code = (name: string) => reply.said.find((one) => one.code[0]?.toUpperCase() === name);
    const kept = code('PERMANENTFLAGS')?.code.join(' ') ?? '';
    this.open = {
      box,
      era: code('UIDVALIDITY')?.code[1] ?? '',
      count: saidOf(reply, 'EXISTS').at(-1)?.number ?? 0,
      colors: kept.includes(String.raw`\*`) || /\$MailFlagBit0/i.test(kept),
    };
    return this.open;
  }

  async boxes(): Promise<readonly FarBox[]> {
    const marks = this.imap.has('SPECIAL-USE') && this.imap.has('LIST-EXTENDED');
    this.places = boxesOf(await this.run(`LIST "" "*"${marks ? ' RETURN (SPECIAL-USE)' : ''}`));
    return this.places.boxes;
  }
  private pathOf(name: string, parent: string | null): string {
    const { delimiter, root } = this.places;
    const plain = writeName(name.replaceAll(delimiter || '/', ' ').trim());
    return parent === null ? `${root}${plain}` : `${parent}${delimiter}${plain}`;
  }
  async create(name: string, parent: string | null): Promise<string> {
    const path = this.pathOf(name, parent);
    await this.run(['CREATE ', word(path)]);
    // Without it other programs would not show it; servers that know nothing of that say no.
    await this.run(['SUBSCRIBE ', word(path)]).catch((error: unknown) => {
      if (!(error instanceof Refused)) throw error;
    });
    return path;
  }
  async rename(box: string, name: string): Promise<(box: string) => string> {
    const { delimiter } = this.places;
    const at = box.lastIndexOf(delimiter);
    const parent = at > 0 && at >= this.places.root.length ? box.slice(0, at) : null;
    const next = this.pathOf(name, parent);
    this.open = null;
    await this.run(['RENAME ', word(box), ' ', word(next)]);
    return (one) =>
      one === box || one.startsWith(`${box}${delimiter}`) ? `${next}${one.slice(box.length)}` : one;
  }
  async drop(box: string): Promise<void> {
    if (this.open?.box === box) await this.enter('INBOX');
    await this.run(['DELETE ', word(box)]);
  }

  async stamp(box: string): Promise<string> {
    const counts = this.imap.has('CONDSTORE') || this.imap.has('QRESYNC');
    const asked = `MESSAGES UIDNEXT UIDVALIDITY UNSEEN${counts ? ' HIGHESTMODSEQ' : ''}`;
    return this.alone(async () => {
      const reply = await this.run(['STATUS ', word(box), ` (${asked})`]);
      const said = saidOf(reply, 'STATUS').at(-1)?.values.at(-1);
      // Without counts of changes a flag from elsewhere is only seen by looking.
      const time = counts ? '' : ` ${Math.floor(this.now() / (box === 'INBOX' ? 1000 : 900_000))}`;
      return `${listOf(said).join(' ')}${time}`;
    });
  }

  async look(box: string): Promise<FarLook> {
    return this.alone(async () => {
      const { era, count, colors } = await this.enter(box, true);
      const rows: (readonly [string, string])[] = [];
      if (count === 0) return { era, rows: new Map(), tooOld: () => false };
      const from = Math.max(1, count - MOST + 1);
      let lowest = Number.POSITIVE_INFINITY;
      for (const { values } of saidOf(await this.run(`FETCH ${from}:* (UID FLAGS)`), 'FETCH')) {
        const one = isList(values[0]) ? pairs(values[0]) : null;
        const flags = one && listOf(one.get('FLAGS'));
        const id = textOf(one?.get('UID'));
        if (!flags || id === '') continue;
        lowest = Math.min(lowest, Number(id));
        if (!flags.some((flag) => flag.toLowerCase() === '\\deleted'))
          rows.push([id, flagsFrom(flags, colors)]);
      }
      rows.sort(([a], [b]) => Number(b) - Number(a));
      return { era, rows: new Map(rows), tooOld: (id: string) => from > 1 && Number(id) < lowest };
    });
  }

  async read(box: string, ids: readonly string[]): Promise<readonly FarLetter[]> {
    const letters: FarLetter[] = [];
    for (const some of steps(ids, STEP))
      letters.push(...(await this.alone(() => this.readSome(box, some))));
    return letters;
  }
  private async readSome(box: string, ids: readonly string[]): Promise<readonly FarLetter[]> {
    const { colors } = await this.enter(box);
    const what = '(UID FLAGS INTERNALDATE BODYSTRUCTURE BODY.PEEK[HEADER])';
    const reply = await this.run(`UID FETCH ${ids.join(',')} ${what}`);
    const heads = saidOf(reply, 'FETCH').flatMap(({ values }) => {
      const one = isList(values[0]) ? pairs(values[0]) : null;
      const id = textOf(one?.get('UID'));
      if (!one || id === '' || !one.has('BODY[HEADER]')) return [];
      return [{ id, one, shape: shapeOf(one.get('BODYSTRUCTURE')) }];
    });
    const texts = await this.texts(
      heads.map(({ id, shape }) => ({
        id,
        parts: shape.slots.flatMap(({ plain, html }) =>
          [plain, html].filter((part) => part !== null),
        ),
      })),
    );
    return heads.map(({ id, one, shape }) => {
      const arrived = Date.parse(
        textOf(one.get('INTERNALDATE'))
          .replaceAll('-', ' ')
          .replace(/ (\d{4})$/, ' -$1'),
      );
      const time = Number.isFinite(arrived) ? arrived : this.now();
      return {
        ...letterOf(readHeader(bytesOf(one.get('BODY[HEADER]'))), time, this.now()),
        id,
        flags: flagsFrom(listOf(one.get('FLAGS')), colors),
        files: shape.files,
        body: bodyOf(shape, ({ section }) => texts.get(`${id}/${section}`)),
      };
    });
  }
  /** The texts of several letters. Those that are made alike are asked for together. */
  private async texts(
    all: readonly { readonly id: string; readonly parts: readonly TextPart[] }[],
  ): Promise<ReadonlyMap<string, string>> {
    const out = new Map<string, string>();
    const alike = Map.groupBy(
      all.filter(({ parts }) => parts.length > 0),
      ({ parts }) => parts.map(({ section }) => section).join(' '),
    );
    for (const group of alike.values()) {
      const sections = group[0]?.parts.map(
        ({ section }) => `BODY.PEEK[${section}]<0.${LONGEST_TEXT}>`,
      );
      const which = group.map(({ id }) => id).join(',');
      const reply = await this.run(`UID FETCH ${which} (UID ${sections?.join(' ')})`);
      for (const { values } of saidOf(reply, 'FETCH')) {
        const one = isList(values[0]) ? pairs(values[0]) : null;
        const id = textOf(one?.get('UID'));
        for (const { section, encoding, charset } of group.find((made) => made.id === id)?.parts ??
          []) {
          const value = one?.get(`BODY[${section}]<0>`) ?? one?.get(`BODY[${section}]`);
          if (value !== undefined)
            out.set(`${id}/${section}`, decodeText(decodePart(bytesOf(value), encoding), charset));
        }
      }
    }
    return out;
  }

  async file({ box, era, id }: Place, file: MailAttachment): Promise<Uint8Array | null> {
    const [section = '', encoding = ''] = file.id.split('/');
    if (id === '' || !/^\d+(?:\.\d+)*$/.test(section)) return null;
    return this.alone(async () => {
      if ((await this.enter(box)).era !== era) return null;
      const reply = await this.run(`UID FETCH ${id} (UID BODY.PEEK[${section}])`);
      for (const { values } of saidOf(reply, 'FETCH')) {
        const value = isList(values[0]) ? pairs(values[0]).get(`BODY[${section}]`) : undefined;
        if (value !== undefined && value !== null) return decodePart(bytesOf(value), encoding);
      }
      return null;
    });
  }
  async find(box: string, name: string): Promise<Place | null> {
    return this.alone(async () => {
      const { era } = await this.enter(box, true);
      const reply = await this.run(['UID SEARCH NOT DELETED HEADER Message-ID ', word(name)]);
      const id = saidOf(reply, 'SEARCH')
        .flatMap(({ values }) => values.map(textOf))
        .at(-1);
      return id === undefined || id === '' ? null : { box, era, id };
    });
  }

  async flag(box: string, ids: readonly string[], flags: string, before: string): Promise<void> {
    await this.alone(async () => {
      const { colors } = await this.enter(box);
      const [now, was] = [keywordsOf(flags, colors), keywordsOf(before, colors)];
      const more = now.filter((one) => !was.includes(one));
      // Another program may have left a colour with a flag that was seen here without one.
      const less = was.filter((one) => !now.includes(one));
      if (more.length > 0)
        await this.run(`UID STORE ${ids.join(',')} +FLAGS.SILENT (${more.join(' ')})`);
      if (less.length > 0)
        await this.run(`UID STORE ${ids.join(',')} -FLAGS.SILENT (${less.join(' ')})`);
    });
  }
  async move(box: string, ids: readonly string[], to: string): Promise<readonly Place[]> {
    return this.alone(async () => {
      await this.enter(box);
      const set = ids.join(',');
      const moves = this.imap.has('MOVE');
      const reply = await this.run([`UID ${moves ? 'MOVE' : 'COPY'} ${set} `, word(to)]);
      if (!moves) await this.erase(set);
      const code = [reply.code, ...reply.said.map((one) => one.code)].find(
        ([name]) => name?.toUpperCase() === 'COPYUID',
      );
      if (!code) return [];
      const [, era = '', from = '', now = ''] = code;
      const next = readSet(now);
      const places = new Map(readSet(from).map((id, at) => [id, next[at]]));
      return ids.map((id) => ({ box: to, era, id: places.get(id) ?? '' }));
    });
  }
  private async erase(set: string): Promise<void> {
    await this.run(`UID STORE ${set} +FLAGS.SILENT (${String.raw`\Deleted`})`);
    // Without this ability all that is marked would go, also what other programs have marked.
    if (this.imap.has('UIDPLUS')) await this.run(`UID EXPUNGE ${set}`);
  }
  async remove(box: string, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.alone(async () => {
      await this.enter(box);
      for (const some of steps(ids, 200)) await this.erase(some.join(','));
    });
  }
  async add(box: string, letter: Buffer, flags: string, at: number): Promise<Place | null> {
    const words = keywordsOf(flags, false).join(' ');
    const reply = await this.alone(() =>
      this.run(['APPEND ', word(box), ` (${words}) ${stampOf(at)} `, letter]),
    );
    const [name, era = '', id = ''] = reply.code;
    return name?.toUpperCase() === 'APPENDUID' ? { box, era, id } : { box, era: '', id: '' };
  }
}
