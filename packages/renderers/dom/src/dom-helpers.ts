/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import type { BackdropEffect, ShaderRegistry } from '@kgx/ir';
import type { UiNodeKind } from '@kgx/ir';
import { MIRROR_NAME } from './mirror.js';
import type {
  HostBoxProps,
  HostBoxSemantic,
  HostDataAttrs,
  HostKeyEvent,
  HostSurfacePointerEvent,
  HostSurfaceTokens,
  HostTextSemantic,
} from '@kgx/host';

export interface RawPointerEventLike {
  readonly target?: EventTarget | null;
  readonly pointerId: number;
  readonly pointerType: string;
  readonly button: number;
  readonly buttons: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly currentTarget: Element;
  preventDefault?(): void;
  stopPropagation?(): void;
}

export function wrapSurfacePointerEvent(event: RawPointerEventLike): HostSurfacePointerEvent {
  const surface = event.currentTarget;
  const interactive =
    typeof Element !== 'undefined' && event.target instanceof Element
      ? event.target.closest('button, input, select, textarea, a[href]')
      : null;
  // A motion wrapper must not steal a button's click target (including submit/reset defaults).
  const target = interactive && surface.contains(interactive) ? interactive : surface;
  const pointerId = event.pointerId;
  // Moving a captured window uses only client coordinates. Reading its bounds after a
  // transform would force layout. Consumers needing local coordinates share one measurement.
  let bounds: HostSurfacePointerEvent['rect'] | undefined;
  return {
    pointerId,
    pointerType: event.pointerType,
    button: event.button,
    buttons: event.buttons,
    altKey: event.altKey,
    shiftKey: event.shiftKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    clientX: event.clientX,
    clientY: event.clientY,
    get rect() {
      if (!bounds) {
        const { left, top, width, height } = surface.getBoundingClientRect();
        bounds = { left, top, width, height };
      }
      return bounds;
    },
    setPointerCapture: () => {
      try {
        target.setPointerCapture?.(pointerId);
      } catch {
        // Synthetic or detached pointers may not be active in the browser pointer table.
      }
    },
    hasPointerCapture: () => Boolean(target.hasPointerCapture?.(pointerId)),
    releasePointerCapture: () => {
      try {
        target.releasePointerCapture?.(pointerId);
      } catch {
        // Ignore when pointer capture was already released by pointerup.
      }
    },
    preventDefault: () => event.preventDefault?.(),
    stopPropagation: () => event.stopPropagation?.(),
  };
}

export const BOX_SEMANTIC_TAG: Readonly<Record<HostBoxSemantic, string>> = {
  box: 'div',
  section: 'section',
  header: 'header',
  footer: 'footer',
  main: 'main',
  aside: 'aside',
  nav: 'nav',
  article: 'article',
  list: 'ul',
  'ordered-list': 'ol',
  listitem: 'li',
  dl: 'dl',
  dt: 'dt',
  dd: 'dd',
  fieldset: 'fieldset',
  legend: 'legend',
  table: 'table',
  colgroup: 'colgroup',
  col: 'col',
  thead: 'thead',
  tbody: 'tbody',
  tr: 'tr',
  th: 'th',
  td: 'td',
};

export const TEXT_SEMANTIC_TAG: Readonly<Record<HostTextSemantic, string>> = {
  span: 'span',
  p: 'p',
  strong: 'strong',
  small: 'small',
  em: 'em',
  label: 'label',
  swatch: 'i',
  kbd: 'kbd',
  time: 'time',
  output: 'output',
  bold: 'b',
  break: 'br',
};

export function mergeSurfaceStyle(
  base: React.CSSProperties,
  tokens?: HostSurfaceTokens,
): React.CSSProperties {
  if (!tokens) return base;
  const merged: Record<string, string | number | undefined> = {
    ...(base as Record<string, string | number | undefined>),
  };
  for (const [key, value] of Object.entries(tokens)) {
    if (value !== undefined) merged[key] = value;
  }
  return merged as React.CSSProperties;
}

export function collectDataAttrs(attrs?: HostDataAttrs): Record<string, string> {
  if (!attrs) return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    const attrName = key.startsWith('data-') ? key : `data-${key}`;
    result[attrName] = value === true ? '' : value;
  }
  return result;
}

export function buildDomBoxProps(
  props: HostBoxProps,
  mergedStyle: React.CSSProperties,
  shaderId?: string,
): Record<string, unknown> {
  const dataProps = collectDataAttrs(props.dataAttrs);
  return {
    ref: props.boxRef as React.Ref<HTMLElement> | undefined,
    id: props.id,
    className: props.className,
    style: mergedStyle,
    role: props.role,
    title: props.title,
    tabIndex: props.tabIndex,
    hidden: props.hidden,
    inert: props.inert,
    disabled: props.disabled,
    draggable: props.draggable,
    'aria-label': props.ariaLabel,
    'aria-labelledby': props.ariaLabelledBy,
    'aria-describedby': props.ariaDescribedBy,
    'aria-modal': props.ariaModal,
    'aria-hidden': props.ariaHidden,
    'aria-busy': props.ariaBusy,
    'aria-selected': props.ariaSelected,
    'aria-multiselectable': props.ariaMultiSelectable,
    'aria-expanded': props.ariaExpanded,
    'aria-level': props.ariaLevel,
    'aria-live': props.ariaLive,
    'aria-sort': props.ariaSort,
    'aria-keyshortcuts': props.ariaKeyShortcuts,
    'aria-valuemin': props.ariaValueMin,
    'aria-valuemax': props.ariaValueMax,
    'aria-valuenow': props.ariaValueNow,
    'data-kgx-kind': props.dataKind ?? 'box',
    'data-kgx-shader': shaderId,
    [MIRROR_NAME]: props.mirrorName,
    ...dataProps,
    onClick:
      props.onPress || props.onBackdropPress || props.stopPropagation
        ? (event: React.MouseEvent<HTMLElement>) => {
            if (props.stopPropagation) event.stopPropagation();
            props.onPress?.();
            if (props.onBackdropPress && event.target === event.currentTarget) {
              const startedInside = event.currentTarget.dataset.kgxBd === '0';
              delete event.currentTarget.dataset.kgxBd;
              if (!startedInside) {
                event.stopPropagation();
                props.onBackdropPress();
              }
            }
          }
        : undefined,
    onPointerDown:
      props.onPointerDownEvent || props.onPointerDown || props.onBackdropPress
        ? (event: React.PointerEvent<HTMLElement>) => {
            const targetEl = event.currentTarget;
            if (props.onBackdropPress) {
              targetEl.dataset.kgxBd = event.target === targetEl ? '1' : '0';
            }
            props.onPointerDown?.();
            if (props.onPointerDownEvent) {
              const activeId = event.pointerId;
              if (
                typeof window !== 'undefined' &&
                (props.onPointerMoveEvent || props.onPointerUpEvent || props.onPointerCancel)
              ) {
                const onMove = (ev: PointerEvent) => {
                  if (ev.pointerId !== activeId) return;
                  props.onPointerMoveEvent?.(
                    wrapSurfacePointerEvent({
                      pointerId: ev.pointerId,
                      pointerType: ev.pointerType,
                      button: ev.button,
                      buttons: ev.buttons,
                      clientX: ev.clientX,
                      clientY: ev.clientY,
                      altKey: ev.altKey,
                      shiftKey: ev.shiftKey,
                      ctrlKey: ev.ctrlKey,
                      metaKey: ev.metaKey,
                      currentTarget: targetEl,
                    }),
                  );
                };
                const onUp = (ev: PointerEvent) => {
                  if (ev.pointerId !== activeId) return;
                  detach();
                  props.onPointerUpEvent?.(
                    wrapSurfacePointerEvent({
                      pointerId: ev.pointerId,
                      pointerType: ev.pointerType,
                      button: ev.button,
                      buttons: ev.buttons,
                      clientX: ev.clientX,
                      clientY: ev.clientY,
                      altKey: ev.altKey,
                      shiftKey: ev.shiftKey,
                      ctrlKey: ev.ctrlKey,
                      metaKey: ev.metaKey,
                      currentTarget: targetEl,
                    }),
                  );
                };
                const onCancel = (ev: PointerEvent) => {
                  if (ev.pointerId !== activeId) return;
                  detach();
                  props.onPointerCancel?.();
                };
                const detach = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                  window.removeEventListener('pointercancel', onCancel);
                };
                window.addEventListener('pointermove', onMove, { passive: true });
                window.addEventListener('pointerup', onUp, { passive: true });
                window.addEventListener('pointercancel', onCancel, { passive: true });
              }
              props.onPointerDownEvent(wrapSurfacePointerEvent(event));
            }
          }
        : undefined,
    // Between a press and its end the listeners of the window above report the moves.
    onPointerMove: props.onPointerMoveEvent
      ? (event: React.PointerEvent<HTMLElement>) => {
          if (event.buttons === 0 && event.pointerType !== 'touch')
            props.onPointerMoveEvent?.(wrapSurfacePointerEvent(event));
        }
      : undefined,
    onScroll: props.onScroll
      ? (event: React.UIEvent<HTMLElement>) =>
          props.onScroll?.({
            scrollLeft: event.currentTarget.scrollLeft,
            scrollTop: event.currentTarget.scrollTop,
          })
      : undefined,
    onTouchStart: props.onTouchStart
      ? (event: React.TouchEvent<HTMLElement>) => {
          const target = event.currentTarget;
          props.onTouchStart?.({
            currentTarget: {
              scrollTo: (options) => target.scrollTo(options),
              setChildStyleProperty: (name, value) => {
                const first = target.firstElementChild;
                if (first instanceof HTMLElement) first.style.setProperty(name, value);
              },
            },
          });
        }
      : undefined,
    onTouchMove: props.onTouchMove,
    onPointerDownCapture: props.onPointerDownCapture
      ? (event: React.PointerEvent<HTMLElement>) => {
          const current = event.currentTarget;
          props.onPointerDownCapture?.({
            target: event.target,
            currentTarget: {
              contains: (node: unknown) => node instanceof Node && current.contains(node),
            },
            stopPropagation: () => event.stopPropagation(),
          });
        }
      : undefined,
    onContextMenu:
      props.onContextMenu || props.onSecondaryPress
        ? (event: React.MouseEvent<HTMLElement>) => {
            props.onContextMenu?.(event);
            if (props.onSecondaryPress && !event.defaultPrevented) {
              event.preventDefault();
              props.onSecondaryPress({ x: event.clientX, y: event.clientY });
            }
          }
        : undefined,
    onDragStart: props.onDragStart,
    onDragOver: props.onDragOver,
    onDragEnd: props.onDragEnd,
    onDrop: props.onDrop,
    onKeyDown: keyHandler(props.onKeyDown),
    onFocusCapture: props.onFocusCapture,
    onBlurCapture: props.onBlurCapture
      ? (event: React.FocusEvent<HTMLElement>) => {
          const current = event.currentTarget;
          props.onBlurCapture?.({
            currentTarget: {
              contains: (node: unknown) => node instanceof Node && current.contains(node),
            },
            relatedTarget: event.relatedTarget,
          });
        }
      : undefined,
    onDragStartCapture: props.onDragStartCapture,
    onDragEndCapture: props.onDragEndCapture,
    onMouseEnter: props.onPointerEnter,
    onMouseLeave: props.onPointerLeave,
  };
}

export function tagForNodeKind(kind: UiNodeKind, headingLevel?: 1 | 2 | 3 | 4): string {
  switch (kind) {
    case 'button':
      return 'button';
    case 'text':
    case 'badge':
      return 'span';
    case 'heading':
      return `h${headingLevel ?? 3}`;
    case 'image':
      return 'img';
    case 'input':
      return 'input';
    case 'select':
      return 'select';
    case 'divider':
      return 'hr';
    case 'modal':
      return 'section';
    default:
      return 'div';
  }
}

/** A keyboard event in the shape that every host reports. */
export function keyHandler(
  listener: ((event: HostKeyEvent) => void) | undefined,
): ((event: React.KeyboardEvent<HTMLElement>) => void) | undefined {
  return (
    listener &&
    ((event) =>
      listener({
        key: event.key,
        repeat: event.repeat,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        target: event.target,
        currentTarget: event.currentTarget,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      }))
  );
}

export function buildBackdropFilterCss(effect: BackdropEffect): string {
  const parts: string[] = [];
  const hasNonBlurFilter = [effect.saturation, effect.brightness, effect.contrast].some(
    (value) => value !== undefined && value !== 1,
  );
  if (effect.blurRadius > 0 || hasNonBlurFilter) {
    parts.push(`blur(${Math.max(0, effect.blurRadius)}px)`);
  }
  if (effect.saturation !== undefined && effect.saturation !== 1) {
    parts.push(`saturate(${Math.round(effect.saturation * 100)}%)`);
  }
  if (effect.brightness !== undefined && effect.brightness !== 1) {
    parts.push(`brightness(${Math.round(effect.brightness * 100)}%)`);
  }
  if (effect.contrast !== undefined && effect.contrast !== 1) {
    parts.push(`contrast(${Math.round(effect.contrast * 100)}%)`);
  }
  return parts.join(' ');
}

/**
 * Retained for host-adapter compatibility. Live per-surface SVG `<filter>` graphs are
 * compiled directly from each surface's WGSL/GLSL shader by `DomShaderBackdropManager`.
 */
export function renderSvgShaderDefs(_shaderRegistry: ShaderRegistry): React.ReactElement | null {
  return null;
}
