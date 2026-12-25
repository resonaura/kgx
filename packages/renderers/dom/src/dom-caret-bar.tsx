/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostCaretProps, RenderContext } from '@kgx/host';
import { fitCaret, mergeCaretStyle } from '@kgx/ir';
import * as React from 'react';
import { resolveDomCaretAppearance, type DomCaretAppearance } from './dom-caret-style.js';

// Stable subpixel grain, kept fine even when the halo is enlarged.
const PRISM_NOISE = Array.from(
  { length: 20 },
  (_, i) =>
    `radial-gradient(circle at ${(i * 37) % 101}% ${(i * 61) % 101}%, white 0 0.2px, transparent 0.45px)`,
).join(', ');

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

/** Paints a caret and moves it: width, radius, halo, gradient, and its pulse or blink. */
export function CaretBar({
  appearance,
  reducedMotion: asked,
  beat,
  place,
}: {
  readonly appearance: DomCaretAppearance;
  readonly reducedMotion: boolean;
  /** Its motion begins anew with another number. */
  readonly beat: number;
  readonly place: React.CSSProperties;
}): React.ReactElement {
  const systemReduced = usePrefersReducedMotion();
  const reducedMotion = asked || systemReduced;
  const overlayRef = React.useRef<HTMLDivElement | null>(null);
  const haloRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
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
  }, [appearance, beat, reducedMotion]);

  const style: React.CSSProperties = {
    ...place,
    width: `${appearance.width}px`,
    borderRadius: `${appearance.radius}px`,
    background: appearance.background,
    boxShadow: appearance.boxShadow,
    pointerEvents: 'none',
    margin: 0,
    padding: 0,
    border: 0,
    opacity: 1,
    filter: 'none',
  };
  return (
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
    </div>
  );
}

/** The caret of the app for an editor that draws its own text. */
export function DomTextCaret({
  props: { fontSize, lineHeight, beat = 0, caretRef },
  context,
}: {
  readonly props: HostCaretProps;
  readonly context: RenderContext;
}): React.ReactElement {
  const fit = mergeCaretStyle(context.caret).fit;
  const { scale, rise, height } = fitCaret(fit, fontSize, lineHeight);
  const appearance = React.useMemo(
    () => resolveDomCaretAppearance(context, scale),
    [context, scale],
  );
  return (
    <div
      ref={caretRef as React.Ref<HTMLDivElement>}
      style={{ position: 'relative', width: 0, height: lineHeight, flexShrink: 0 }}
    >
      <CaretBar
        appearance={appearance}
        reducedMotion={context.viewport.reducedMotion}
        beat={beat}
        place={{ position: 'absolute', left: -appearance.width / 2, top: rise, height }}
      />
    </div>
  );
}
