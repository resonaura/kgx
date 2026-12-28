/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { UpcomingEventItem } from './calendar.js';

/** What the calendar widget shows where there is no calendar, as in the gallery. */
export const SAMPLE_EVENTS: readonly UpcomingEventItem[] = [
  {
    key: 'demo-evt-1',
    title: 'Design Review',
    timeLabel: '14:00 – 15:00',
    color: 'hueBlue',
    deepLink: '',
  },
  {
    key: 'demo-evt-2',
    title: 'Product Sync',
    timeLabel: '16:30 – 17:00',
    color: 'hueGreen',
    deepLink: '',
  },
];
