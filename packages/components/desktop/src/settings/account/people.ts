/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import type { Account } from '../../lock/ports.js';
import type { WebPlatformLockAdapter } from '../../lock/web.js';

export interface Person extends Account {
  /** May change the computer for everyone. */
  readonly admin?: boolean;
}
export interface PeopleState {
  readonly me: Person;
  readonly others: readonly Person[];
}
/** The people of the computer, and what its person may change of their own account. */
export interface PeoplePort extends Port<PeopleState> {
  readonly rename: (name: string) => Promise<void>;
  /** Takes the picture, the emoji or the letters, and the colour under them. */
  readonly setPicture: (from: Account) => Promise<void>;
  /** Rejects with a reason in words when the password does not change. */
  readonly changePassword: (current: string, next: string, hint: string) => Promise<void>;
  /** Whether it is the password of the person. */
  readonly verify: (password: string) => Promise<boolean>;
  /** Hints are kept only where the lock screen shows them. */
  readonly hints?: boolean;
  /** Lets the person choose a picture where a page cannot. It is a `data:` address. */
  readonly pickPicture?: () => Promise<string | undefined>;
}

/** The accounts of a demo that lives in a browser. */
export function webPeople({
  profile,
  accounts,
  auth,
}: Pick<WebPlatformLockAdapter, 'profile' | 'accounts' | 'auth'>): PeoplePort {
  const read = (): PeopleState => {
    const me = profile.state();
    return {
      me: { ...me, admin: me.id === 'yuzu' },
      others: accounts
        .state()
        .filter(({ id }) => id !== me.id)
        .map((one) => ({ ...one, admin: one.id === 'yuzu' })),
    };
  };
  const state = createValue(read());
  const again = (): void => state.set(read);
  // They live as long as the page does.
  profile.subscribe(again);
  accounts.subscribe(again);
  const update = async (patch: Partial<Account>): Promise<void> =>
    profile.update?.({ ...profile.state(), ...patch });
  return {
    state: state.state,
    subscribe: state.subscribe,
    hints: true,
    rename: (name) => update({ name }),
    setPicture: ({ avatar, art, color }) => update({ avatar, art, color }),
    changePassword: async (current, next, hint) => auth.change?.(current, next, hint),
    verify: async (password) =>
      (await auth.verify(profile.state().id, password, new AbortController().signal)).ok,
  };
}
