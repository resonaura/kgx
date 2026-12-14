/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type * as React from 'react';
import type { ScrollbarStyleSpec, ScrollbarVisibility, UiStyleSpec } from '@kgx/ir';
import type { ScrollShadowEdge } from './scroll-shadow.js';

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
