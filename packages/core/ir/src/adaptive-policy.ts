/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Layout decisions shared by components: how many columns fit, what overflows, what opens how. */

import { usableExtent, type AdaptiveEnvironment } from './adaptive.js';
import { DEFAULT_BREAKPOINTS } from './geometry.js';

export interface ColumnFit {
  readonly columns: number;
  readonly columnWidth: number;
}

/**
 * How many equal columns of at least `min` fit. There is always one, as narrow as the room is.
 * With `max`, columns stop growing and the rest of the room stays free.
 */
export function fitColumns(options: {
  readonly available: number;
  readonly min: number;
  readonly max?: number;
  readonly gap?: number;
  readonly limit?: number;
}): ColumnFit {
  const available = Number.isFinite(options.available) ? Math.max(0, options.available) : 0;
  const gap = Math.max(0, options.gap ?? 0);
  const min = Math.max(1, options.min);
  const fitting = Math.max(1, Math.floor((available + gap) / (min + gap)));
  const columns = Math.min(fitting, Math.max(1, Math.floor(options.limit ?? fitting)));
  const width = Math.max(0, (available - gap * (columns - 1)) / columns);
  return {
    columns,
    columnWidth: options.max === undefined ? width : Math.min(width, Math.max(min, options.max)),
  };
}

export interface PriorityItem {
  readonly id: string;
  readonly width: number;
  /** Higher stays visible longer. Items of one priority leave from the end. */
  readonly priority?: number;
  /** Never moves into the overflow menu, such as the only way out of a screen. */
  readonly pinned?: boolean;
}

export interface PriorityFit {
  readonly visible: readonly string[];
  readonly overflow: readonly string[];
}

/** Splits a row of actions into those that fit and those that move behind an overflow button. */
export function fitByPriority(
  items: readonly PriorityItem[],
  options: { readonly available: number; readonly gap?: number; readonly overflowWidth: number },
): PriorityFit {
  const gap = Math.max(0, options.gap ?? 0);
  const available = Number.isFinite(options.available) ? options.available : 0;
  const total = items.reduce((sum, item) => sum + item.width, 0) + gap * (items.length - 1);
  if (items.length === 0 || total <= available) {
    return { visible: items.map((item) => item.id), overflow: [] };
  }
  const order = items
    .map((item, index) => ({ item, index }))
    .toSorted(
      (a, b) =>
        Number(b.item.pinned ?? false) - Number(a.item.pinned ?? false) ||
        (b.item.priority ?? 0) - (a.item.priority ?? 0) ||
        a.index - b.index,
    );
  let used = options.overflowWidth;
  const kept = new Set<number>();
  let full = false;
  for (const { item, index } of order) {
    const next = used + gap + item.width;
    if (item.pinned) {
      kept.add(index);
      used = next;
    } else if (!full && next <= available) {
      kept.add(index);
      used = next;
    } else {
      // A less important action never stays because it happens to be narrower.
      full = true;
    }
  }
  return {
    visible: items.filter((_, index) => kept.has(index)).map((item) => item.id),
    overflow: items.filter((_, index) => !kept.has(index)).map((item) => item.id),
  };
}

/**
 * How many panes a list-and-detail layout shows side by side. A hinge that cannot show anything
 * makes two panes even in a narrow window, since content cannot cross it anyway.
 */
export function navigationPanes(environment: AdaptiveEnvironment): 1 | 2 | 3 {
  if (environment.device === 'watch') return 1;
  const { width } = usableExtent(environment);
  const { fold } = environment;
  if (fold?.occluding && fold.height >= environment.container.height * 0.9 && fold.x > 0) return 2;
  // Large type needs the room of a narrower window.
  const effective = width / Math.max(1, environment.textScale);
  if (effective >= DEFAULT_BREAKPOINTS.xl) return 3;
  return effective >= DEFAULT_BREAKPOINTS.md ? 2 : 1;
}

export type OverlayPresentation = 'popover' | 'sheet' | 'fullscreen' | 'panel';

/**
 * How something that would be a popover opens. Touch in a narrow window gets a sheet within
 * reach, a TV gets a side panel the remote can walk into, and a watch gets the whole screen.
 */
export function overlayPresentation(environment: AdaptiveEnvironment): OverlayPresentation {
  if (environment.device === 'watch') return 'fullscreen';
  if (environment.device === 'tv') return 'panel';
  const { width, height } = usableExtent(environment);
  const coarse = environment.input.active === 'touch';
  if (width < DEFAULT_BREAKPOINTS.sm && coarse) return 'sheet';
  if (height < 320 && coarse) return 'fullscreen';
  return 'popover';
}

const TARGET: Readonly<Record<AdaptiveEnvironment['input']['active'], number>> = {
  touch: 44,
  rotary: 44,
  remote: 56,
  gamepad: 56,
  pointer: 24,
  keyboard: 24,
};

/**
 * The smallest side of an area that is comfortable to hit. A finger that may be used counts even
 * while the pointer is active, so a hybrid laptop does not shrink its targets mid-task.
 */
export function minimumTarget(environment: Pick<AdaptiveEnvironment, 'input'>): number {
  const { active, available } = environment.input;
  return Math.max(TARGET[active], ...available.map((method) => TARGET[method]));
}

/**
 * How far a control's hit area reaches past what it paints, on every side. A platform that asks for
 * more than its input does says so with `least`.
 */
export function hitOutset(
  painted: { readonly width: number; readonly height: number },
  environment: Pick<AdaptiveEnvironment, 'input'>,
  least = 0,
): { readonly horizontal: number; readonly vertical: number } {
  const target = Math.max(least, minimumTarget(environment));
  return {
    horizontal: Math.max(0, (target - painted.width) / 2),
    vertical: Math.max(0, (target - painted.height) / 2),
  };
}

/**
 * Side padding that keeps a row at height `y` inside a round screen of diameter `diameter`.
 * Rows near the top and bottom of a round watch have less width than the middle.
 */
export function roundInset(diameter: number, y: number, rowHeight: number): number {
  const radius = diameter / 2;
  if (!(radius > 0)) return 0;
  const farthest = Math.max(Math.abs(y - radius), Math.abs(y + rowHeight - radius));
  if (farthest >= radius) return radius;
  return radius - Math.sqrt(radius * radius - farthest * farthest);
}
