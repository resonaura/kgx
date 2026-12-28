/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { useRetroLook, type RetroMotionProfile } from '../../../tokens/retro.js';
import { createSpring } from '../spring.js';

function easeOutQuart(t: number): number {
  return 1 - (1 - t) ** 4;
}

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/**
 * Era-authentic presence animation:
 * - No retro profile (Mizu / Base / Silk): delegates to the exact original spring physics.
 * - Classic (Win95/98/2000): instant 0ms snap.
 * - Luna (WinXP): brisk linear fade.
 * - Aero (Vista/7): smooth cubic ease-out fade + gentle scale.
 * - Metro (Win8): fast-out long-settle quartic entrance curve.
 * - Acryl (Win10): crisp 167ms quartic ease-out translateY entrance.
 * - Fluent (Win11): calm 250ms cubic ease-out translateY entrance.
 */
export function useThemedPresence(
  open: boolean,
  reducedMotion: boolean,
  spring: {
    readonly enterStiffness: number;
    readonly enterDamping: number;
    readonly exitStiffness?: number;
    readonly exitDamping?: number;
  } = {
    enterStiffness: 600,
    enterDamping: 46,
    exitStiffness: 900,
    exitDamping: 60,
  },
): { readonly shown: boolean; readonly progress: number; readonly profile?: RetroMotionProfile } {
  const retro = useRetroLook();
  const profile = retro?.motion;
  const profileMode = profile?.mode;
  const profileDuration = profile?.durationMs ?? 0;
  const instant =
    reducedMotion ||
    profileMode === 'instant' ||
    (profileMode !== undefined && profileDuration <= 0);
  const [shown, setShown] = React.useState(open);
  const [progress, setProgress] = React.useState(open && instant ? 1 : 0);
  if (open && !shown) setShown(true);

  const reducedRef = React.useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  React.useEffect(() => {
    if (!shown) return undefined;
    const leaving = !open;

    if (profileMode) {
      if (profileMode === 'instant' || reducedRef.current || profileDuration <= 0) {
        setProgress(leaving ? 0 : 1);
        if (leaving) setShown(false);
        return undefined;
      }
      const duration = leaving ? Math.round(profileDuration * 0.65) : profileDuration;
      const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
      let raf = 0;
      let cancelled = false;
      const step = (now: number) => {
        if (cancelled) return;
        const elapsed = now - start;
        const raw = Math.max(0, Math.min(1, elapsed / duration));
        const eased =
          profileMode === 'metro' || profileMode === 'acryl'
            ? easeOutQuart(raw)
            : profileMode === 'aero' || profileMode === 'fluent'
              ? easeOutCubic(raw)
              : raw;
        const value = leaving ? 1 - eased : eased;
        setProgress(Number(value.toFixed(3)));
        if (raw < 1) {
          raf = globalThis.requestAnimationFrame(step);
        } else if (leaving) {
          setShown(false);
        }
      };
      if (typeof globalThis.requestAnimationFrame === 'function') {
        raf = globalThis.requestAnimationFrame(step);
      } else {
        setProgress(leaving ? 0 : 1);
        if (leaving) setShown(false);
      }
      return () => {
        cancelled = true;
        if (raf && typeof globalThis.cancelAnimationFrame === 'function') {
          globalThis.cancelAnimationFrame(raf);
        }
      };
    }

    const s = createSpring(
      leaving ? 1 : 0,
      leaving ? (spring.exitStiffness ?? spring.enterStiffness) : spring.enterStiffness,
      leaving ? (spring.exitDamping ?? spring.enterDamping) : spring.enterDamping,
      (val) => {
        const clamped = Math.max(0, Math.min(1, val));
        setProgress(Number(clamped.toFixed(3)));
        if (leaving && val < 0.02) setShown(false);
      },
      () => reducedRef.current,
    );
    s.set(leaving ? 0 : 1);
    return () => s.stop();
  }, [
    open,
    shown,
    profileMode,
    profileDuration,
    spring.enterDamping,
    spring.enterStiffness,
    spring.exitDamping,
    spring.exitStiffness,
  ]);

  return { shown, progress, profile };
}

/** Computes era-authentic entrance transform for popovers, menus, dialogs, and overlays. */
export function themedEntranceTransform(
  progress: number,
  profile: RetroMotionProfile | undefined,
  defaultScaleFrom = 0.92,
) {
  if (!profile) {
    return { scale: Number((defaultScaleFrom + (1 - defaultScaleFrom) * progress).toFixed(3)) };
  }
  if (profile.mode === 'instant') return undefined;
  if (profile.mode === 'fade') return undefined;
  if (profile.mode === 'metro') {
    return { translateY: Number(((1 - progress) * 14).toFixed(2)) };
  }
  if (profile.mode === 'acryl') {
    return { translateY: Number(((1 - progress) * 10).toFixed(2)) };
  }
  if (profile.mode === 'fluent') {
    return { translateY: Number(((1 - progress) * 8).toFixed(2)) };
  }
  return { scale: Number((0.96 + 0.04 * progress).toFixed(3)) };
}
