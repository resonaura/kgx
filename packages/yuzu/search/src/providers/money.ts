/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { exchange, exchangeIn } from '../answers/money.js';
import { writeNumber } from '../answers/sum.js';
import type { SearchHost } from '../host.js';
import type { SearchProvider } from '../provider.js';

/** Converts currencies. The host brings the rates, and only when the person has switched them on. */
export const money = (host: SearchHost): SearchProvider => ({
  id: 'money',
  group: 'Answer',
  priority: 200,
  takes: (query) => host.rates !== undefined && exchangeIn(query) !== null,
  search: async (query, signal) => {
    const asked = exchangeIn(query);
    const known = await host.rates?.(signal);
    const made = asked && known ? exchange(asked, known) : null;
    if (!asked || !known || made === null) return [];
    const sum = made.toFixed(2);
    const large = `${writeNumber(Number(sum), 2)} ${asked.to}`;
    const from = `${writeNumber(asked.amount, 2)} ${asked.from}`;
    return [
      {
        key: 'money',
        score: 1,
        title: large,
        detail: from,
        icon: { name: 'refresh' },
        actions: [{ id: 'copy', label: 'Copy Answer', run: () => host.copy(sum) }],
        preview: {
          title: from,
          large,
          rows: [
            ['Rates of', new Date(known.at).toLocaleString()],
            ...(known.source === undefined ? [] : [['Source', known.source] as const]),
          ],
        },
      },
    ];
  },
});
