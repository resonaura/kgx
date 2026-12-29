/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '@kgx/desktop';
import type { InternetAccount, InternetAccountsPort } from '@kgx/desktop/programs';
import { connectMail } from '@kgx/yuzu-data/client';
import { openReader, type Reader } from '../../kept/watched.js';

export type ConnectAccounts = (file: string) => Promise<Reader<readonly InternetAccount[]>>;

const connectReader: ConnectAccounts = async (file) => {
  const { accounts, close } = await connectMail({ file, readOnly: true });
  return { load: accounts, close };
};
const EVERY = 2000;

/** The accounts of Mail for the settings. They are only read: Mail itself changes them. */
export function followAccounts(options: {
  readonly file: string;
  readonly open: (id?: string) => void;
  readonly report: (error: unknown) => void;
  readonly everyMs?: number;
  readonly connect?: ConnectAccounts;
}): { readonly port: InternetAccountsPort; readonly stop: () => void } {
  const { file, open, report, everyMs = EVERY, connect = connectReader } = options;
  const accounts = createValue<readonly InternetAccount[]>([]);
  const read = openReader(file, connect);
  let said = '';
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  const look = async (): Promise<void> => {
    try {
      const now = (await read()) ?? [];
      said = '';
      if (JSON.stringify(now) !== JSON.stringify(accounts.state())) accounts.set(() => now);
    } catch (error) {
      if (said !== String(error)) report(error);
      said = String(error);
    }
    if (!stopped) timer = setTimeout(() => void look(), everyMs);
  };
  void look();
  return {
    port: { state: accounts.state, subscribe: accounts.subscribe, open },
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
