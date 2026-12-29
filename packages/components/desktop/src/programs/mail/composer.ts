/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import { phrase, type Said } from '../../locale/phrase.js';
import { bytesToDataUrl } from '../media/types.js';
import { EMPTY, type Library } from '../notes/library/types.js';
import { insertObject } from '../notes/text/style.js';
import { newId, textBlock, type Block } from '../notes/text/types.js';
import { caret } from '../notes/text/choice.js';
import { Writer } from '../notes/text/writer.js';
import { blocksOf } from './html/blocks.js';
import { plainFile, type OutgoingFile, type PickedFile } from './host.js';
import { newName } from './library/answer.js';
import { excerptOf } from './library/change.js';
import { pageOf, plainOf, quoted, writeLetter } from './library/letter.js';
import { readAddresses, together } from './library/people.js';
import type { Account, Address, Body, DraftText, Message } from './library/types.js';
import { paperOf, type Part } from './html/paper.js';
import type { MailSession } from './session.js';

export const PICTURE_SIZES = { small: 320, medium: 640, large: 1280, actual: Infinity } as const;
export type PictureSize = keyof typeof PICTURE_SIZES;
export type Field = 'to' | 'cc' | 'bcc';

export interface ComposeLook {
  readonly from: string;
  readonly to: readonly Address[];
  readonly cc: readonly Address[];
  readonly bcc: readonly Address[];
  /** Letters that are no address yet. */
  readonly typed: Readonly<Record<Field, string>>;
  readonly subject: string;
  /** Whether the fields for copies are there. */
  readonly copies: boolean;
  readonly files: readonly OutgoingFile[];
  readonly signature: string | null;
  readonly pictures: PictureSize;
  /** The letter below, that is answered. */
  readonly quote: string | null;
  readonly formats: boolean;
  /** What is asked before it goes out, or before the window closes. */
  readonly ask: 'subject' | 'files' | 'close' | 'later' | null;
  readonly trouble: Said | null;
  readonly busy: boolean;
}

const SIGN = 'sign-';
const WAIT = 900;
/** Words that promise a file. */
const PROMISE =
  /\b(?:attach(?:ed|ment|ing)|enclosed)\b|(?:прикреп|прилага|во вложени|прикріп|у вкладенні|załącz|anhang|angehängt|adjunt|pièce jointe|ci-joint|allegat|anex[oa]|添付|첨부|附件)/iu;

const plainParts = (parts: readonly Part[]): string =>
  parts
    .map((part): string => {
      switch (part.kind) {
        case 'text':
          return part.inlines
            .map((one) =>
              one.kind === 'run'
                ? one.text
                : one.kind === 'break'
                  ? '\n'
                  : one.kind === 'button'
                    ? one.runs.map(({ text }) => text).join('')
                    : one.alt,
            )
            .join('');
        case 'row':
          return part.cells.map(({ parts: own }) => plainParts(own)).join('\t');
        case 'item':
          return `${part.sign} ${plainParts(part.parts)}`;
        case 'rule':
          return '';
        default:
          return plainParts(part.parts);
      }
    })
    .join('\n');
export const plainHtml = (html: string): string => plainParts(paperOf(html).parts);

/** One letter that is being written, in its own window. */
export class Composer {
  readonly look;
  readonly writer: Writer;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private touched = false;
  /** Set once it goes out or is thrown away: nothing is kept after that. */
  private over = false;
  /** Closes the window. */
  onDone: () => void = () => undefined;

  constructor(
    private readonly session: MailSession,
    readonly id: string,
    message: Message,
    private readonly text: DraftText,
    files: readonly OutgoingFile[],
  ) {
    this.look = createValue<ComposeLook>({
      from: message.account,
      to: message.to,
      cc: message.cc,
      bcc: message.bcc,
      typed: { to: '', cc: '', bcc: '' },
      subject: message.subject,
      copies: message.cc.length + message.bcc.length > 0,
      files,
      signature: text.signature,
      pictures: 'actual',
      quote: text.quote,
      formats: true,
      ask: null,
      trouble: null,
      busy: false,
    });
    this.writer = new Writer(text.blocks, () => this.touch());
    // The text goes above the signature and what is quoted.
    const [first] = text.blocks;
    if (first) this.writer.choose(caret({ block: first.id, at: 0 }));
  }

  set(change: Partial<ComposeLook>): void {
    this.look.set((look) => ({ ...look, ...change }));
    if (
      ['from', 'to', 'cc', 'bcc', 'subject', 'files', 'quote', 'signature'].some(
        (key) => key in change,
      )
    )
      this.touch();
  }
  private touch(): void {
    this.touched = true;
    if (this.over) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.keep(), WAIT);
  }

  account(): Account | undefined {
    const { from } = this.look.state();
    return this.session.library.accounts.find(({ id }) => id === from);
  }

  /** What the editor needs to know of files. */
  shelf(): Library {
    const files = this.look.state().files.map(({ id, name, type, size, bytes }) => {
      const data = bytesToDataUrl(bytes, type);
      return [id, { id, name, mime: type, size, data }] as const;
    });
    return {
      ...EMPTY,
      files: Object.fromEntries(files),
      preferences: { ...EMPTY.preferences, first: 'body', maths: false, sortChecked: false },
    };
  }

  // Who it goes to

  take(field: Field, text: string): boolean {
    const found = readAddresses(text);
    const look = this.look.state();
    if (found.length === 0) return false;
    this.set({ [field]: together(look[field], found), typed: { ...look.typed, [field]: '' } });
    return true;
  }
  put(field: Field, who: Address): void {
    const look = this.look.state();
    this.set({ [field]: together(look[field], [who]), typed: { ...look.typed, [field]: '' } });
  }
  drop(field: Field, who: Address): void {
    this.set({ [field]: this.look.state()[field].filter((one) => one !== who) });
  }
  type(field: Field, text: string): void {
    // What ends in a comma is a whole address.
    if (/[,;]\s*$/.test(text) && this.take(field, text)) return;
    this.set({ typed: { ...this.look.state().typed, [field]: text } });
  }

  // What is in it

  async add(picked: readonly PickedFile[], inside = false): Promise<void> {
    for (const { name, type, bytes } of picked) {
      const id = newId();
      const shown = inside && type.startsWith('image/');
      const file: OutgoingFile = {
        id,
        name,
        type,
        bytes,
        size: bytes.length,
        inside: shown ? `${id}@yuzu` : null,
      };
      await this.session.host.bodies.putFile(this.id, id, bytes);
      this.set({ files: [...this.look.state().files, file] });
      if (shown)
        this.writer.act((draft) =>
          insertObject(draft, { id: newId(), type: 'file', file: id, small: false }),
        );
    }
  }
  remove(file: string): void {
    this.set({ files: this.look.state().files.filter(({ id }) => id !== file) });
  }

  sign(signature: string | null): void {
    const chosen = this.session.library.signatures.find(({ id }) => id === signature);
    this.writer.act((draft) => {
      const kept = draft.blocks.filter(({ id }) => !id.startsWith(SIGN));
      const blocks = chosen
        ? [...(kept.length > 0 ? kept : [textBlock('body')]), ...signed(chosen.html)]
        : kept;
      return { ...draft, blocks: blocks.length > 0 ? blocks : [textBlock('body')] };
    });
    this.set({ signature });
  }

  // Keeping and sending

  private used(): readonly OutgoingFile[] {
    const shown = new Set(
      this.writer
        .state()
        .draft.blocks.flatMap((block) => (block.type === 'file' ? [block.file] : [])),
    );
    // A picture that was taken out of the text is not sent in secret.
    return this.look.state().files.filter(({ id, inside }) => inside === null || shown.has(id));
  }

  private made(
    files: readonly OutgoingFile[],
  ): { readonly message: Message; readonly body: Body } | null {
    const look = this.look.state();
    const account = this.account();
    const before = this.session.message(this.id);
    if (!account || !before) return null;
    const { blocks } = this.writer.state().draft;
    const { textSize, plain } = this.session.library.preferences;
    const nameOf = (id: string): string => files.find((file) => file.id === id)?.name ?? '';
    const sourceOf = (id: string): string | null => {
      const inside = files.find((file) => file.id === id)?.inside;
      return inside ? `cid:${inside}` : null;
    };
    const { quote } = look;
    const below =
      quote === null ? '' : `\n<div><br></div>\n<blockquote type="cite">${quote}</blockquote>`;
    const text = [
      plainOf(blocks, nameOf),
      ...(quote === null ? [] : [quoted(plainHtml(quote))]),
    ].join('\n\n');
    const { of } = this.text;
    const body: Body = {
      text,
      html: plain
        ? null
        : pageOf(writeLetter(blocks, textSize, nameOf, sourceOf) + below, textSize),
      draft: { blocks, quote, signature: look.signature, of },
    };
    const message: Message = {
      ...before,
      account: account.id,
      mailbox: this.session.box(account.id, 'drafts') ?? before.mailbox,
      from: { name: account.person, address: account.address },
      to: look.to,
      cc: look.cc,
      bcc: look.bcc,
      subject: look.subject,
      at: this.session.now(),
      excerpt: excerptOf({ text: plainOf(blocks, nameOf), html: null }),
      attachments: files.map(plainFile),
      name: before.name || newName(account.address),
    };
    return { message, body };
  }

  /** Saves it among the drafts. */
  async keep(): Promise<void> {
    clearTimeout(this.timer);
    if (this.over || !this.touched) return;
    const made = this.made(this.used());
    if (!made) return;
    this.touched = false;
    this.session.put(made.message);
    await this.session.host.bodies.write(this.id, made.body);
  }

  /** Whether there is anything in it that would be a loss. */
  isEmpty(): boolean {
    const { to, cc, bcc, subject, files } = this.look.state();
    const own = this.writer.state().draft.blocks.filter(({ id }) => !id.startsWith(SIGN));
    const written = own.some((block) => block.type !== 'text' || block.runs.length > 0);
    const answers = this.text.of !== null;
    return (
      !written &&
      files.length === 0 &&
      (answers || (to.length + cc.length + bcc.length === 0 && subject === ''))
    );
  }

  close(): void {
    if (this.isEmpty()) this.discard();
    else this.set({ ask: 'close' });
  }
  async leave(): Promise<void> {
    await this.keep();
    this.end();
  }
  discard(): void {
    this.end();
    this.session.forget([this.id]);
  }
  private end(): void {
    this.over = true;
    clearTimeout(this.timer);
    this.session.composers.delete(this.id);
    this.onDone();
  }

  /** Sends it, now or then. `sure` is what the person has already answered yes to. */
  async send(due: number | null, sure: readonly ('subject' | 'files')[] = []): Promise<void> {
    for (const field of ['to', 'cc', 'bcc'] as const)
      this.take(field, this.look.state().typed[field]);
    const look = this.look.state();
    if (Object.values(look.typed).some((text) => text.trim() !== ''))
      return this.set({ trouble: phrase('One of the addresses is not complete.') });
    if (look.to.length + look.cc.length + look.bcc.length === 0)
      return this.set({ trouble: phrase('Say who the message is for.') });
    if (look.subject.trim() === '' && !sure.includes('subject'))
      return this.set({ ask: 'subject' });
    const { blocks } = this.writer.state().draft;
    const promised = PROMISE.test(plainOf(blocks, () => ''));
    if (promised && look.files.length === 0 && !sure.includes('files'))
      return this.set({ ask: 'files' });
    this.set({ busy: true, trouble: null, ask: null });
    try {
      const side = PICTURE_SIZES[look.pictures];
      const files = await Promise.all(this.used().map((file) => this.fit(file, side)));
      const made = this.made(files);
      if (!made) return;
      const { host, library } = this.session;
      await host.bodies.write(this.id, made.body);
      const at = due ?? this.session.now() + library.preferences.undo * 1000;
      this.session.put({ ...made.message, due: at });
      this.end();
      this.session.post.wait(this.id, due === null ? at : null);
    } catch (error) {
      this.set({ trouble: this.session.reason(error) });
    } finally {
      this.set({ busy: false });
    }
  }
  private async fit(file: OutgoingFile, side: number): Promise<OutgoingFile> {
    if (!Number.isFinite(side) || !/^image\/(?:png|jpe?g|webp)$/.test(file.type)) return file;
    const { bytes, name, type } = await this.session.host.shrink(file, side);
    if (bytes.length >= file.bytes.length) return file;
    await this.session.host.bodies.putFile(this.id, file.id, bytes);
    return { ...file, bytes, name, type, size: bytes.length };
  }
}

export const signed = (html: string): readonly Block[] => [
  { ...textBlock('body'), id: `${SIGN}${newId()}` },
  ...blocksOf(html).map((block) => ({ ...block, id: `${SIGN}${newId()}` })),
];
