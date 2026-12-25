/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ScrollAxisMetrics } from './style-split.js';

interface ThumbGeometry {
  readonly scrollable: boolean;
  readonly maxScroll: number;
  readonly trackLength: number;
  readonly thumbLength: number;
  readonly thumbOffset: number;
}

/** Computes proportional thumb size and offset along the available track. */
export function computeThumbGeometry(
  metrics: ScrollAxisMetrics,
  trackLength: number,
  minThumbLengthPx: number,
): ThumbGeometry {
  const maxScroll = Math.max(0, metrics.contentSize - metrics.viewportSize);
  const effectiveTrack = Math.max(0, trackLength);
  if (maxScroll <= 0.5 || metrics.viewportSize <= 0 || effectiveTrack <= 0) {
    return {
      scrollable: false,
      maxScroll: 0,
      trackLength: effectiveTrack,
      thumbLength: 0,
      thumbOffset: 0,
    };
  }
  const ratio = Math.min(1, metrics.viewportSize / metrics.contentSize);
  const clampedMin = Math.min(minThumbLengthPx, effectiveTrack);
  const thumbLength = Math.max(
    clampedMin,
    Math.min(effectiveTrack, Math.round(effectiveTrack * ratio)),
  );
  const travel = Math.max(0, effectiveTrack - thumbLength);
  const progress = Math.max(0, Math.min(1, metrics.offset / maxScroll));
  const thumbOffset = Math.round(travel * progress);
  return { scrollable: true, maxScroll, trackLength: effectiveTrack, thumbLength, thumbOffset };
}
