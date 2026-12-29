/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createKeyringEntry, type KeyringEntryFactory } from '@kgx/platform-desktop';

/** The passwords of accounts, in the keyring of the system and nowhere else. */
export interface Passwords {
  readonly get: (account: string) => Promise<string | null>;
  readonly keep: (account: string, password: string | null) => Promise<void>;
}
export function passwordsHere(open: KeyringEntryFactory = createKeyringEntry): Passwords {
  const entry = (account: string) => open('com.kazumigx.yuzuos', `mail/${account}`);
  return {
    get: async (account) => (await entry(account)).getPassword(),
    keep: async (account, password) => {
      const one = await entry(account);
      if (password !== null) return void (await one.setPassword(password));
      // There may be none, as for an account that only this computer has.
      if ((await one.getPassword()) !== null) await one.deleteCredential();
    },
  };
}
