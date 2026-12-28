/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useLayoutEffect, useRef } from 'react';
import { computeScrollShadowTargets } from '@kgx/host';
import type { NativeScrollFadeProps } from '@kgx/renderer-mobile';

/** The alpha that both systems give a fade, from the edge of a list inwards. */
const RAMP = [0, 0.16, 0.5, 0.84, 1];

const scrolls = (value: string): boolean => value === 'auto' || value === 'scroll';

/** Stands in for the view that fades a list on a phone, which is made of parts of the system. */
export function ScrollFade({ size, atStart, atEnd }: NativeScrollFadeProps) {
  const mark = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    let list = mark.current?.parentElement ?? null;
    while (list && !['overflowX', 'overflowY'].some((axis) => scrolls(axisOf(list, axis))))
      list = list.parentElement;
    if (!list) return undefined;
    const found = list;
    const across = !scrolls(axisOf(found, 'overflowY'));
    const fade = () => {
      const { startPx, endPx } = computeScrollShadowTargets({
        offsetPx: across ? found.scrollLeft : found.scrollTop,
        maxOffsetPx: across
          ? found.scrollWidth - found.clientWidth
          : found.scrollHeight - found.clientHeight,
        sizePx: size,
        startEnabled: atStart,
        endEnabled: atEnd,
      });
      const last = RAMP.length - 1;
      const stops = [
        ...RAMP.map((alpha, at) => `rgb(0 0 0 / ${alpha}) ${(startPx * at) / last}px`),
        ...RAMP.map(
          (alpha, at) => `rgb(0 0 0 / ${alpha}) calc(100% - ${(endPx * at) / last}px)`,
        ).reverse(),
      ];
      found.style.maskImage =
        startPx > 0.5 || endPx > 0.5
          ? `linear-gradient(to ${across ? 'right' : 'bottom'}, ${stops.join(', ')})`
          : '';
    };
    fade();
    const observer = new ResizeObserver(fade);
    observer.observe(found);
    if (found.firstElementChild) observer.observe(found.firstElementChild);
    found.addEventListener('scroll', fade, { passive: true });
    return () => {
      observer.disconnect();
      found.removeEventListener('scroll', fade);
      found.style.maskImage = '';
    };
  }, [atEnd, atStart, size]);
  return <span ref={mark} aria-hidden style={{ position: 'absolute', width: 0, height: 0 }} />;
}

function axisOf(element: HTMLElement | null, axis: string): string {
  const style = element ? getComputedStyle(element) : undefined;
  return (axis === 'overflowX' ? style?.overflowX : style?.overflowY) ?? '';
}
