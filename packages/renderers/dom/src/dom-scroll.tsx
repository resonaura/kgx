/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import type { RenderContext } from '@kgx/host';
import type { HostScrollViewProps } from '@kgx/host';
import { compileStyleToReactCss } from './react-dom.js';
import { ensureDomScrollbarStyle } from './dom-reset.js';
import {
  computeScrollShadowTargets,
  DEFAULT_SCROLL_SHADOW_SIZE_PX,
  DEFAULT_SCROLL_SHADOW_TRANSITION_MS,
  leftmostScroll,
  resolveScrollShadowEdges,
} from '@kgx/host';

const SCROLL_SHADOW_STYLE_ATTR = 'data-kgx-scroll-shadow-css';

/**
 * Smoothstep-matched multi-stop CSS mask with `@property` `<length>` interpolation so
 * edge fade masks appear and disappear smoothly with zero React re-renders during scroll.
 */
export const KGX_DOM_SCROLL_SHADOW_CSS = `
@property --kgx-ss-start {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}
@property --kgx-ss-end {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}
[data-kgx-scroll-shadow='true'] {
  --kgx-ss-duration: ${DEFAULT_SCROLL_SHADOW_TRANSITION_MS}ms;
  transition:
    --kgx-ss-start var(--kgx-ss-duration) cubic-bezier(0.22, 1, 0.36, 1),
    --kgx-ss-end var(--kgx-ss-duration) cubic-bezier(0.22, 1, 0.36, 1);
}
[data-kgx-scroll-shadow='true'][data-kgx-ss-masked='true'][data-orientation='vertical'] {
  mask-image: linear-gradient(
    to bottom,
    transparent 0px,
    rgb(0 0 0 / 0.16) calc(var(--kgx-ss-start) * 0.25),
    rgb(0 0 0 / 0.5) calc(var(--kgx-ss-start) * 0.5),
    rgb(0 0 0 / 0.84) calc(var(--kgx-ss-start) * 0.75),
    #000 var(--kgx-ss-start),
    #000 calc(100% - var(--kgx-ss-end)),
    rgb(0 0 0 / 0.84) calc(100% - var(--kgx-ss-end) * 0.75),
    rgb(0 0 0 / 0.5) calc(100% - var(--kgx-ss-end) * 0.5),
    rgb(0 0 0 / 0.16) calc(100% - var(--kgx-ss-end) * 0.25),
    transparent 100%
  );
  -webkit-mask-image: linear-gradient(
    to bottom,
    transparent 0px,
    rgb(0 0 0 / 0.16) calc(var(--kgx-ss-start) * 0.25),
    rgb(0 0 0 / 0.5) calc(var(--kgx-ss-start) * 0.5),
    rgb(0 0 0 / 0.84) calc(var(--kgx-ss-start) * 0.75),
    #000 var(--kgx-ss-start),
    #000 calc(100% - var(--kgx-ss-end)),
    rgb(0 0 0 / 0.84) calc(100% - var(--kgx-ss-end) * 0.75),
    rgb(0 0 0 / 0.5) calc(100% - var(--kgx-ss-end) * 0.5),
    rgb(0 0 0 / 0.16) calc(100% - var(--kgx-ss-end) * 0.25),
    transparent 100%
  );
}
[data-kgx-scroll-shadow='true'][data-kgx-ss-masked='true'][data-orientation='horizontal'] {
  mask-image: linear-gradient(
    to right,
    transparent 0px,
    rgb(0 0 0 / 0.16) calc(var(--kgx-ss-start) * 0.25),
    rgb(0 0 0 / 0.5) calc(var(--kgx-ss-start) * 0.5),
    rgb(0 0 0 / 0.84) calc(var(--kgx-ss-start) * 0.75),
    #000 var(--kgx-ss-start),
    #000 calc(100% - var(--kgx-ss-end)),
    rgb(0 0 0 / 0.84) calc(100% - var(--kgx-ss-end) * 0.75),
    rgb(0 0 0 / 0.5) calc(100% - var(--kgx-ss-end) * 0.5),
    rgb(0 0 0 / 0.16) calc(100% - var(--kgx-ss-end) * 0.25),
    transparent 100%
  );
  -webkit-mask-image: linear-gradient(
    to right,
    transparent 0px,
    rgb(0 0 0 / 0.16) calc(var(--kgx-ss-start) * 0.25),
    rgb(0 0 0 / 0.5) calc(var(--kgx-ss-start) * 0.5),
    rgb(0 0 0 / 0.84) calc(var(--kgx-ss-start) * 0.75),
    #000 var(--kgx-ss-start),
    #000 calc(100% - var(--kgx-ss-end)),
    rgb(0 0 0 / 0.84) calc(100% - var(--kgx-ss-end) * 0.75),
    rgb(0 0 0 / 0.5) calc(100% - var(--kgx-ss-end) * 0.5),
    rgb(0 0 0 / 0.16) calc(100% - var(--kgx-ss-end) * 0.25),
    transparent 100%
  );
}
[data-kgx-scroll-shadow='true'][data-kgx-ss-static='true'] {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  [data-kgx-scroll-shadow='true'] {
    transition: none;
  }
}
`.trim();

/** Idempotently appends the `@kgx/ui` smooth scroll-shadow stylesheet into `<head>`. */
export function ensureDomScrollShadowStyle(doc?: Document): void {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!targetDoc?.head) return;
  if (targetDoc.head.querySelector(`style[${SCROLL_SHADOW_STYLE_ATTR}]`)) return;
  const style = targetDoc.createElement('style');
  style.setAttribute(SCROLL_SHADOW_STYLE_ATTR, '1');
  style.textContent = KGX_DOM_SCROLL_SHADOW_CSS;
  targetDoc.head.append(style);
}

/** Browser / Electron DOM scroll container with smooth alpha-fade edge masks. */
export function DomScrollView({
  props,
  context,
}: {
  readonly props: HostScrollViewProps;
  readonly context: RenderContext;
}): React.ReactElement {
  const orientation = props.orientation ?? 'vertical';
  const size =
    props.shadowSizePx === undefined ? DEFAULT_SCROLL_SHADOW_SIZE_PX : props.shadowSizePx;
  const edges = resolveScrollShadowEdges(orientation, props.edges);
  const shadowActive = props.isEnabled !== false && size > 0 && (edges.start || edges.end);
  const transitionMs = context.viewport.reducedMotion
    ? 0
    : Math.max(0, Math.round(props.transitionMs ?? DEFAULT_SCROLL_SHADOW_TRANSITION_MS));

  const ref = React.useRef<HTMLDivElement | null>(null);
  const lastAppliedRef = React.useRef<{ start: string; end: string }>({ start: '', end: '' });
  const unmaskTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearUnmaskTimer = React.useCallback(() => {
    if (unmaskTimerRef.current !== null) {
      clearTimeout(unmaskTimerRef.current);
      unmaskTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => clearUnmaskTimer, [clearUnmaskTimer]);

  const syncMask = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (!shadowActive) {
      clearUnmaskTimer();
      if (lastAppliedRef.current.start !== '0px' || lastAppliedRef.current.end !== '0px') {
        lastAppliedRef.current = { start: '0px', end: '0px' };
        el.style.setProperty('--kgx-ss-start', '0px');
        el.style.setProperty('--kgx-ss-end', '0px');
      }
      delete el.dataset.kgxSsMasked;
      return;
    }
    const offsetPx =
      orientation === 'horizontal' ? el.scrollLeft - leftmostScroll(el) : el.scrollTop;
    const maxOffsetPx =
      orientation === 'horizontal'
        ? Math.max(0, el.scrollWidth - el.clientWidth)
        : Math.max(0, el.scrollHeight - el.clientHeight);
    const targets = computeScrollShadowTargets({
      offsetPx,
      maxOffsetPx,
      sizePx: size,
      startEnabled: edges.start,
      endEnabled: edges.end,
    });
    const masked = targets.startPx > 0.5 || targets.endPx > 0.5;
    if (masked) {
      clearUnmaskTimer();
      el.dataset.kgxSsMasked = 'true';
    } else if (
      el.dataset.kgxSsStatic === 'true' ||
      transitionMs <= 0 ||
      el.dataset.kgxSsMasked !== 'true'
    ) {
      clearUnmaskTimer();
      delete el.dataset.kgxSsMasked;
    } else if (unmaskTimerRef.current === null) {
      unmaskTimerRef.current = setTimeout(() => {
        unmaskTimerRef.current = null;
        if (ref.current === el) delete el.dataset.kgxSsMasked;
      }, transitionMs);
    }
    const nextStart = `${targets.startPx.toFixed(2)}px`;
    const nextEnd = `${targets.endPx.toFixed(2)}px`;
    if (lastAppliedRef.current.start !== nextStart) {
      lastAppliedRef.current.start = nextStart;
      el.style.setProperty('--kgx-ss-start', nextStart);
    }
    if (lastAppliedRef.current.end !== nextEnd) {
      lastAppliedRef.current.end = nextEnd;
      el.style.setProperty('--kgx-ss-end', nextEnd);
    }
  }, [orientation, size, shadowActive, edges.start, edges.end, transitionMs, clearUnmaskTimer]);

  React.useLayoutEffect(() => {
    ensureDomScrollShadowStyle(ref.current?.ownerDocument);
    ensureDomScrollbarStyle(ref.current?.ownerDocument);
    const el = ref.current;
    if (!el) return undefined;
    el.dataset.kgxSsStatic = 'true';
    syncMask();
    if (transitionMs === 0 || typeof requestAnimationFrame !== 'function') {
      if (transitionMs > 0) delete el.dataset.kgxSsStatic;
      return undefined;
    }
    const raf = requestAnimationFrame(() => {
      if (ref.current === el) delete el.dataset.kgxSsStatic;
    });
    return () => cancelAnimationFrame(raf);
  }, [syncMask, transitionMs]);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let frame = 0;
    const schedule = () => {
      if (frame !== 0) return;
      if (typeof requestAnimationFrame === 'function') {
        frame = requestAnimationFrame(() => {
          frame = 0;
          syncMask();
        });
      } else {
        syncMask();
      }
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : undefined;
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);

    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(schedule) : undefined;
    mo?.observe(el, { childList: true, subtree: true });

    syncMask();
    return () => {
      if (frame !== 0 && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(frame);
      }
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [syncMask, props.children]);

  const { style: baseCss } = compileStyleToReactCss(props.style ?? {}, context);
  const classes = ['scroll-shadow', props.className].filter(Boolean).join(' ');

  const setRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      ref.current = node;
      const external = props.scrollRef;
      if (typeof external === 'function') external(node);
      else if (external && typeof external === 'object') {
        (external as { current: unknown }).current = node;
      }
    },
    [props.scrollRef],
  );

  const shadowVars = shadowActive
    ? ({ '--kgx-ss-duration': `${transitionMs}ms` } as React.CSSProperties)
    : undefined;

  return (
    <div
      ref={setRef}
      id={props.id}
      className={classes}
      hidden={props.hidden}
      role={props.role}
      aria-label={props.ariaLabel}
      onScroll={() => {
        syncMask();
        props.onScroll?.();
      }}
      data-kgx-kind="scroll"
      data-orientation={orientation}
      data-kgx-scroll-shadow={shadowActive ? 'true' : undefined}
      style={{
        overflowX: orientation === 'horizontal' ? 'auto' : 'hidden',
        overflowY: orientation === 'vertical' ? 'auto' : 'hidden',
        ...(props.hideScrollBar ? { scrollbarWidth: 'none' } : {}),
        ...shadowVars,
        ...baseCss,
      }}
    >
      {props.children}
    </div>
  );
}
