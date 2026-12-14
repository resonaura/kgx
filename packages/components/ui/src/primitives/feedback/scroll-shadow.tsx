/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';
import { ScrollView } from '../elements.js';

export type ScrollShadowVisibility = 'auto' | 'top' | 'bottom' | 'left' | 'right' | 'both' | 'none';

export interface ScrollShadowProps {
  readonly id?: string;
  readonly orientation?: 'vertical' | 'horizontal';
  readonly variant?: 'fade' | 'blur';
  readonly size?: number;
  readonly offset?: number;
  readonly hideScrollBar?: boolean;
  readonly isEnabled?: boolean;
  readonly visibility?: ScrollShadowVisibility;
  readonly onVisibilityChange?: (visibility: ScrollShadowVisibility) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

/**
 * Scrollable container with soft edge fade masks over `ScrollView`, emitting edge visibility
 * transitions across DOM, native engine, and React Native.
 */
export function ScrollShadow({
  id,
  orientation = 'vertical',
  size = 40,
  offset = 0,
  hideScrollBar = false,
  isEnabled = true,
  visibility: controlledVisibility = 'auto',
  onVisibilityChange,
  className,
  style,
  children,
}: ScrollShadowProps): React.ReactElement {
  const scrollRef = React.useRef<{
    readonly scrollTop?: number;
    readonly scrollLeft?: number;
  } | null>(null);
  const lastVisRef = React.useRef<ScrollShadowVisibility>(controlledVisibility);

  const handleScroll = () => {
    if (!onVisibilityChange || controlledVisibility !== 'auto') return;
    const node = scrollRef.current;
    const pos = orientation === 'horizontal' ? (node?.scrollLeft ?? 0) : (node?.scrollTop ?? 0);
    const next: ScrollShadowVisibility =
      pos <= offset ? (orientation === 'horizontal' ? 'right' : 'bottom') : 'both';
    if (next !== lastVisRef.current) {
      lastVisRef.current = next;
      onVisibilityChange(next);
    }
  };

  return (
    <ScrollView
      id={id}
      scrollRef={scrollRef}
      orientation={orientation}
      shadowSizePx={isEnabled && controlledVisibility !== 'none' ? size : 0}
      hideScrollBar={hideScrollBar}
      className={className}
      style={style}
      onScroll={handleScroll}
    >
      {children}
    </ScrollView>
  );
}
