/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Days follow the writing: from right to left the first day of a week is the right one. A row of
 * columns turns over by itself. What is put in its place by the number of a column does not, and
 * asks here for the side where a line starts.
 */
export function atStart<T>(rtl: boolean, value: T): { left: T } | { right: T } {
  return rtl ? { right: value } : { left: value };
}

/** The side where a line ends. */
export function atEnd<T>(rtl: boolean, value: T): { left: T } | { right: T } {
  return atStart(!rtl, value);
}
