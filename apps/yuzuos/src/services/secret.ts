/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Secret } from '@kgx/desktop/programs';
import { createKeyringEntry, type KeyringEntryFactory } from '@kgx/platform-desktop';

/** The key of the assistant in the keyring of the system, for the shell and for its settings. */
export function openSecret(open: KeyringEntryFactory = createKeyringEntry): Secret {
  const entry = () => open('com.kazumigx.yuzuos', 'assistant');
  return {
    get: async () => (await entry()).getPassword(),
    set: async (text) => {
      const one = await entry();
      if (text !== null) await one.setPassword(text);
      else await one.deleteCredential();
    },
  };
}
