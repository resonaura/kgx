/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { phrase } from '../../locale/phrase.js';
import type { OutgoingFile } from './host.js';
import { changeMessages, excerptOf, know } from './library/change.js';
import type { Message } from './library/types.js';
import type { MailSession } from './session.js';

/** Tried again after this, when a server could not be reached. */
const AGAIN = 60_000;

/** What waits to be sent, and goes out in time. */
export class Post {
  private readonly going = new Set<string>();

  constructor(private readonly session: MailSession) {}

  /** Tells that a letter goes out soon, while it can still be stopped. */
  wait(id: string, until: number | null): void {
    if (until !== null && until > this.session.now()) this.session.set({ leaving: { id, until } });
    this.session.wind();
  }

  /** Takes back what has not gone out yet, and opens it again. */
  async undo(): Promise<void> {
    const { leaving } = this.session.view.state();
    this.session.set({ leaving: null });
    if (leaving && !this.going.has(leaving.id)) await this.hold(leaving.id);
  }

  /** Makes a draft again of a letter that waits. */
  async hold(id: string): Promise<void> {
    if (this.going.has(id)) return;
    this.session.store.set((library) => changeMessages(library, [id], () => ({ due: null })));
    await this.session.desk.edit(id);
  }

  schedule(id: string, due: number): void {
    this.session.store.set((library) => changeMessages(library, [id], () => ({ due })));
    this.session.wind();
  }

  async tick(now: number): Promise<void> {
    const due = this.session.library.messages.filter(
      (message) => message.due !== null && message.due <= now && !this.going.has(message.id),
    );
    await Promise.all(due.map((message) => this.send(message)));
  }

  private async files(message: Message): Promise<readonly OutgoingFile[]> {
    const all = message.attachments.map(async (file) => {
      const bytes = await this.session.host.bodies.file(message, file);
      if (bytes === null) throw new Error(file.name);
      return { ...file, bytes };
    });
    return Promise.all(all);
  }

  private async send(message: Message): Promise<void> {
    const { session } = this;
    const { host, library } = session;
    this.going.add(message.id);
    const name = message.subject || message.to[0]?.address || '';
    const done = session.busy(phrase('Sending “{name}”', { name }), message.account);
    try {
      const account = library.accounts.find(({ id }) => id === message.account);
      const body = await host.bodies.read(message);
      if (!account || !body) throw new Error('The message is not there any more.');
      const { draft, ...letter } = body;
      const at = session.now();
      const sent: Message = { ...message, at, due: null, read: true };
      const files = await this.files(message);
      await host.server.send({ account, message: sent, body: letter, files });
      await host.bodies.write(message.id, letter);
      const before = draft?.of;
      session.store.set((now) => {
        const mailbox = session.box(account.id, 'sent') ?? message.mailbox;
        const whole = excerptOf(letter);
        const moved = changeMessages(now, [message.id], () => ({
          mailbox,
          at,
          due: null,
          read: true,
          excerpt: message.excerpt || whole,
        }));
        const told = before
          ? changeMessages(moved, [before.id], () =>
              before.how === 'answer' ? { answered: true } : { forwarded: true },
            )
          : moved;
        return know(told, [...message.to, ...message.cc, ...message.bcc]);
      });
      if (library.preferences.sounds) host.sound('sent');
    } catch (error) {
      session.store.set((now) =>
        changeMessages(now, [message.id], () => ({ due: session.now() + AGAIN })),
      );
      const reason = error instanceof Error ? error.message : String(error);
      session.set({ trouble: phrase('“{name}” was not sent: {reason}', { name, reason }) });
    } finally {
      this.going.delete(message.id);
      const { leaving } = session.view.state();
      if (leaving?.id === message.id) session.set({ leaving: null });
      done();
      session.wind();
    }
  }
}
