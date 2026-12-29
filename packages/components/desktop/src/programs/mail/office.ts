/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Account, Rule, Signature, SmartMailbox } from './library/types.js';
import {
  idsIn,
  removeAccount,
  removeFolder,
  without,
  writeAccount,
  writeFolder,
  written,
} from './library/office.js';
import type { MailSession } from './session.js';

/** What the person sets up: accounts, mailboxes, rules and signatures. */
export class Office {
  constructor(private readonly session: MailSession) {}

  private close(): void {
    this.session.set({ dialog: null });
  }

  smart(mailbox: SmartMailbox): void {
    this.session.store.set((library) => ({ ...library, smart: written(library.smart, mailbox) }));
    this.close();
    this.session.go(`smart:${mailbox.id}`);
  }
  removeSmart(id: string): void {
    this.session.store.set((library) => ({ ...library, smart: without(library.smart, id) }));
    if (this.session.library.preferences.place === `smart:${id}`) this.session.go('inbox');
  }
  rule(rule: Rule): void {
    this.session.store.set((library) => ({ ...library, rules: written(library.rules, rule) }));
    this.close();
  }
  removeRule(id: string): void {
    this.session.store.set((library) => ({ ...library, rules: without(library.rules, id) }));
  }
  folder(id: string | null, account: string, name: string): void {
    this.session.store.set((library) => writeFolder(library, id, account, name));
    this.close();
  }
  removeFolder(id: string): void {
    this.session.act((library) => removeFolder(library, id));
  }
  signature(signature: Signature): void {
    this.session.store.set((library) => ({
      ...library,
      signatures: written(library.signatures, signature),
    }));
  }
  removeSignature(id: string): void {
    this.session.store.set((library) => ({
      ...library,
      signatures: without(library.signatures, id),
      accounts: library.accounts.map((one) =>
        one.signature === id ? { ...one, signature: null } : one,
      ),
    }));
  }
  /** Throws away for good what is in the trash or in the junk. */
  empty(role: 'trash' | 'junk'): void {
    this.session.forget(idsIn(this.session.library, role));
  }

  /** Tries the servers first, where there are any. */
  async account(account: Account, password: string): Promise<void> {
    const { host, store, fetcher } = this.session;
    await host.accounts?.check?.(account, password);
    if (password !== '') await host.accounts?.keep?.(account.id, password);
    store.set((library) => writeAccount(library, account));
    void fetcher.one(account.id);
  }
  async removeAccount(id: string): Promise<void> {
    const { host, store, library } = this.session;
    const mine = library.messages.filter(({ account }) => account === id).map((one) => one.id);
    this.session.set({ chosen: [] });
    store.set((now) => removeAccount(now, id));
    await host.bodies.remove(mine);
    await host.accounts?.keep?.(id, null);
  }
}
