/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * A surface has one outline. A rim of glass is drawn inside the border of its surface, and both
 * together look like a mistake: two lines a pixel apart, which part at every corner.
 */

const invisible = (color: string) => color === 'transparent' || color.endsWith(', 0)');

function hasBorder(element: Element): boolean {
  const { borderTopWidth, borderTopStyle, borderTopColor } = getComputedStyle(element);
  return parseFloat(borderTopWidth) > 0 && borderTopStyle !== 'none' && !invisible(borderTopColor);
}

/** The surfaces on the page that have a border and a rim. */
export function doubleOutlines(): string[] {
  return [...document.querySelectorAll('[data-kgx-glass-rim]')].flatMap((rim) => {
    const surface = rim.parentElement;
    if (!surface || getComputedStyle(rim).opacity === '0' || !hasBorder(surface)) return [];
    return [surface.dataset.kgxKind ?? surface.tagName.toLowerCase()];
  });
}
