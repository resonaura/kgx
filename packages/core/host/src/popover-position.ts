/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface PopoverRect {
  readonly top: number;
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

const DEFAULT_GAP = 8;
const DEFAULT_VIEWPORT_PADDING = 8;

function alignedCoordinate(
  anchorStart: number,
  anchorSize: number,
  surfaceSize: number,
  align: 'start' | 'center' | 'end',
): number {
  if (align === 'center') return anchorStart + (anchorSize - surfaceSize) / 2;
  if (align === 'end') return anchorStart + anchorSize - surfaceSize;
  return anchorStart;
}

/** Places a popover beside its anchor and inside the viewport. Shared by every renderer. */
export function computePopoverPosition({
  anchor,
  surface,
  viewport,
  placement,
  placementStrategy = 'flip',
  align = 'start',
  gap = DEFAULT_GAP,
  padding = DEFAULT_VIEWPORT_PADDING,
}: {
  readonly anchor: PopoverRect;
  readonly surface: { readonly width: number; readonly height: number };
  readonly viewport: { readonly width: number; readonly height: number };
  readonly placement: 'top' | 'bottom' | 'left' | 'right';
  readonly placementStrategy?: 'flip' | 'more-space';
  readonly align?: 'start' | 'center' | 'end';
  readonly gap?: number;
  readonly padding?: number;
}): {
  readonly top: number;
  readonly left: number;
  readonly placement: 'top' | 'bottom' | 'left' | 'right';
} {
  const spaceAbove = anchor.top - padding - gap;
  const spaceBelow = viewport.height - anchor.bottom - padding - gap;
  const spaceLeft = anchor.left - padding - gap;
  const spaceRight = viewport.width - anchor.right - padding - gap;

  let resolved = placement;
  if (placementStrategy === 'more-space') {
    if (placement === 'bottom' || placement === 'top') {
      resolved = spaceAbove > spaceBelow ? 'top' : 'bottom';
    } else {
      resolved = spaceLeft > spaceRight ? 'left' : 'right';
    }
  } else if (placement === 'bottom' && surface.height > spaceBelow && spaceAbove > spaceBelow) {
    resolved = 'top';
  } else if (placement === 'top' && surface.height > spaceAbove && spaceBelow > spaceAbove) {
    resolved = 'bottom';
  } else if (placement === 'right' && surface.width > spaceRight && spaceLeft > spaceRight) {
    resolved = 'left';
  } else if (placement === 'left' && surface.width > spaceLeft && spaceRight > spaceLeft) {
    resolved = 'right';
  }

  let rawLeft: number;
  let rawTop: number;
  if (resolved === 'top') {
    rawTop = anchor.top - gap - surface.height;
    rawLeft = alignedCoordinate(anchor.left, anchor.width, surface.width, align);
  } else if (resolved === 'bottom') {
    rawTop = anchor.bottom + gap;
    rawLeft = alignedCoordinate(anchor.left, anchor.width, surface.width, align);
  } else if (resolved === 'left') {
    rawLeft = anchor.left - gap - surface.width;
    rawTop = alignedCoordinate(anchor.top, anchor.height, surface.height, align);
  } else {
    rawLeft = anchor.right + gap;
    rawTop = alignedCoordinate(anchor.top, anchor.height, surface.height, align);
  }

  const maxLeft = Math.max(padding, viewport.width - surface.width - padding);
  const maxTop = Math.max(padding, viewport.height - surface.height - padding);
  return {
    left: Math.round(Math.min(maxLeft, Math.max(padding, rawLeft))),
    top: Math.round(Math.min(maxTop, Math.max(padding, rawTop))),
    placement: resolved,
  };
}
