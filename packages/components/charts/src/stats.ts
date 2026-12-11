/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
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
