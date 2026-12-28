/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostBounds } from '@kgx/host';
import type { CardCollisionRect } from '../types.js';

interface RawCardEntry {
  readonly id: string;
  screenX: number;
  screenY: number;
  readonly scrollAtMeasure: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

export interface WeatherBoundsRegistry {
  readonly viewport: { x: number; y: number; width: number; height: number };
  viewportReady: boolean;
  scrollTop: number;
  readonly rawCards: Map<string, RawCardEntry>;
  readonly cards: Map<string, CardCollisionRect>;
}

export function createBoundsRegistry(): WeatherBoundsRegistry {
  return {
    viewport: { x: 0, y: 0, width: 960, height: 640 },
    viewportReady: false,
    scrollTop: 0,
    rawCards: new Map(),
    cards: new Map(),
  };
}

function projectRawCard(reg: WeatherBoundsRegistry, raw: RawCardEntry): CardCollisionRect {
  return {
    id: raw.id,
    x: raw.screenX - reg.viewport.x,
    contentY: raw.screenY - reg.viewport.y + raw.scrollAtMeasure,
    width: raw.width,
    height: raw.height,
    radius: raw.radius,
  };
}

/**
 * Updates the Weather viewport bounds and immediately re-projects all already-registered
 * cards so raindrop impacts align accurately on frame 1 even when child cards mount before parent.
 */
export function setViewportBounds(reg: WeatherBoundsRegistry, bounds: HostBounds): void {
  reg.viewport.x = bounds.x;
  reg.viewport.y = bounds.y;
  reg.viewport.width = bounds.width;
  reg.viewport.height = bounds.height;
  reg.viewportReady = true;

  for (const raw of reg.rawCards.values()) {
    reg.cards.set(raw.id, projectRawCard(reg, raw));
  }
}

export function setCardBounds(
  reg: WeatherBoundsRegistry,
  id: string,
  bounds: HostBounds,
  radius: number,
): void {
  if (bounds.width <= 0 || bounds.height <= 0) return;
  const raw: RawCardEntry = {
    id,
    screenX: bounds.x,
    screenY: bounds.y,
    scrollAtMeasure: reg.scrollTop,
    width: bounds.width,
    height: bounds.height,
    radius,
  };
  reg.rawCards.set(id, raw);
  if (reg.viewportReady) {
    reg.cards.set(id, projectRawCard(reg, raw));
  }
}

export function removeCardBounds(reg: WeatherBoundsRegistry, id: string): void {
  reg.rawCards.delete(id);
  reg.cards.delete(id);
}

/** Whether any part of a card that is followed is in view. One that was not measured yet counts. */
export function isCardSeen(reg: WeatherBoundsRegistry | undefined, id: string): boolean {
  const card = reg?.cards.get(id);
  if (!reg || !card) return true;
  const top = card.contentY - reg.scrollTop;
  return top < reg.viewport.height && top + card.height > 0;
}
