/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useContext, useEffect, useRef } from 'react';
import type { HostInstance } from 'react-native';
import type { HostBounds } from '@kgx/host';
import { ScrollSurfaceContext } from './sticky.js';

/** How often a view that moves with its page says where it is. */
const MOVING_MS = 100;

/**
 * Tells a component where its box is in the window: after layout, and while the page under it
 * scrolls. Only boxes that ask are measured, and only a change is reported.
 */
export function useBounds(report: ((bounds: HostBounds) => void) | undefined): {
  readonly attach: (node: HostInstance | null) => void;
  readonly measure: () => void;
} {
  const node = useRef<HostInstance | null>(null);
  const last = useRef('');
  const latest = useRef(report);
  latest.current = report;
  const surface = useContext(ScrollSurfaceContext);
  const measure = useRef(() => {
    if (!latest.current) return;
    node.current?.measureInWindow((x, y, width, height) => {
      const key = `${x}:${y}:${width}:${height}`;
      if (key === last.current || ![x, y, width, height].every(Number.isFinite)) return;
      last.current = key;
      latest.current?.({ x, y, width, height });
    });
  }).current;
  const wanted = report !== undefined;
  useEffect(() => {
    if (!wanted || !surface) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const id = surface.offset.addListener(() => {
      timer ??= setTimeout(() => {
        timer = undefined;
        measure();
      }, MOVING_MS);
    });
    return () => {
      clearTimeout(timer);
      surface.offset.removeListener(id);
    };
  }, [measure, surface, wanted]);
  return {
    attach: (next) => {
      node.current = next;
    },
    measure,
  };
}
