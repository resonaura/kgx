/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * The adaptive environment: what a component may know about the room it has and the way the reader
 * works with it. Layout follows the container, never the device name. A sidebar on a tablet can be
 * narrower than a phone.
 *
 * This file is pure. Platforms report facts through an `AdaptiveSource`; `@kgx/ui` keeps the
 * current environment in a store and hands components the part they ask for.
 */

import {
  BreakpointResolver,
  isResponsiveValue,
  type BreakpointName,
  type ResponsiveValue,
} from './geometry.js';

export interface AdaptiveExtent {
  readonly width: number;
  readonly height: number;
}

export interface AdaptiveBounds extends AdaptiveExtent {
  readonly x: number;
  readonly y: number;
}

export interface AdaptiveInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** The device family. A hint for conventions such as Back or viewing distance, not for layout. */
export type DeviceFamily = 'phone' | 'tablet' | 'desktop' | 'tv' | 'watch' | 'browser';

export type InputMethod = 'touch' | 'pointer' | 'keyboard' | 'remote' | 'gamepad' | 'rotary';

/** What the reader can use now. Several methods are usually available at once. */
export interface InputCapabilities {
  readonly available: readonly InputMethod[];
  /** The method used last, or the platform's usual one before any input. */
  readonly active: InputMethod;
  /** Whether resting a pointer over an element without pressing means anything. */
  readonly hover: boolean;
}

/** A hinge or crease across the window, in window coordinates. */
export interface FoldRegion extends AdaptiveBounds {
  /** True when nothing can be shown or touched there; false for a crease in a continuous panel. */
  readonly occluding: boolean;
}

export interface AdaptiveEnvironment {
  /** The app's window, which may be a part of the screen. */
  readonly window: AdaptiveExtent;
  /** The room of the nearest adaptive container, in logical units. */
  readonly container: AdaptiveExtent;
  /** The container's width on the KGX breakpoint scale. */
  readonly breakpoint: BreakpointName;
  readonly density: number;
  /** The parts of the container under system bars, notches, rounded corners or TV overscan. */
  readonly safeArea: AdaptiveInsets;
  /** How much of the container's bottom the on-screen keyboard covers. */
  readonly keyboard: number;
  /** A fold crossing the container, in the container's coordinates. */
  readonly fold?: FoldRegion;
  readonly device: DeviceFamily;
  readonly shape: 'rect' | 'round';
  readonly textScale: number;
  readonly locale: string;
  readonly direction: 'ltr' | 'rtl';
  readonly highContrast: boolean;
  readonly reducedMotion: boolean;
  readonly reducedTransparency: boolean;
  /** A screen reader or another service is reading the interface. */
  readonly assistive: boolean;
  /** The screen shows a dim, slowly refreshed version of the app, as a watch does at rest. */
  readonly ambient: boolean;
  readonly input: InputCapabilities;
}

const NO_INSETS: AdaptiveInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const BREAKPOINTS = new BreakpointResolver();

export const DEFAULT_ADAPTIVE_ENVIRONMENT: AdaptiveEnvironment = {
  window: { width: 1280, height: 840 },
  container: { width: 1280, height: 840 },
  breakpoint: BREAKPOINTS.activeFor(1280),
  density: 2,
  safeArea: NO_INSETS,
  keyboard: 0,
  device: 'browser',
  shape: 'rect',
  textScale: 1,
  locale: 'en',
  direction: 'ltr',
  highContrast: false,
  reducedMotion: false,
  reducedTransparency: false,
  assistive: false,
  ambient: false,
  input: { available: ['pointer', 'keyboard'], active: 'pointer', hover: true },
};

const length = (value: number, fallback = 0): number =>
  Number.isFinite(value) ? Math.max(0, value) : fallback;

/** An environment for a whole window, from the facts a platform knows. */
export function createAdaptiveEnvironment(
  facts: Partial<Omit<AdaptiveEnvironment, 'container' | 'breakpoint'>> = {},
): AdaptiveEnvironment {
  const base = DEFAULT_ADAPTIVE_ENVIRONMENT;
  const window = {
    width: length(facts.window?.width ?? base.window.width, base.window.width),
    height: length(facts.window?.height ?? base.window.height, base.window.height),
  };
  const textScale = facts.textScale ?? base.textScale;
  return {
    ...base,
    ...facts,
    window,
    container: window,
    breakpoint: BREAKPOINTS.activeFor(window.width),
    keyboard: length(facts.keyboard ?? 0),
    textScale: Number.isFinite(textScale) && textScale > 0 ? textScale : 1,
  };
}

function intersect(a: AdaptiveBounds, b: AdaptiveBounds): AdaptiveBounds | undefined {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width >= 0 && height >= 0 ? { x, y, width, height } : undefined;
}

/**
 * The environment inside a container. `bounds` are in the parent's coordinates. When a platform
 * reports only a size, the container is taken to be clear of system bars, the keyboard and folds,
 * because padding for something that is elsewhere is worse than none.
 */
export function containAdaptiveEnvironment(
  parent: AdaptiveEnvironment,
  bounds: AdaptiveExtent | AdaptiveBounds,
): AdaptiveEnvironment {
  const container = { width: length(bounds.width), height: length(bounds.height) };
  const inner = { ...parent, container, breakpoint: BREAKPOINTS.activeFor(container.width) };
  if (!('x' in bounds)) {
    const { fold: _, ...clear } = inner;
    return { ...clear, safeArea: NO_INSETS, keyboard: 0 };
  }
  const right = parent.container.width - (bounds.x + container.width);
  const bottom = parent.container.height - (bounds.y + container.height);
  const fold = parent.fold && intersect(parent.fold, { ...container, x: bounds.x, y: bounds.y });
  const { fold: _, ...rest } = inner;
  return {
    ...rest,
    // Content that scrolls reaches past the window, and no edge covers more of it for that.
    safeArea: {
      top: length(parent.safeArea.top - Math.max(0, bounds.y)),
      right: length(parent.safeArea.right - Math.max(0, right)),
      bottom: length(parent.safeArea.bottom - Math.max(0, bottom)),
      left: length(parent.safeArea.left - Math.max(0, bounds.x)),
    },
    keyboard: length(parent.keyboard - Math.max(0, bottom)),
    ...(fold && parent.fold
      ? {
          fold: {
            ...fold,
            x: fold.x - bounds.x,
            y: fold.y - bounds.y,
            occluding: parent.fold.occluding,
          },
        }
      : {}),
  };
}

/** The room left for content once bars and the keyboard are taken away. */
export function usableExtent(environment: AdaptiveEnvironment): AdaptiveExtent {
  const { container, safeArea, keyboard } = environment;
  return {
    width: length(container.width - safeArea.left - safeArea.right),
    height: length(container.height - safeArea.top - Math.max(safeArea.bottom, keyboard)),
  };
}

/** Whether two environments would lay a component out the same way. */
export function sameAdaptiveEnvironment(a: AdaptiveEnvironment, b: AdaptiveEnvironment): boolean {
  return a === b || same(a, b);
}

function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 0.5;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b;
  const left = a as Readonly<Record<string, unknown>>;
  const right = b as Readonly<Record<string, unknown>>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => key in right && sameField(key, left[key], right[key]))
  );
}

/** Lengths may wobble by less than half a unit; ratios such as text scale may not. */
function sameField(key: string, a: unknown, b: unknown): boolean {
  return key === 'textScale' || key === 'density' ? a === b : same(a, b);
}

/**
 * A value that follows the environment. The breakpoint reads the container, as every `sm`…`2xl`
 * does; `input` and `device` then refine it, because a wide TV and a wide desktop need different
 * things at the same width.
 */
export interface AdaptiveValue<T> extends ResponsiveValue<T> {
  readonly input?: Partial<Readonly<Record<InputMethod, T>>>;
  readonly device?: Partial<Readonly<Record<DeviceFamily, T>>>;
}

export function resolveAdaptive<T>(
  value: T | AdaptiveValue<T>,
  environment: Pick<AdaptiveEnvironment, 'container' | 'device' | 'input'>,
): T {
  if (!isResponsiveValue<T>(value)) return value;
  const adaptive: AdaptiveValue<T> = value;
  return (
    adaptive.device?.[environment.device] ??
    adaptive.input?.[environment.input.active] ??
    BREAKPOINTS.resolve<T>(adaptive, environment.container.width)
  );
}
