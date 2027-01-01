/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import type { BackdropEffect, ShaderRegistry } from '@kgx/ir';
import type { UiNodeKind } from '@kgx/ir';
import { fileDropHandlers } from './file-drop.js';
import { MIRROR_NAME } from './mirror.js';
import { pointerHandlers } from './dom-pointer.js';
import type {
  HostBoxProps,
  HostBoxSemantic,
  HostDataAttrs,
  HostKeyEvent,
  HostSurfaceTokens,
  HostTextSemantic,
} from '@kgx/host';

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
  let merged: Record<string, string | number | undefined> | null = null;
  for (const key in tokens) {
    if (!Object.hasOwn(tokens, key)) continue;
    const value = (tokens as Record<string, string | number | undefined>)[key];
    if (value === undefined) continue;
    if (merged === null) merged = { ...(base as Record<string, string | number | undefined>) };
    merged[key] = value;
  }
  return (merged ?? base) as React.CSSProperties;
}

const EMPTY_DATA_ATTRS: Record<string, string> = {};

export function collectDataAttrs(attrs?: HostDataAttrs): Record<string, string> {
  if (!attrs) return EMPTY_DATA_ATTRS;
  let result: Record<string, string> | null = null;
  for (const key in attrs) {
    if (!Object.hasOwn(attrs, key)) continue;
    const value = attrs[key];
    if (value === undefined || value === false) continue;
    if (result === null) result = {};
    const attrName = key.startsWith('data-') ? key : `data-${key}`;
    result[attrName] = value === true ? '' : value;
  }
  return result ?? EMPTY_DATA_ATTRS;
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
    ...pointerHandlers(props),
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
    ...fileDropHandlers(props),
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

const backdropNoiseCache = new Map<string, string>();

/** Subtle monochrome frosted micro-grain tile matching the native GPU backdrop noise pass. */
export function buildBackdropNoiseCss(opacity: number): string {
  const clamped = Math.max(0, Math.min(0.25, opacity));
  const key = clamped.toFixed(3);
  const cached = backdropNoiseCache.get(key);
  if (cached) return cached;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'>` +
    `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/>` +
    `<feColorMatrix type='saturate' values='0'/></filter>` +
    `<rect width='128' height='128' filter='url(%23n)' opacity='${key}'/></svg>`;
  const value = `url("data:image/svg+xml,${svg}")`;
  backdropNoiseCache.set(key, value);
  return value;
}

/**
 * Retained for host-adapter compatibility. Live per-surface SVG `<filter>` graphs are
 * compiled directly from each surface's WGSL/GLSL shader by `DomShaderBackdropManager`.
 */
export function renderSvgShaderDefs(_shaderRegistry: ShaderRegistry): React.ReactElement | null {
  return null;
}
