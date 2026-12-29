/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LogPort } from '../../../core/log/types.js';
import { osLog, type OsLog } from '../../../core/log/bus.js';
import { lineText } from '../log/book.js';
import type { PageLog } from './oslog.js';

const SYSTEM = 'system.log';

/** The messages of a page, which are those of this system as it runs, and its reports. */
export function pageLogPort(page: PageLog, name: string, log: OsLog = osLog): LogPort {
  const written = (): string => `${log.recent().map(lineText).join('\n')}\n`;
  return {
    device: { name, kind: 'browser' },
    follow: ({ entries }) => {
      entries(log.recent());
      return log.follow(entries);
    },
    reports: () =>
      Promise.resolve([
        ...page.reports(),
        { id: SYSTEM, kind: 'system', name: SYSTEM, time: Date.now() },
      ]),
    read: ({ id }) => {
      if (id === SYSTEM) return Promise.resolve(written());
      const found = page.reports().find((one) => one.id === id);
      return found
        ? Promise.resolve(found.text)
        : Promise.reject(new Error('This report is not there any more.'));
    },
    onReports: (listener) => page.onReports(listener),
    remove: ({ id }) => Promise.resolve(page.remove(id)),
  };
}
