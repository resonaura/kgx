/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { linkTo, type ProgramLink } from '../links.js';
import type { MailSession } from './session.js';

const ACCOUNTS = 'accounts';
/** Leads to an account in the settings of Mail; without one a new account is begun. */
export const linkToAccount = (id = 'new'): string => linkTo('page', `${ACCOUNTS}/${id}`);

/** Does what the links ask for that Mail was opened with. */
export function followMail(session: Pick<MailSession, 'set'>, links: readonly ProgramLink[]): void {
  for (const { kind, name } of links) {
    if (kind !== 'page') continue;
    const [page, ...rest] = name.split('/');
    if (page === ACCOUNTS) session.set({ settings: 'accounts', account: rest.join('/') || null });
  }
}
