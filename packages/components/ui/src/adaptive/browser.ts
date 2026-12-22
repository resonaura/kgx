/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AdaptiveInsets, FoldRegion, InputMethod, ViewportMetrics } from '@kgx/ir';
import type { AdaptiveFacts, AdaptiveSource } from './store.js';

const SERVER_VIEWPORT: ViewportMetrics = {
  width: 1440,
  height: 900,
  dpr: 2,
  reducedMotion: false,
  reducedTransparency: false,
  highContrast: false,
};

const QUERIES = {
  reducedMotion: '(prefers-reduced-motion: reduce)',
  reducedTransparency: '(prefers-reduced-transparency: reduce)',
  highContrast: '(prefers-contrast: more)',
  fine: '(any-pointer: fine)',
  coarse: '(any-pointer: coarse)',
  coarseFirst: '(pointer: coarse)',
  hover: '(any-hover: hover)',
} as const;

const canMatch = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function';

function matches(query: string): boolean {
  return canMatch() && window.matchMedia(query).matches;
}

/** The browser window as every KGX renderer sees it. */
export function readViewportMetrics(): ViewportMetrics {
  if (typeof document === 'undefined' || typeof window === 'undefined') return SERVER_VIEWPORT;
  return {
    width: window.innerWidth || SERVER_VIEWPORT.width,
    height: window.innerHeight || SERVER_VIEWPORT.height,
    dpr: window.devicePixelRatio || 1,
    reducedMotion: matches(QUERIES.reducedMotion),
    reducedTransparency: matches(QUERIES.reducedTransparency),
    highContrast: matches(QUERIES.highContrast),
  };
}

/** The metrics now, or the same object when nothing a renderer reads has changed. */
export function nextViewportMetrics(current: ViewportMetrics): ViewportMetrics {
  const next = readViewportMetrics();
  const keys = Object.keys(next) as (keyof ViewportMetrics)[];
  return keys.every((key) => current[key] === next[key]) ? current : next;
}

/** `env()` works only in styles, so a hidden element carries the values out. */
function createInsetProbe(): HTMLElement {
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;width:0;height:0;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) ' +
    'env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  return probe;
}

function readInsets(probe: HTMLElement | undefined): AdaptiveInsets {
  const style = probe?.isConnected ? getComputedStyle(probe) : undefined;
  const side = (value: string | undefined) => Number.parseFloat(value ?? '') || 0;
  return {
    top: side(style?.paddingTop),
    right: side(style?.paddingRight),
    bottom: side(style?.paddingBottom),
    left: side(style?.paddingLeft),
  };
}

/** The gap between the two segments of a folded or dual-screen window. */
export function foldBetween(segments: readonly DOMRectReadOnly[]): FoldRegion | undefined {
  const [first, second] = segments;
  if (segments.length !== 2 || !first || !second) return undefined;
  const beside = second.left >= first.right;
  const width = beside ? second.left - first.right : first.width;
  const height = beside ? first.height : Math.max(0, second.top - first.bottom);
  return {
    x: beside ? first.right : first.left,
    y: beside ? first.top : first.bottom,
    width,
    height,
    occluding: (beside ? width : height) > 0,
  };
}

function readFold(): FoldRegion | undefined {
  const { viewport } = window as Window & {
    readonly viewport?: { readonly segments?: readonly DOMRectReadOnly[] | null };
  };
  return viewport?.segments ? foldBetween(viewport.segments) : undefined;
}

/** Reads the browser once and listens once, however many components ask. */
export class BrowserAdaptiveSource implements AdaptiveSource {
  private readonly listeners = new Set<() => void>();
  private stop?: () => void;
  private probe?: HTMLElement;
  private active?: InputMethod;

  get = (): AdaptiveFacts => {
    const { width, height, dpr, ...preferences } = readViewportMetrics();
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return { window: { width, height }, density: dpr, ...preferences };
    }
    const root = document.documentElement;
    const fold = readFold();
    const covered = window.visualViewport
      ? height - window.visualViewport.height * window.visualViewport.scale
      : 0;
    return {
      window: { width, height },
      density: dpr,
      ...preferences,
      safeArea: readInsets(this.probe),
      // Browser chrome moves the visual viewport a little; a keyboard moves it a lot.
      keyboard: covered > 120 ? covered : 0,
      ...(fold ? { fold } : {}),
      device: 'browser',
      textScale: (Number.parseFloat(getComputedStyle(root).fontSize) || 16) / 16,
      locale: root.lang || navigator.language || 'en',
      direction: getComputedStyle(root).direction === 'rtl' ? 'rtl' : 'ltr',
      input: this.readInput(),
    };
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.start();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.halt();
    };
  };

  private readInput(): NonNullable<AdaptiveFacts['input']> {
    const touch = matches(QUERIES.coarse);
    const pointer = matches(QUERIES.fine) || !touch;
    const available: InputMethod[] = [
      ...(touch ? (['touch'] as const) : []),
      ...(pointer ? (['pointer'] as const) : []),
      'keyboard',
    ];
    const usual = touch && (matches(QUERIES.coarseFirst) || !pointer) ? 'touch' : 'pointer';
    return {
      available,
      active: this.active && available.includes(this.active) ? this.active : usual,
      hover: canMatch() ? matches(QUERIES.hover) : true,
    };
  }

  private readonly emit = (): void => {
    for (const listener of this.listeners) listener();
  };

  private use(method: InputMethod): void {
    if (this.active === method) return;
    this.active = method;
    this.emit();
  }

  private start(): void {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const signal = new AbortController();
    const options = { passive: true, signal: signal.signal } as const;
    this.probe = createInsetProbe();
    document.body?.append(this.probe);
    window.addEventListener('resize', this.emit, options);
    window.visualViewport?.addEventListener('resize', this.emit, options);
    window.addEventListener('languagechange', this.emit, options);
    window.addEventListener(
      'pointerdown',
      (event) => this.use(event.pointerType === 'touch' ? 'touch' : 'pointer'),
      { ...options, capture: true },
    );
    window.addEventListener(
      'keydown',
      (event) => {
        // Typing with a finger on the glass is still touch; moving focus is the keyboard.
        if (event.key === 'Tab' || event.key.startsWith('Arrow')) this.use('keyboard');
      },
      { ...options, capture: true },
    );
    if (canMatch()) {
      for (const query of Object.values(QUERIES)) {
        window.matchMedia(query).addEventListener?.('change', this.emit, options);
      }
    }
    const observer =
      typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(this.emit);
    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['dir', 'lang', 'style', 'class'],
    });
    this.stop = () => {
      signal.abort();
      observer?.disconnect();
    };
  }

  private halt(): void {
    this.stop?.();
    this.stop = undefined;
    this.probe?.remove();
    this.probe = undefined;
  }
}

/** The page's own environment, shared by every provider on it. */
export const BROWSER_ADAPTIVE_SOURCE: AdaptiveSource = new BrowserAdaptiveSource();
