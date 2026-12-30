/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import type { Account } from '../../lock/ports.js';
import type { WebPlatformLockAdapter } from '../../lock/web.js';

export interface Person extends Account {
  /** May change the computer for everyone. */
  readonly admin?: boolean;
}
/** Several people who share what others may not see. */
export interface Group {
  readonly id: string;
  readonly members: readonly string[];
}
export interface PeopleState {
  readonly me: Person;
  readonly others: readonly Person[];
  readonly groups?: readonly Group[];
}
export interface NewPerson {
  readonly id: string;
  readonly name: string;
  readonly password: string;
  readonly admin: boolean;
}
export type PersonChange = Partial<Omit<NewPerson, 'id'>>;
/**
 * Changes who may use the computer. Each rejects with a reason in words. `proof` is the password of
 * whoever does it, and is asked for only where the system does not ask by itself.
 */
export interface PeopleManager {
  readonly asks: boolean;
  readonly add: (person: NewPerson, proof: string) => Promise<void>;
  readonly change: (id: string, change: PersonChange, proof: string) => Promise<void>;
  readonly remove: (id: string, keepFiles: boolean, proof: string) => Promise<void>;
  readonly groups?: {
    readonly add: (id: string) => Promise<void>;
    readonly remove: (id: string) => Promise<void>;
    readonly setMembers: (id: string, members: readonly string[]) => Promise<void>;
  };
  /** Goes on as another person, whose password it takes. */
  readonly switchTo?: (id: string, password: string) => Promise<void>;
  /** Whether the first person comes in without a password as the computer starts. */
  readonly automatic?: Port<boolean> & {
    readonly set: (on: boolean, proof: string) => Promise<void>;
  };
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
  /** Left out where the people of the computer cannot be changed. */
  readonly manager?: PeopleManager;
  readonly pickPicture?: () => Promise<string | undefined>;
}

/** The accounts of a demo that lives in a browser. */
export function webPeople({
  profile,
  accounts,
  automatic,
  auth,
}: WebPlatformLockAdapter): PeoplePort {
  const read = (): PeopleState => {
    const me = profile.state();
    return {
      me: { ...me, admin: auth.isAdmin(me.id) },
      others: accounts
        .state()
        .filter(({ id }) => id !== me.id)
        .map((one) => ({ ...one, admin: auth.isAdmin(one.id) })),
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
    changePassword: (current, next, hint) => auth.change(current, next, hint),
    manager: {
      asks: true,
      add: ({ id, name, password, admin }, proof) => auth.addUser(id, name, password, proof, admin),
      change: (id, change, proof) => auth.manage(proof, { id, ...change }),
      remove: (id, _keepFiles, proof) => auth.manage(proof, { remove: id }),
      switchTo: (id, password) => auth.switchUser(id, password),
      automatic: {
        state: automatic.state,
        subscribe: automatic.subscribe,
        set: (on, proof) => auth.manage(proof, { automatic: on }),
      },
    },
    verify: async (password) =>
      (await auth.verify(profile.state().id, password, new AbortController().signal)).ok,
  };
}
