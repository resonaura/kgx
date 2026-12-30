/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { LocatorSession } from '../../programs/locator/index.js';
import { AppleAccount, getDefaultSyncProxy } from '../../programs/sync/index.js';

/** Locator, which looks again when the account comes or goes. */
export function openPageLocator(): LocatorSession {
  const apple = pageApple();
  const session = new LocatorSession(apple ? { apple } : {});
  apple?.follow(() => void session.refresh());
  return session;
}

let account: AppleAccount | undefined;

/**
 * The Apple Account on a page. It lives as long as the page does: a browser has no safe place for it.
 * A page reaches Apple only through a server beside it, and without one there is none.
 */
export function pageApple(): AppleAccount | undefined {
  if (account || getDefaultSyncProxy() === undefined) return account;
  let kept: string | null = null;
  account = new AppleAccount(
    {
      get: () => Promise.resolve(kept),
      set: (text) => {
        kept = text;
        return Promise.resolve();
      },
    },
    (error) => console.warn(String(error)),
  );
  account.start();
  return account;
}
