/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * What was last sent to the engine for the values that a layer moves by itself, by their name.
 * The style of such an element still tells where it began, and a screen reader has to know
 * whether it can be seen now.
 */
export const sentValues = new Map<string, number>();
