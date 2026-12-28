/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopGesture } from '@kgx/spaces';

function sample(list: TouchList) {
  const points = Array.from(list);
  const x = points.reduce((n, p) => n + p.clientX, 0) / points.length;
  const y = points.reduce((n, p) => n + p.clientY, 0) / points.length;
  const radius =
    points.reduce((n, p) => n + Math.hypot(p.clientX - x, p.clientY - y), 0) / points.length;
  return { x, y, radius: Math.max(1, radius), count: points.length };
}

/** Keep ordinary scroll, zoom and text selection with the browser and its applications. */
export function bindTouch(
  root: HTMLElement,
  send: (event: DesktopGesture) => void,
  enabled: () => boolean,
) {
  let first: ReturnType<typeof sample> | undefined;
  let last: typeof first;
  let axis: 'swipe' | 'pinch' | undefined;
  const finish = (cancel: boolean) => {
    if (first) send({ type: cancel ? 'cancel' : 'end' });
    first = last = axis = undefined;
  };
  const contact = (event: TouchEvent) => {
    if (!enabled() || event.type === 'touchcancel') return finish(true);
    if (event.type === 'touchend') return finish(false);
    if (event.touches.length < 3) return;
    event.preventDefault();
    const now = sample(event.touches);
    if (!first || !last || first.count !== now.count) {
      finish(true);
      first = last = now;
      send({ type: 'begin' });
      return;
    }
    const moved = Math.hypot(now.x - first.x, now.y - first.y);
    const distance = Math.abs(now.radius - first.radius);
    if (!axis && Math.max(moved, distance) < 4) return;
    axis ??= distance > moved ? 'pinch' : 'swipe';
    if (axis === 'pinch') send({ type: 'pinch', scale: now.radius / first.radius });
    else send({ type: 'swipe', x: now.x - last.x, y: now.y - last.y });
    last = now;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wheel = (event: WheelEvent) => {
    if (!enabled() || !event.altKey || event.ctrlKey || event.metaKey || first) return;
    event.preventDefault();
    event.stopPropagation();
    if (timer === undefined) send({ type: 'begin' });
    const factor = event.deltaMode === 1 ? 16 : 1;
    send({ type: 'swipe', x: -event.deltaX * factor, y: event.deltaY * factor });
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      send({ type: enabled() ? 'end' : 'cancel' });
    }, 140);
  };
  const cancel = () => {
    finish(true);
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
      send({ type: 'cancel' });
    }
  };
  const types = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
  for (const type of types) root.addEventListener(type, contact, { passive: false, capture: true });
  root.addEventListener('wheel', wheel, { passive: false, capture: true });
  root.ownerDocument.defaultView?.addEventListener('blur', cancel);
  return () => {
    cancel();
    for (const type of types) root.removeEventListener(type, contact, true);
    root.removeEventListener('wheel', wheel, true);
    root.ownerDocument.defaultView?.removeEventListener('blur', cancel);
  };
}
