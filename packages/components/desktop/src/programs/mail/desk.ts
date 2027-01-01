/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { newId, textBlock } from '../notes/text/types.js';
import { Composer, plainHtml, signed } from './composer.js';
import { plainFile, type OutgoingFile } from './host.js';
import { blocksOf } from './html/blocks.js';
import { accountOf, answerSubject, answerTo, newName, type Way } from './library/answer.js';
import { bodyOf, safe } from './library/letter.js';
import { ownAddresses, plainAddress, readAddresses, readMailto } from './library/people.js';
import type { Address, DraftText, Message } from './library/types.js';
import { attribution, forwardHead } from './library/words.js';
import type { MailSession } from './session.js';

/** Where letters are begun: new ones, answers and drafts. */
export class Desk {
  constructor(private readonly session: MailSession) {}

  private async open(
    message: Message,
    text: DraftText,
    files: readonly OutgoingFile[] = [],
  ): Promise<void> {
    this.session.put(message);
    await this.session.host.bodies.write(message.id, { text: '', html: null, draft: text });
    for (const file of files)
      await this.session.host.bodies.putFile(message.id, file.id, file.bytes);
    this.session.composers.set(
      message.id,
      new Composer(this.session, message.id, message, text, files),
    );
    this.session.host.compose(message.id);
  }
  private empty(of: Message | null): Message | null {
    const account = accountOf(this.session.library, of);
    const mailbox = account && this.session.box(account.id, 'drafts');
    if (!account || mailbox === undefined) {
      this.session.set({ settings: 'accounts' });
      return null;
    }
    const id = newId();
    return {
      id,
      account: account.id,
      mailbox,
      thread: of?.thread ?? id,
      from: { name: account.person, address: account.address },
      to: [],
      cc: [],
      bcc: [],
      reply: [],
      subject: '',
      at: this.session.now(),
      excerpt: '',
      read: true,
      flag: null,
      answered: false,
      forwarded: false,
      category: 'primary',
      attachments: [],
      name: '',
      after: [],
      leave: null,
      remind: null,
      reminded: null,
      due: null,
      settled: false,
      remote: null,
    };
  }
  private signature(account: string): {
    readonly id: string | null;
    readonly blocks: DraftText['blocks'];
  } {
    const { accounts, signatures } = this.session.library;
    const id = accounts.find((one) => one.id === account)?.signature ?? null;
    const own = signatures.find((one) => one.id === id);
    return { id: own?.id ?? null, blocks: own ? signed(own.html) : [] };
  }
  async write(
    to: readonly Address[] = [],
    subject = '',
    text = '',
    { cc = [], bcc = [] }: Partial<Pick<Message, 'cc' | 'bcc'>> = {},
    files: readonly OutgoingFile[] = [],
  ): Promise<void> {
    const empty = this.empty(null);
    if (!empty) return;
    const { id, blocks } = this.signature(empty.account);
    const lines = text.split('\n').map((line) => textBlock('body', line));
    const draft: DraftText = {
      blocks: [...lines, ...blocks],
      quote: null,
      signature: id,
      of: null,
    };
    await this.open(
      { ...empty, to, cc, bcc, subject, attachments: files.map(plainFile) },
      draft,
      files,
    );
  }
  async answer(message: Message, way: Way): Promise<void> {
    const empty = this.empty(message);
    if (!empty) return;
    const body = await this.session.host.bodies.read(message);
    const { id, blocks } = this.signature(empty.account);
    const html =
      body?.html ??
      `<div style="white-space:pre-wrap">${safe(body?.text ?? message.excerpt)}</div>`;
    const head =
      way === 'forward'
        ? forwardHead(message, this.session.locale())
        : attribution(message, this.session.locale());
    const files: OutgoingFile[] = [];
    for (const file of message.attachments) {
      if (way !== 'forward' && file.inside === null) continue;
      const bytes = await this.session.bytes(message, file);
      if (bytes) files.push({ ...file, bytes });
    }
    const quotes = way === 'forward' || this.session.library.preferences.quotes;
    const draft: DraftText = {
      blocks: [textBlock('body'), ...blocks],
      quote: quotes ? `${head}${bodyOf(html)}` : null,
      signature: id,
      of: { id: message.id, how: way === 'forward' ? 'forward' : 'answer' },
    };
    const { copyMe } = this.session.library.preferences;
    await this.open(
      {
        ...empty,
        ...answerTo(this.session.library, message, way),
        bcc: copyMe ? [empty.from] : [],
        subject: answerSubject(message.subject, way),
        after: way === 'forward' ? [] : [...message.after, message.name].filter(Boolean).slice(-20),
        attachments: files.map(plainFile),
      },
      draft,
      files,
    );
  }
  /** Opens a draft again. */
  async edit(id: string): Promise<void> {
    if (this.session.composers.has(id)) return this.session.host.compose(id);
    const message = this.session.message(id);
    if (!message) return;
    const body = await this.session.host.bodies.read(message);
    const files: OutgoingFile[] = [];
    for (const file of message.attachments) {
      const bytes = await this.session.bytes(message, file);
      if (bytes) files.push({ ...file, bytes });
    }
    const pictureOf = (source: string): string | null =>
      files.find(({ inside }) => inside !== null && source === `cid:${inside}`)?.id ?? null;
    const { textSize } = this.session.library.preferences;
    const text: DraftText = body?.draft ?? {
      blocks: body?.html
        ? blocksOf(body.html, textSize, pictureOf)
        : (body?.text ?? '').split('\n').map((line) => textBlock('body', line)),
      quote: null,
      signature: null,
      of: null,
    };
    this.session.composers.set(id, new Composer(this.session, id, message, text, files));
    this.session.host.compose(id);
  }

  /** A letter to where a `mailto:` link leads. Such a link never adds files or sends by itself. */
  async mail(link: string, subject = ''): Promise<void> {
    const wish = readMailto(link);
    if (!wish) return;
    await this.write(wish.to, wish.subject || subject, wish.text, wish);
  }

  /** Leaves the list that a message came from. */
  async leave(message: Message): Promise<void> {
    const { leave } = message;
    if (leave === null) return;
    if (!leave.startsWith('mailto:')) return this.session.host.openLink(leave);
    await this.mail(leave, 'Unsubscribe');
  }

  /** Sends a message on by itself, as a rule wants. */
  async pass(message: Message, address: string): Promise<void> {
    const empty = this.empty(message);
    const to = readAddresses(address);
    const { host, locale, now } = this.session;
    const own = ownAddresses(this.session.library);
    // To oneself it would come back, and be sent on for ever.
    if (!empty || to.length === 0 || to.some((one) => own.has(plainAddress(one.address)))) return;
    const body = await host.bodies.read(message);
    const text = body?.text ?? message.excerpt;
    const html = body?.html ?? `<div style="white-space:pre-wrap">${safe(text)}</div>`;
    const head = forwardHead(message, locale());
    for (const file of message.attachments) {
      const bytes = await this.session.bytes(message, file);
      if (bytes) await host.bodies.putFile(empty.id, file.id, bytes);
    }
    await host.bodies.write(empty.id, {
      text: `${plainHtml(head)}\n${text}`,
      html: `${head}${bodyOf(html)}`,
    });
    this.session.put({
      ...empty,
      to,
      thread: empty.id,
      name: newName(empty.from.address),
      subject: answerSubject(message.subject, 'forward'),
      attachments: message.attachments,
      due: now(),
    });
    this.session.wind();
  }
}
