/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupPoint, MarkupTool } from '../types.js';

const PICK_TOOLS = ['choose-rect', 'choose-oval', 'lasso', 'smart-lasso', 'alpha'] as const;
export type PickTool = (typeof PICK_TOOLS)[number];

/** It chooses a part of the picture, and draws nothing. */
export const isPickTool = (tool: MarkupTool): tool is PickTool =>
  PICK_TOOLS.some((one) => one === tool);

/** The closed line that a tool has drawn when the pointer is at `at`. */
export function lineOf(
  tool: PickTool,
  start: MarkupPoint,
  way: readonly MarkupPoint[],
  at: MarkupPoint,
): readonly MarkupPoint[] {
  if (tool === 'choose-rect') return [start, { x: at.x, y: start.y }, at, { x: start.x, y: at.y }];
  if (tool !== 'choose-oval') return [...way, at];
  const [cx, cy] = [(start.x + at.x) / 2, (start.y + at.y) / 2];
  const [rx, ry] = [Math.abs(at.x - start.x) / 2, Math.abs(at.y - start.y) / 2];
  return Array.from({ length: 96 }, (_, index) => {
    const angle = (index / 96) * Math.PI * 2;
    return { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry };
  });
}
