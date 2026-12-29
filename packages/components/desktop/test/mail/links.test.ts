/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import { readLink } from '../../src/programs/links.js';
import { followMail, linkToAccount } from '../../src/programs/mail/links.js';
import type { MailSession } from '../../src/programs/mail/session.js';

it('opens the accounts from the settings of the desktop, and leaves other links alone', () => {
  const set = vi.fn();
  const session: Pick<MailSession, 'set'> = { set };
  const go = (link: string): void => followMail(session, [readLink(link) ?? []].flat());
  go(linkToAccount('work account/1'));
  expect(set).toHaveBeenLastCalledWith({ settings: 'accounts', account: 'work account/1' });
  go(linkToAccount());
  expect(set).toHaveBeenLastCalledWith({ settings: 'accounts', account: 'new' });
  go('yuzu:page/elsewhere');
  go('yuzu:note/a');
  expect(set).toHaveBeenCalledTimes(2);
});
