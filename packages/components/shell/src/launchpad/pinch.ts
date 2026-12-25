/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface PinchEvent {
  readonly phase: 'begin' | 'update' | 'end' | 'cancel';
  readonly fingers: number;
  /** Of the distance of the fingers at the beginning. */
  readonly scale: number;
}

/** Four fingers that close to this part of their distance open the Launchpad; opened, they close it. */
export const PINCH_CLOSE = 0.78;
export const PINCH_OPEN = 1 / PINCH_CLOSE;

/** Tells one gesture from another: it answers once, and only when all four fingers took part. */
export function createPinch(): (event: PinchEvent) => 'open' | 'close' | null {
  let watching = false;
  return ({ phase, fingers, scale }) => {
    if (phase === 'begin') watching = fingers === 4;
    if (fingers !== 4 || phase === 'cancel') watching = false;
    if (!watching || phase === 'begin' || !(scale > 0)) return null;
    if (phase === 'end') watching = false;
    if (scale > PINCH_CLOSE && scale < PINCH_OPEN) return null;
    watching = false;
    return scale <= PINCH_CLOSE ? 'open' : 'close';
  };
}
