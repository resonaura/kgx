/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Sizes of the app switcher in points, as the owner measured them on macOS 27. */
export function switcherSizes(count: number, screen: number) {
  const items = Math.max(1, count);
  const gap = 6;
  const padding = 24;
  const margin = 108;
  const tile = Math.max(
    1,
    Math.min(128, Math.floor((screen - margin - (items - 1) * gap) / items)),
  );
  const part = tile / 128;
  const inset = Math.ceil(tile / 32);
  return {
    tile,
    gap,
    padding,
    width: items * tile + (items - 1) * gap + padding * 2,
    height: tile + padding * 2,
    radius: 58 * part,
    selection: { inset, size: tile - inset * 2, radius: 33.28 * part },
  };
}
