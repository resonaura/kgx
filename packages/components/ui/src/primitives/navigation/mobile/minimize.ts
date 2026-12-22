/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Distances in logical pixels, so a small wobble of the finger changes nothing. */
const DOWN = 24;
const UP = 12;
const TOP = 8;

export interface MinimizeState {
  readonly minimized: boolean;
  /** Where the page was when it last turned around. */
  readonly turn: number;
}

export const EXPANDED: MinimizeState = { minimized: false, turn: 0 };

/** A bar steps back while the page is read downwards and returns as soon as it moves up. */
export function minimizeOnScroll(state: MinimizeState, scrollTop: number): MinimizeState {
  // Overscroll at the top reports negative offsets; that is still the top.
  const top = Math.max(0, scrollTop);
  if (top <= TOP) return state.minimized || state.turn !== 0 ? EXPANDED : state;
  if (state.minimized) {
    if (top > state.turn) return { ...state, turn: top };
    return state.turn - top >= UP ? { minimized: false, turn: top } : state;
  }
  if (top < state.turn) return { ...state, turn: top };
  return top - state.turn >= DOWN ? { minimized: true, turn: top } : state;
}
