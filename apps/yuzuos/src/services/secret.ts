/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Secret } from '@kgx/desktop/programs';
import type { KeyringEntryFactory } from '@kgx/platform-desktop';
import { createYuzuKeyringEntry } from './access/keyring.js';

/** The key of the assistant in the native YuzuOS keychain, for the shell and for its settings. */
export function openSecret(open: KeyringEntryFactory = createYuzuKeyringEntry): Secret {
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
