/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { phrase } from '../../locale/phrase.js';
import { newId } from '../notes/text/types.js';
import type { Fetched, Progress } from './host.js';
import { arrive, changeMessages, removeMessages } from './library/change.js';
import type { Account, Message } from './library/types.js';
import type { MailSession } from './session.js';

/** As soon as it can be: servers that tell by themselves are asked now and then all the same. */
const SOON = 5 * 60_000;

/** Asks the servers for what is new. */
export class Fetcher {
  /** Told of what came. */
  onNew: (messages: readonly Message[]) => void = () => undefined;
  private readonly going = new Map<string, AbortController>();
  /** A question that came while the last one was still answered. */
  private readonly again = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private watches = new Map<string, () => void>();

  constructor(private readonly session: MailSession) {}

  start(): () => void {
    const { store, host } = this.session;
    let before = store.state();
    this.follow();
    const stop = store.subscribe(() => {
      const after = store.state();
      if (after === before) return;
      const [old, now] = [before, after];
      before = after;
      host.server.tell?.(old, now);
      if (old.accounts !== now.accounts) this.follow();
      if (old.preferences.every !== now.preferences.every) this.wind();
    });
    void this.all();
    return () => {
      stop();
      clearTimeout(this.timer);
      for (const end of this.watches.values()) end();
      this.watches.clear();
      for (const one of this.going.values()) one.abort();
    };
  }

  private accounts(): readonly Account[] {
    return this.session.library.accounts.filter(({ on }) => on);
  }
  private follow(): void {
    const { server } = this.session.host;
    if (!server.watch) return;
    const now = this.accounts();
    for (const [id, end] of this.watches)
      if (!now.some((one) => one.id === id)) {
        end();
        this.watches.delete(id);
      }
    for (const account of now)
      if (!this.watches.has(account.id))
        this.watches.set(
          account.id,
          server.watch(account, () => void this.one(account.id)),
        );
  }
  private wind(): void {
    clearTimeout(this.timer);
    const { every } = this.session.library.preferences;
    if (every !== null)
      this.timer = setTimeout(() => void this.all(), every === 0 ? SOON : every * 60_000);
  }

  async all(): Promise<void> {
    await Promise.all(this.accounts().map(({ id }) => this.one(id)));
    this.session.set({ fetched: this.session.now() });
    this.wind();
  }

  async one(id: string): Promise<void> {
    const { session } = this;
    const account = this.accounts().find((one) => one.id === id);
    if (!account) return;
    if (this.going.has(id)) return void this.again.add(id);
    const stop = new AbortController();
    this.going.set(id, stop);
    const activity = newId();
    const tell = (progress: Progress): void => {
      const others = session.view.state().activity.filter((one) => one.id !== activity);
      session.set({ activity: [...others, { ...progress, id: activity }] });
    };
    try {
      const said = phrase('Checking for Mail…');
      tell({ said, account: id, part: null });
      const found = await session.host.server.fetch(account, session.library, tell, stop.signal);
      if (!stop.signal.aborted) await this.take(found, account);
    } catch (error) {
      if (!stop.signal.aborted) {
        const reason = error instanceof Error ? error.message : String(error);
        session.set({
          trouble: {
            ...phrase('Mail cannot be fetched: {reason}', { reason }),
            about: account.name,
          },
        });
      }
    } finally {
      this.going.delete(id);
      session.set({ activity: session.view.state().activity.filter((one) => one.id !== activity) });
    }
    if (this.again.delete(id)) await this.one(id);
  }

  private async take(
    { mailboxes, incoming, changed, gone }: Fetched,
    account: Account,
  ): Promise<void> {
    const { session } = this;
    const { bodies } = session.host;
    // First the texts, so that nothing in the list is without its own.
    await Promise.all(
      incoming.map(({ id, body }) =>
        body.text === '' && !body.html ? undefined : bodies.write(id, body),
      ),
    );
    let fresh: readonly Message[] = [];
    let forward: readonly { readonly message: string; readonly to: string }[] = [];
    session.store.set((before) => {
      let library = before;
      if (mailboxes) {
        const others = library.mailboxes.filter((one) => one.account !== account.id);
        library = { ...library, mailboxes: [...others, ...mailboxes] };
      }
      if (gone.length > 0) library = removeMessages(library, gone);
      if (changed.length > 0) {
        const known = new Map(changed.map((one) => [one.id, one]));
        library = changeMessages(library, known.keys(), ({ id }) => known.get(id) ?? {});
      }
      const arrived = arrive(library, incoming, session.now());
      ({ fresh, forward } = arrived);
      return arrived.library;
    });
    if (gone.length > 0) await bodies.remove(gone);
    // What was there from before the account was added is no news.
    const recent = fresh.filter(({ at }) => at > session.now() - 2 * 86_400_000);
    if (recent.length > 0) {
      if (session.library.preferences.sounds) session.host.sound('new');
      this.onNew(recent);
    }
    // Nor is it sent on to others by a rule.
    const news = new Set(recent.map(({ id }) => id));
    for (const { message, to } of forward) {
      if (!news.has(message)) continue;
      const one = session.message(message);
      if (one) await session.desk.pass(one, to);
    }
  }
}
