/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type * as React from 'react';
import type { ScrollbarStyleSpec, ScrollbarVisibility, UiStyleSpec } from '@kgx/ir';
import type { ScrollShadowEdge } from './scroll-shadow.js';

/**
 * How a scroll surface moves past its edges. Missing values keep the engine's defaults. Platforms
 * with their own edge physics (iOS, Android, browsers) keep it and read only whether it is on.
 */
export interface OverscrollSpec {
  /** The share of the finger's travel the content follows at the very edge, in `(0, 1]`. */
  readonly resistance?: number;
  /** The farthest the content goes, as a share of the viewport, in `[0, 1]`. Zero turns it off. */
  readonly maxTravel?: number;
  /** The return spring's natural period in seconds. */
  readonly response?: number;
}

/**
 * The overscroll of one surface: its own setting over the inherited one. Reduced motion always
 * wins, and `none` means the surface asked for no edge feedback at all.
 */
export function resolveOverscroll(
  own: OverscrollSpec | false | undefined,
  inherited: OverscrollSpec | false | undefined,
  options: { readonly reducedMotion: boolean; readonly behavior?: 'auto' | 'contain' | 'none' },
): OverscrollSpec | false {
  const setting = own ?? inherited ?? {};
  if (options.reducedMotion || options.behavior === 'none' || setting === false) return false;
  const base = own && inherited ? { ...inherited, ...own } : setting;
  return base.maxTravel !== undefined && base.maxTravel <= 0 ? false : base;
}

export interface HostScrollLinks {
  /** Names a box that scrolls. */
  readonly scrollId?: string;
  /**
   * Moves with a named scroller, from its start to `travelPx` at its end. A platform that can do so
   * by itself takes over the box and leaves `motionLayerRef` empty; the others move it by that.
   */
  readonly follows?: {
    readonly scrollId: string;
    readonly axis: 'vertical' | 'horizontal';
    readonly travelPx: number;
  };
}

export interface HostScrollViewProps {
  readonly id?: string;
  readonly className?: string;
  readonly orientation?: 'vertical' | 'horizontal';
  readonly shadowSizePx?: number;
  readonly edges?: readonly ScrollShadowEdge[];
  readonly transitionMs?: number;
  readonly hideScrollBar?: boolean;
  readonly scrollbarVisibility?: ScrollbarVisibility;
  readonly scrollbar?: ScrollbarStyleSpec;
  readonly overscrollBehavior?: 'auto' | 'contain' | 'none';
  /** Overrides the provider's `overscroll` for this surface; `false` stops hard at the edges. */
  readonly overscroll?: OverscrollSpec | false;
  readonly scrollPolicy?: 'auto' | 'vertical' | 'horizontal' | 'both' | 'directionLocked' | 'free';
  readonly scrollId?: string;
  readonly hidden?: boolean;
  readonly isEnabled?: boolean;
  readonly role?: string;
  readonly ariaLabel?: string;
  readonly onScroll?: () => void;
  readonly scrollRef?: React.Ref<unknown>;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}
