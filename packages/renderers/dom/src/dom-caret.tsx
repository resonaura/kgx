/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { RenderContext } from '@kgx/host';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { resolveDomCaretAppearance } from './dom-caret-style.js';

const CARET_HIDDEN_ATTR = 'data-kgx-caret-hidden';
// Stable subpixel grain, kept fine even when the halo is enlarged.
const PRISM_NOISE = Array.from(
  { length: 20 },
  (_, i) =>
    `radial-gradient(circle at ${(i * 37) % 101}% ${(i * 61) % 101}%, white 0 0.2px, transparent 0.45px)`,
).join(', ');

interface CaretPlacement {
  readonly left: number;
  readonly top: number;
  readonly height: number;
}

function cssNumber(value: string, fallback: number): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(prefersReducedMotion);
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

function samePlacement(current: CaretPlacement | null, next: CaretPlacement | null): boolean {
  if (current === null || next === null) return current === next;
  return (
    Math.abs(current.left - next.left) < 0.05 &&
    Math.abs(current.top - next.top) < 0.05 &&
    Math.abs(current.height - next.height) < 0.05
  );
}

/**
 * Measures a collapsed caret inside an input/textarea with an off-screen mirror that copies
 * the control's typography and wrapping. Returns viewport coordinates for the overlay.
 */
function measureCaret(
  target: HTMLInputElement | HTMLTextAreaElement,
  mirror: HTMLDivElement,
  multiline: boolean,
): CaretPlacement | null {
  let start: number | null;
  let end: number | null;
  try {
    start = target.selectionStart;
    end = target.selectionEnd;
  } catch {
    return null;
  }
  if (start === null || end === null || start !== end) return null;

  const rect = target.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const computed = window.getComputedStyle(target);
  const borderLeft = cssNumber(computed.borderLeftWidth, 0);
  const borderRight = cssNumber(computed.borderRightWidth, 0);
  const borderTop = cssNumber(computed.borderTopWidth, 0);
  const borderBottom = cssNumber(computed.borderBottomWidth, 0);
  const paddingLeft = cssNumber(computed.paddingLeft, 0);
  const paddingRight = cssNumber(computed.paddingRight, 0);
  const paddingTop = cssNumber(computed.paddingTop, 0);
  const paddingBottom = cssNumber(computed.paddingBottom, 0);
  const contentWidth = rect.width - borderLeft - borderRight - paddingLeft - paddingRight;
  const contentHeight = rect.height - borderTop - borderBottom - paddingTop - paddingBottom;
  if (contentWidth <= 0 || contentHeight <= 0) return null;

  const fontSize = cssNumber(computed.fontSize, 14);
  const parsedLineHeight = cssNumber(computed.lineHeight, 0);
  const lineHeight = parsedLineHeight > 0 ? parsedLineHeight : fontSize * 1.2;
  const style = mirror.style;
  style.fontFamily = computed.fontFamily;
  style.fontSize = computed.fontSize;
  style.fontWeight = computed.fontWeight;
  style.fontStyle = computed.fontStyle;
  style.fontVariant = computed.fontVariant;
  style.fontStretch = computed.fontStretch;
  style.fontFeatureSettings = computed.fontFeatureSettings;
  style.fontVariationSettings = computed.fontVariationSettings;
  style.letterSpacing = computed.letterSpacing;
  style.wordSpacing = computed.wordSpacing;
  style.lineHeight = `${lineHeight}px`;
  style.textTransform = computed.textTransform;
  style.textAlign = computed.textAlign;
  style.textIndent = computed.textIndent;
  style.textRendering = computed.textRendering;
  style.tabSize = computed.tabSize;
  style.width = `${contentWidth}px`;
  style.whiteSpace = multiline ? 'pre-wrap' : 'pre';
  style.overflowWrap = multiline ? computed.overflowWrap : 'normal';
  style.wordBreak = multiline ? computed.wordBreak : 'normal';

  const value = target.value;
  const offset = Math.max(0, Math.min(end, value.length));
  const before =
    !multiline && target instanceof HTMLInputElement && target.type === 'password'
      ? '•'.repeat(offset)
      : value.slice(0, offset);

  const textNode = document.createTextNode(before);
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  marker.style.display = 'inline-block';
  marker.style.width = '0';
  marker.style.height = `${lineHeight}px`;
  marker.style.verticalAlign = 'top';
  marker.style.pointerEvents = 'none';
  mirror.replaceChildren(textNode, marker);

  const base = mirror.getBoundingClientRect();
  const markerRect = marker.getBoundingClientRect();
  const caretInset = markerRect.left - base.left;
  const contentLeft = rect.left + borderLeft + paddingLeft;
  const contentTop = rect.top + borderTop + paddingTop;

  if (multiline) {
    const left = contentLeft + caretInset - target.scrollLeft;
    const top = contentTop + (markerRect.top - base.top) - target.scrollTop;
    if (
      left < contentLeft - 0.5 ||
      left > contentLeft + contentWidth + 0.5 ||
      top + lineHeight <= contentTop ||
      top >= contentTop + contentHeight
    ) {
      return null;
    }
    return { left, top, height: lineHeight };
  }

  const height = Math.min(lineHeight, contentHeight);
  const left = contentLeft + caretInset - target.scrollLeft;
  const top = contentTop + Math.max(0, (contentHeight - height) * 0.5);
  if (left < contentLeft - 0.5 || left > contentLeft + contentWidth + 0.5) return null;
  return { left, top, height };
}

/** Longer than dialogs, sheets and menus take to open. */
const FOLLOW_MS = 600;

export interface DomCaretProps<T extends HTMLInputElement | HTMLTextAreaElement> {
  readonly targetRef: React.RefObject<T | null>;
  readonly context: RenderContext;
  readonly multiline: boolean;
}

/**
 * Paints the DOM renderer's themed caret: width, radius, glow halo, prismatic gradient and
 * pulse/blink/steady motion. The browser's native caret is hidden while the overlay is active.
 */
export function DomCaret<T extends HTMLInputElement | HTMLTextAreaElement>({
  targetRef,
  context,
  multiline,
}: DomCaretProps<T>): React.ReactElement | null {
  const appearance = React.useMemo(() => resolveDomCaretAppearance(context), [context]);
  const systemReduced = usePrefersReducedMotion();
  const reducedMotion = context.viewport.reducedMotion || systemReduced;
  const [placement, setPlacement] = React.useState<CaretPlacement | null>(null);
  const [motionVersion, setMotionVersion] = React.useState(0);
  const overlayRef = React.useRef<HTMLDivElement | null>(null);
  const haloRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const target = targetRef.current;
    if (!target || typeof document === 'undefined' || typeof window === 'undefined') {
      return undefined;
    }
    const mirror = document.createElement('div');
    mirror.setAttribute('aria-hidden', 'true');
    const mirrorStyle = mirror.style;
    mirrorStyle.position = 'fixed';
    mirrorStyle.left = '-100000px';
    mirrorStyle.top = '0';
    mirrorStyle.visibility = 'hidden';
    mirrorStyle.pointerEvents = 'none';
    mirrorStyle.zIndex = '-1';
    mirrorStyle.margin = '0';
    mirrorStyle.padding = '0';
    mirrorStyle.border = '0';
    mirrorStyle.boxSizing = 'content-box';
    mirrorStyle.contain = 'layout style';
    document.body.append(mirror);

    const update = () => {
      if (document.activeElement !== target) {
        target.removeAttribute(CARET_HIDDEN_ATTR);
        setPlacement(null);
        return;
      }
      const next = measureCaret(target, mirror, multiline);
      if (next) target.setAttribute(CARET_HIDDEN_ATTR, '');
      else target.removeAttribute(CARET_HIDDEN_ATTR);
      setPlacement((current) => (samePlacement(current, next) ? current : next));
    };
    // A field that takes the focus as its dialog opens still moves: follow it until it rests.
    let frame = 0;
    const follow = () => {
      cancelAnimationFrame(frame);
      const until = performance.now() + FOLLOW_MS;
      const step = () => {
        update();
        if (document.activeElement === target && performance.now() < until) {
          frame = requestAnimationFrame(step);
        }
      };
      frame = requestAnimationFrame(step);
    };
    const activity = () => {
      update();
      setMotionVersion((version) => version + 1);
    };

    target.addEventListener('focus', activity);
    target.addEventListener('focus', follow);
    target.addEventListener('input', activity);
    target.addEventListener('keyup', activity);
    target.addEventListener('mouseup', activity);
    target.addEventListener('blur', update);
    target.addEventListener('select', update);
    document.addEventListener('selectionchange', update);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(target);
    update();
    if (document.activeElement === target) follow();

    return () => {
      cancelAnimationFrame(frame);
      target.removeEventListener('focus', activity);
      target.removeEventListener('focus', follow);
      target.removeEventListener('input', activity);
      target.removeEventListener('keyup', activity);
      target.removeEventListener('mouseup', activity);
      target.removeEventListener('blur', update);
      target.removeEventListener('select', update);
      document.removeEventListener('selectionchange', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      observer?.disconnect();
      mirror.remove();
      target.removeAttribute(CARET_HIDDEN_ATTR);
    };
  }, [multiline, targetRef]);

  const visible = placement !== null;
  React.useEffect(() => {
    if (!visible) return undefined;
    const overlay = overlayRef.current;
    if (!overlay || typeof overlay.animate !== 'function') return undefined;
    const animations: Animation[] = [];
    const start = (keyframes: Keyframe[], options: KeyframeAnimationOptions, target = overlay) => {
      const animation = target.animate(keyframes, options);
      // A cancellation rejects `finished`; keep that expected rejection handled.
      animation.finished.catch(() => undefined);
      animations.push(animation);
    };
    if (!reducedMotion) {
      if (appearance.animation === 'pulse') {
        // Ease each half separately so the pulse slows to a stop at the minimum, like native.
        start(
          [
            { opacity: 1, easing: 'ease-in-out' },
            { opacity: appearance.minOpacity, offset: 0.5, easing: 'ease-in-out' },
            { opacity: 1 },
          ],
          { duration: appearance.periodMs, iterations: Infinity },
        );
      } else if (appearance.animation === 'blink') {
        start(
          [
            { opacity: 1, offset: 0 },
            { opacity: 1, offset: 0.4999 },
            { opacity: 0, offset: 0.5 },
            { opacity: 0, offset: 1 },
          ],
          {
            duration: appearance.periodMs,
            iterations: Infinity,
            easing: 'linear',
          },
        );
      }
      if (appearance.variant === 'prismatic' && haloRef.current) {
        start(
          [
            { filter: 'hue-rotate(0deg)' },
            { filter: 'hue-rotate(12deg)' },
            { filter: 'hue-rotate(0deg)' },
            { filter: 'hue-rotate(-12deg)' },
            { filter: 'hue-rotate(0deg)' },
          ],
          {
            duration: appearance.cycleMs,
            iterations: Infinity,
            easing: 'linear',
          },
          haloRef.current,
        );
      }
    }
    return () => {
      for (const animation of animations) animation.cancel();
    };
  }, [appearance, motionVersion, reducedMotion, visible]);

  if (!visible || placement === null || typeof document === 'undefined') return null;
  const style: React.CSSProperties = {
    position: 'fixed',
    left: `${placement.left}px`,
    top: `${placement.top}px`,
    width: `${appearance.width}px`,
    height: `${placement.height}px`,
    borderRadius: `${appearance.radius}px`,
    background: appearance.background,
    boxShadow: appearance.boxShadow,
    pointerEvents: 'none',
    zIndex: 2_147_483_647,
    margin: 0,
    padding: 0,
    border: 0,
    opacity: 1,
    filter: 'none',
  };
  return createPortal(
    <div
      ref={overlayRef}
      aria-hidden="true"
      data-kgx-caret={appearance.variant}
      data-kgx-caret-animation={appearance.animation}
      style={style}
    >
      {appearance.prismaticGradient &&
        appearance.glowRadius > 0 &&
        appearance.glowIntensity > 0 && (
          <div>
            <div
              ref={haloRef}
              data-kgx-caret-halo=""
              style={{ position: 'absolute', inset: -appearance.glowRadius }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: appearance.glowRadius * 0.55,
                  borderRadius: appearance.radius + appearance.glowRadius,
                  background: appearance.prismaticGradient,
                  opacity: appearance.glowIntensity * 0.35,
                  filter: `blur(${appearance.glowRadius * 0.55}px)`,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: PRISM_NOISE,
                  opacity: appearance.glowIntensity * 0.08,
                }}
              />
            </div>
            <div
              data-kgx-caret-core=""
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: 'inherit',
                background: appearance.background,
              }}
            />
          </div>
        )}
    </div>,
    document.body,
  );
}
