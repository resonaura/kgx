/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

/** One rolled-up statistics sample (Unix epoch seconds). Same shape as Haus `@haus/core` stats. */
export interface StatsDataPoint {
  readonly timestamp: number;
  readonly value?: number;
  readonly min?: number;
  readonly max?: number;
  readonly mean?: number;
  readonly last?: number;
  readonly sum?: number;
  readonly count?: number;
}

/** The statistic fields charts read; any richer metadata object (Haus's included) fits. */
export interface StatisticMetadata {
  readonly statisticId: string;
  readonly unit?: string;
  readonly kind?: 'gauge' | 'counter' | 'rate' | 'state';
}
