/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

// From Haus `apps/desktop/src/platform/credentials.ts` (its OS keyring factory).

/** One secret in the OS keyring: macOS Keychain, Windows Credential Manager, Linux Secret Service. */
export interface KeyringEntry {
  getPassword(): Promise<string | null>;
  setPassword(password: string): Promise<void>;
  deleteCredential(): Promise<boolean>;
}

export type KeyringEntryFactory = (service: string, account: string) => Promise<KeyringEntry>;

/** Opens `service`/`account` with `@napi-rs/keyring` (loaded on first use; optional dependency). */
export const createKeyringEntry: KeyringEntryFactory = async (service, account) => {
  if (!service || !account) throw new Error('Keyring entries need a service and an account.');
  const { AsyncEntry } = await import('@napi-rs/keyring');
  return new AsyncEntry(service, account, {
    linux: { store: 'secret-service' },
  });
};

/** A process-local keyring for tests and platforms without a secret store. */
export function createMemoryKeyring(): KeyringEntryFactory {
  const secrets = new Map<string, string>();
  return async (service, account) => {
    const key = `${service}\0${account}`;
    return {
      getPassword: async () => secrets.get(key) ?? null,
      setPassword: async (password) => {
        secrets.set(key, password);
      },
      deleteCredential: async () => secrets.delete(key),
    };
  };
}
