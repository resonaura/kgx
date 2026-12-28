/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { WebGlShaderBackdropCompiler } from './compiler.js';
import { ShaderCompileQueue } from './queue.js';
import {
  coarseFilterSize,
  populateSvgFilterElement,
  preloadSvgFilterImages,
  stretchSvgFilterElement,
  supportsSvgBackdropFilter,
  type CompiledSvgBackdropFilter,
} from './svg-filter.js';
export { supportsSvgBackdropFilter };
import type { ResolvedShaderBackdrop } from './uniforms.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

interface ActiveFilterRecord {
  readonly id: string;
  readonly element: SVGFilterElement;
  refCount: number;
}

/** An element whose size has not changed for so long gets the filter of its true size. */
const SETTLE_MS = 140;
/** Stretch an active dedicated filter in place up to this size ratio before recompiling. */
const STRETCH_RATIO_LIMIT = 2.0;

interface ElementBinding {
  readonly seq: number;
  generation: number;
  settle: ReturnType<typeof setTimeout> | null;
  resolved: ResolvedShaderBackdrop;
  appliedSignature: string | null;
  filterKey: string | null;
  filterId: string | null;
  appliedFilterCss: string | null;
  compiledWidth: number;
  compiledHeight: number;
  lastWidth: number;
  lastHeight: number;
  stretched: boolean;
  pendingDecode: boolean;
}

export class DomShaderBackdropManager {
  private readonly doc: Document;
  private readonly compiler = new WebGlShaderBackdropCompiler();
  private readonly compileQueue: ShaderCompileQueue<HTMLElement>;
  private readonly bindings = new Map<HTMLElement, ElementBinding>();
  private readonly filters = new Map<string, ActiveFilterRecord>();
  private svgEl: SVGSVGElement | null = null;
  private defsEl: SVGDefsElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private nextFilterSeq = 1;
  private nextBindingSeq = 1;

  constructor(doc: Document) {
    this.doc = doc;
    this.compileQueue = new ShaderCompileQueue(doc);
  }

  attach(el: HTMLElement, resolved: ResolvedShaderBackdrop): void {
    const enabled =
      resolved.samplesBackdrop &&
      resolved.liquidGlass?.enabled !== false &&
      supportsSvgBackdropFilter();
    if (!enabled) {
      this.detach(el, true);
      return;
    }

    const existing = this.bindings.get(el);
    if (existing) {
      existing.resolved = resolved;
      this.updateElement(el, existing);
      return;
    }

    const binding: ElementBinding = {
      seq: this.nextBindingSeq++,
      generation: 0,
      settle: null,
      resolved,
      appliedSignature: null,
      filterKey: null,
      filterId: null,
      appliedFilterCss: null,
      compiledWidth: 0,
      compiledHeight: 0,
      lastWidth: 0,
      lastHeight: 0,
      stretched: false,
      pendingDecode: false,
    };
    this.bindings.set(el, binding);
    this.ensureResizeObserver()?.observe(el);
    this.updateElement(el, binding);
  }

  detach(el: HTMLElement, restoreFallback = false): void {
    const binding = this.bindings.get(el);
    if (!binding) return;
    binding.generation += 1;
    binding.pendingDecode = false;
    this.compileQueue.cancel(el);
    this.bindings.delete(el);
    this.stopSettling(binding);
    this.resizeObserver?.unobserve(el);
    if (binding.filterKey) {
      this.releaseFilter(binding.filterKey);
    }
    el.removeAttribute('data-kgx-shader-filter');
    if (restoreFallback) {
      const fb = binding.resolved.fallbackBackdropFilter;
      el.style.backdropFilter = fb;
      el.style.setProperty('-webkit-backdrop-filter', fb);
      el.style.backgroundColor = binding.resolved.fallbackBackgroundColor;
    }
  }

  /** The size of the element has changed, and may be on its way to another one. */
  refresh(el: HTMLElement, measured?: { readonly width: number; readonly height: number }): void {
    const binding = this.bindings.get(el);
    if (!binding) return;
    this.updateElement(el, binding, binding.filterId !== null, measured);
  }

  private stopSettling(binding: ElementBinding): void {
    if (binding.settle !== null) clearTimeout(binding.settle);
    binding.settle = null;
  }

  /** Re-asserts active SVG backdrop styles if React reconciled fallback inline styles over them. */
  syncAppliedStyles(el: HTMLElement): void {
    const binding = this.bindings.get(el);
    if (!binding) return;
    if (binding.appliedFilterCss && binding.filterId) {
      if (el.style.backdropFilter !== binding.appliedFilterCss) {
        el.style.backdropFilter = binding.appliedFilterCss;
        el.style.setProperty('-webkit-backdrop-filter', binding.appliedFilterCss);
      }
      if (el.style.backgroundColor !== 'transparent') {
        el.style.backgroundColor = 'transparent';
      }
    } else if (!binding.pendingDecode) {
      this.updateElement(el, binding);
    }
  }

  private ensureDefs(): SVGDefsElement | null {
    if (this.defsEl && this.svgEl?.isConnected) return this.defsEl;
    const host = this.doc.body ?? this.doc.documentElement;
    if (!host) return null;
    const svg = this.doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('data-kgx-shader-defs', 'live');
    svg.style.position = 'fixed';
    svg.style.left = '-9999px';
    svg.style.top = '-9999px';
    svg.style.width = '0';
    svg.style.height = '0';
    svg.style.overflow = 'hidden';
    svg.style.pointerEvents = 'none';
    const defs = this.doc.createElementNS(SVG_NS, 'defs');
    svg.appendChild(defs);
    host.appendChild(svg);
    this.svgEl = svg;
    this.defsEl = defs;
    return defs;
  }

  private ensureResizeObserver(): ResizeObserver | null {
    if (this.resizeObserver) return this.resizeObserver;
    if (typeof ResizeObserver === 'undefined') return null;
    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const target = entry.target;
        if (target instanceof HTMLElement) {
          const box = entry.borderBoxSize?.[0];
          const measured = box
            ? { width: Math.round(box.inlineSize), height: Math.round(box.blockSize) }
            : entry.contentRect.width > 0
              ? {
                  width: Math.round(entry.contentRect.width),
                  height: Math.round(entry.contentRect.height),
                }
              : undefined;
          this.refresh(target, measured);
        }
      }
    });
    return this.resizeObserver;
  }

  private acquireFilter(key: string): ActiveFilterRecord | null {
    const existing = this.filters.get(key);
    if (existing) {
      existing.refCount += 1;
      return existing;
    }
    const defs = this.ensureDefs();
    if (!defs) return null;
    const id = `kgx-sb-${this.nextFilterSeq++}`;
    const element = this.doc.createElementNS(SVG_NS, 'filter');
    defs.appendChild(element);
    const record: ActiveFilterRecord = { id, element, refCount: 1 };
    this.filters.set(key, record);
    return record;
  }

  private releaseFilter(key: string): void {
    const record = this.filters.get(key);
    if (!record) return;
    record.refCount -= 1;
    if (record.refCount <= 0) {
      record.element.remove();
      this.filters.delete(key);
    }
  }

  private applyFallbackStyles(el: HTMLElement, binding: ElementBinding): void {
    binding.generation += 1;
    binding.pendingDecode = false;
    if (binding.filterKey) {
      this.releaseFilter(binding.filterKey);
      binding.filterKey = null;
      binding.filterId = null;
      binding.appliedFilterCss = null;
      binding.appliedSignature = null;
      binding.stretched = false;
    }
    el.removeAttribute('data-kgx-shader-filter');
    const fb = binding.resolved.fallbackBackdropFilter;
    if (el.style.backdropFilter !== fb) {
      el.style.backdropFilter = fb;
      el.style.setProperty('-webkit-backdrop-filter', fb);
    }
    if (el.style.backgroundColor !== binding.resolved.fallbackBackgroundColor) {
      el.style.backgroundColor = binding.resolved.fallbackBackgroundColor;
    }
  }

  private scheduleSettle(el: HTMLElement, binding: ElementBinding): void {
    this.stopSettling(binding);
    binding.settle = setTimeout(() => {
      binding.settle = null;
      if (this.bindings.get(el) === binding) this.updateElement(el, binding, false);
    }, SETTLE_MS);
  }

  private applyFilterRecord(
    el: HTMLElement,
    binding: ElementBinding,
    key: string,
    compiled: CompiledSvgBackdropFilter,
    width: number,
    height: number,
    stretched: boolean,
  ): void {
    const prevKey = binding.filterKey;
    let filterId = binding.filterId;
    if (prevKey !== key) {
      const isNew = !this.filters.has(key);
      const record = this.acquireFilter(key);
      if (!record) {
        this.applyFallbackStyles(el, binding);
        return;
      }
      if (isNew) {
        populateSvgFilterElement(this.doc, record.element, record.id, compiled);
      }
      if (stretched) {
        stretchSvgFilterElement(record.element, width, height, compiled.width, compiled.height);
      }
      filterId = record.id;
      const blurRadius = binding.resolved.blurRadius;
      const blurPrefix = blurRadius > 0 ? `blur(${Number(blurRadius.toFixed(2))}px) ` : '';
      const filterCss = `${blurPrefix}url(#${filterId})`;
      binding.filterKey = key;
      binding.filterId = filterId;
      binding.appliedFilterCss = filterCss;
      binding.appliedSignature = binding.resolved.signature;
      binding.compiledWidth = compiled.width;
      binding.compiledHeight = compiled.height;
      binding.lastWidth = width;
      binding.lastHeight = height;
      binding.stretched = stretched;

      if (el.style.backdropFilter !== filterCss) {
        el.style.backdropFilter = filterCss;
        el.style.setProperty('-webkit-backdrop-filter', filterCss);
      }
      if (el.style.backgroundColor !== 'transparent') {
        el.style.backgroundColor = 'transparent';
      }
      if (el.getAttribute('data-kgx-shader-filter') !== filterId) {
        el.setAttribute('data-kgx-shader-filter', filterId);
      }
      if (prevKey) this.releaseFilter(prevKey);
    } else if (filterId) {
      if (stretched && (binding.lastWidth !== width || binding.lastHeight !== height)) {
        const record = this.filters.get(key);
        if (record) {
          stretchSvgFilterElement(
            record.element,
            width,
            height,
            binding.lastWidth,
            binding.lastHeight,
          );
        }
      }
      binding.lastWidth = width;
      binding.lastHeight = height;
      binding.stretched = stretched;
    }
    if (stretched) this.scheduleSettle(el, binding);
  }

  private updateElement(
    el: HTMLElement,
    binding: ElementBinding,
    moving = false,
    measured?: { readonly width: number; readonly height: number },
  ): void {
    if (el.style.visibility === 'hidden') return;
    const width = measured ? measured.width : el.offsetWidth;
    const height = measured ? measured.height : el.offsetHeight;
    if (width < 2 || height < 2) return;

    const sameSignature = binding.appliedSignature === binding.resolved.signature;
    if (
      sameSignature &&
      binding.filterId !== null &&
      binding.lastWidth === width &&
      binding.lastHeight === height &&
      (!moving || binding.stretched) &&
      (moving || !binding.stretched)
    ) {
      return;
    }

    // While resizing smoothly (e.g. dock magnification), stretch the active dedicated filter in
    // place instead of reallocating SVG filters and triggering async <feImage> decodes per step.
    if (moving && sameSignature && binding.stretched && binding.filterKey && binding.filterId) {
      const ratioW = Math.max(width / binding.compiledWidth, binding.compiledWidth / width);
      const ratioH = Math.max(height / binding.compiledHeight, binding.compiledHeight / height);
      if (ratioW <= STRETCH_RATIO_LIMIT && ratioH <= STRETCH_RATIO_LIMIT) {
        const record = this.filters.get(binding.filterKey);
        if (
          record &&
          (record.refCount === 1 || (binding.lastWidth === width && binding.lastHeight === height))
        ) {
          if (binding.lastWidth !== width || binding.lastHeight !== height) {
            stretchSvgFilterElement(
              record.element,
              width,
              height,
              binding.lastWidth,
              binding.lastHeight,
            );
            binding.lastWidth = width;
            binding.lastHeight = height;
          }
          this.scheduleSettle(el, binding);
          return;
        }
      }
    }

    const dpr = this.doc.defaultView?.devicePixelRatio || 2;
    // To compile a filter takes milliseconds, which an element that grows has not in each frame.
    const [near, high] = moving
      ? binding.compiledWidth > 0 &&
        binding.compiledHeight > 0 &&
        sameSignature &&
        Math.max(width / binding.compiledWidth, binding.compiledWidth / width) <=
          STRETCH_RATIO_LIMIT &&
        Math.max(height / binding.compiledHeight, binding.compiledHeight / height) <=
          STRETCH_RATIO_LIMIT
        ? [binding.compiledWidth, binding.compiledHeight]
        : [coarseFilterSize(width), coarseFilterSize(height)]
      : [width, height];
    const stretched = moving && (near !== width || high !== height || binding.settle !== null);
    this.stopSettling(binding);
    const finish = (compiled: CompiledSvgBackdropFilter | null): void => {
      if (!compiled) {
        this.applyFallbackStyles(el, binding);
        return;
      }
      const key = stretched ? `${compiled.key}~${width}x${height}` : compiled.key;
      if (binding.filterKey === key) {
        this.applyFilterRecord(el, binding, key, compiled, width, height, stretched);
        return;
      }
      const gen = ++binding.generation;
      binding.pendingDecode = true;
      preloadSvgFilterImages(compiled, () => {
        if (this.bindings.get(el) !== binding || binding.generation !== gen) return;
        binding.pendingDecode = false;
        if (el.style.visibility === 'hidden') return;
        this.applyFilterRecord(el, binding, key, compiled, width, height, stretched);
      });
    };
    const cached = this.compiler.peekCached(binding.resolved, near, high, dpr);
    if (cached !== undefined) {
      this.compileQueue.cancel(el);
      finish(cached);
      return;
    }
    const gen = ++binding.generation;
    this.compileQueue.enqueue(el, () => {
      if (this.bindings.get(el) !== binding || binding.generation !== gen) return;
      if (!el.isConnected || el.style.visibility === 'hidden') return;
      finish(this.compiler.compile(binding.resolved, near, high, dpr));
    });
  }
}

const documentManagers = new WeakMap<Document, DomShaderBackdropManager>();

export function getDomShaderBackdropManager(doc: Document): DomShaderBackdropManager {
  let manager = documentManagers.get(doc);
  if (!manager) {
    manager = new DomShaderBackdropManager(doc);
    documentManagers.set(doc, manager);
  }
  return manager;
}

/**
 * Synchronously updates a shader-backed element's SVG backdrop filter when imperative
 * motion code mutates `width`, `height`, or `visibility` outside React renders.
 */
export function notifyDomShaderBackdrop(el: HTMLElement | null): void {
  if (!el) return;
  const manager = documentManagers.get(el.ownerDocument);
  manager?.refresh(el);
}

/**
 * React hook that compiles and binds any `ResolvedShaderBackdrop` (built-in `liquid-glass.wgsl`
 * or custom WGSL/GLSL backdrop shader) to a DOM element as a live SVG `<filter>` backdrop filter.
 */
export function useDomShaderBackdrop(
  ref: React.RefObject<HTMLElement | null>,
  resolved: ResolvedShaderBackdrop | undefined,
): void {
  const resolvedRef = React.useRef<ResolvedShaderBackdrop | undefined>(resolved);
  resolvedRef.current = resolved;

  const activeSignature = resolved?.signature;
  const activeSamples = resolved?.samplesBackdrop ?? false;
  const activeEnabled = resolved?.liquidGlass?.enabled !== false;

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const manager = getDomShaderBackdropManager(el.ownerDocument);
    const current = resolvedRef.current;
    if (!current || !activeSamples || !activeEnabled) {
      manager.detach(el, true);
      return undefined;
    }
    manager.attach(el, current);
    return undefined;
  }, [ref, activeSignature, activeSamples, activeEnabled]);

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el || !activeSignature || !activeSamples || !activeEnabled) return;
    documentManagers.get(el.ownerDocument)?.syncAppliedStyles(el);
  });

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (!el) return;
      documentManagers.get(el.ownerDocument)?.detach(el, false);
    };
  }, [ref]);
}
