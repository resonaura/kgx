/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import { speaksWithApple, type ApplePart, type SettingsPort } from '@kgx/desktop';
import { AppleAccount, type AppleKeep } from '@kgx/desktop/programs';
import { createKeyringEntry, type KeyringEntryFactory } from '@kgx/platform-desktop';
import { stateFile } from '../../apps/folders.js';
import { openShared } from '../store.js';

/**
 * The session of the Apple Account in the keyring of the system. The keyring does not tell of a
 * change, so a file beside the other states does. Nothing of the account is in that file.
 */
export function appleKeep(
  env: NodeJS.ProcessEnv,
  report: (error: unknown) => void,
  open: KeyringEntryFactory = createKeyringEntry,
): AppleKeep {
  const entry = () => open('com.kazumigx.yuzuos', 'apple');
  const mark = openShared(join(dirname(stateFile(env)), 'apple.json'), report);
  return {
    get: async () => (await entry()).getPassword(),
    set: async (text) => {
      const one = await entry();
      if (text !== null) await one.setPassword(text);
      else if ((await one.getPassword()) !== null) await one.deleteCredential();
      mark.save(JSON.stringify({ changed: Date.now() }));
    },
    watch: mark.watch,
  };
}

/** The Apple Account of this person, for one program. */
export function openApple(
  env: NodeJS.ProcessEnv,
  report: (error: unknown) => void,
  /** Which part of the wishes the program is, and where the wishes are. */
  part?: { readonly id: ApplePart; readonly wishes: Pick<SettingsPort, 'state' | 'subscribe'> },
): { readonly account: AppleAccount; readonly stop: () => void } {
  const account = new AppleAccount(appleKeep(env, report), report);
  const stops = [account.start()];
  if (part) {
    const { id, wishes } = part;
    const look = (): void => account.allow(speaksWithApple(wishes.state().wishes.apple, id));
    look();
    stops.push(wishes.subscribe(look));
  }
  return { account, stop: () => stops.forEach((stop) => stop()) };
}
