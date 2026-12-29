/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '@kgx/desktop';
import { placeKey, type Remote } from './remote.js';

type Gone = Omit<Remote, 'flags'>;
interface Work {
  readonly gone: readonly Gone[];
  readonly dropped: readonly string[];
  readonly renamed: readonly { readonly box: string; readonly name: string }[];
}
const NOTHING: Work = { gone: [], dropped: [], renamed: [] };

const isWork = (value: unknown): value is Work =>
  typeof value === 'object' &&
  value !== null &&
  'gone' in value &&
  'dropped' in value &&
  'renamed' in value &&
  [value.gone, value.dropped, value.renamed].every((one) => Array.isArray(one));

/**
 * What the servers still have to learn and the library cannot show, because it is not in it any
 * more. It is kept, so what was thrown away on a train does not come back.
 */
export class Todo {
  private readonly work: Map<string, Work>;

  constructor(private readonly port: StorePort) {
    const source = port.load();
    let read: unknown = null;
    try {
      read = source === null ? null : JSON.parse(source);
    } catch {
      // It cannot be read, so the servers keep what they have. Nothing is lost by that.
    }
    const all = typeof read === 'object' && read !== null ? Object.entries(read) : [];
    this.work = new Map(all.flatMap(([id, one]) => (isWork(one) ? [[id, one] as const] : [])));
  }

  of(account: string): Work {
    return this.work.get(account) ?? NOTHING;
  }
  private put(account: string, change: Partial<Work>): void {
    const next = { ...this.of(account), ...change };
    const empty = Object.values(next).every(({ length }) => length === 0);
    if (empty) this.work.delete(account);
    else this.work.set(account, next);
    this.port.save(JSON.stringify(Object.fromEntries(this.work)));
  }

  gone({ account, box, era, id }: Gone): void {
    if (id === '') return;
    this.put(account, { gone: [...this.of(account).gone, { account, box, era, id }] });
  }
  dropped(account: string, box: string): void {
    this.put(account, { dropped: [...this.of(account).dropped, box] });
  }
  renamed(account: string, box: string, name: string): void {
    const others = this.of(account).renamed.filter((one) => one.box !== box);
    this.put(account, { renamed: [...others, { box, name }] });
  }
  done(
    account: string,
    what: { gone?: readonly Gone[]; dropped?: string; renamed?: string },
  ): void {
    const { gone, dropped, renamed } = this.of(account);
    const over = new Set(what.gone?.map(placeKey));
    this.put(account, {
      gone: gone.filter((one) => !over.has(placeKey(one))),
      dropped: dropped.filter((one) => one !== what.dropped),
      renamed: renamed.filter((one) => one.box !== what.renamed),
    });
  }
  /** An account that was taken away has nothing to do any more. */
  forget(account: string): void {
    if (this.work.has(account)) this.put(account, NOTHING);
  }
}
