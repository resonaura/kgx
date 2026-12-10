/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

export interface BoxShadow {
  offsetX: number
  offsetY: number
  blurRadius: number
  spreadRadius: number
  color: string
  /** Draw inside the border box, like CSS `inset`. */
  inset?: boolean
}

/** One CSS `text-shadow` entry. */
export interface TextShadow {
  offsetX: number
  offsetY: number
  blurRadius?: number
  color: string
}

/** A shadow list the element eases to and back from its own, forever (CSS `alternate`). */
export interface ShadowPulse {
  boxShadow: BoxShadow | BoxShadow[]
  /** Milliseconds for one way. */
  periodMs: number
}

/** Per-side border colours, text shadows and shadow pulses on a `StyleDesc`. */
export interface StyleEffects {
  /** Per-side colours; a side left out takes `borderColor`. */
  borderTopColor?: string
  borderRightColor?: string
  borderBottomColor?: string
  borderLeftColor?: string
  boxShadowPulse?: ShadowPulse
  /** Inherited by descendant text, like `color`; the first entry is painted on top. */
  textShadow?: TextShadow[]
}
