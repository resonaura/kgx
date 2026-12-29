/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { readMailto } from '../../src/programs/mail/library/people.js';

it('reads what a link to an address asks for, and nothing that would add files', () => {
  expect(
    readMailto(
      'mailto:ann+tag@example.org,bo@example.org?subject=1%2B1%20%26%0Amore&cc=cy@example.org&body=Hi%0D%0Athere&attach=/etc/passwd',
    ),
  ).toEqual({
    to: [
      { name: '', address: 'ann+tag@example.org' },
      { name: '', address: 'bo@example.org' },
    ],
    cc: [{ name: '', address: 'cy@example.org' }],
    bcc: [],
    subject: '1+1 & more',
    text: 'Hi\nthere',
  });
  expect(readMailto('mailto:?to=ann@example.org&subject=50%')).toMatchObject({
    to: [{ address: 'ann@example.org' }],
    subject: '50%',
  });
  expect(readMailto('https://example.org')).toBeNull();
});
