/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

let cachedSvgBackdropSupport: boolean | null = null;

/**
 * Returns true when the current runtime supports SVG `url(#...)` inside CSS `backdrop-filter`
 * (Chromium / Electron). Returns false in SSR, Safari/WebKit, and Firefox/Gecko so those
 * browsers preserve their clean CSS `blur() saturate()` fallback instead of dropping the rule.
 */
export function supportsSvgBackdropFilter(): boolean {
  if (cachedSvgBackdropSupport !== null) return cachedSvgBackdropSupport;
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isChromiumOrElectron = 'chrome' in window || /Chrom(?:e|ium)|Electron/i.test(ua);
  const cssOk =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    (CSS.supports('backdrop-filter', 'url(#haus)') ||
      CSS.supports('-webkit-backdrop-filter', 'url(#haus)'));
  cachedSvgBackdropSupport = isChromiumOrElectron && cssOk;
  return cachedSvgBackdropSupport;
}
const DISP_CENTER_BIAS_MATRIX = '1 0 0 0 -0.0019607843 0 1 0 0 -0.0019607843 0 0 1 0 0 0 0 0 1 0';
const CHANNEL_R_MATRIX = '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0';
const CHANNEL_G_MATRIX = '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0';
const CHANNEL_B_MATRIX = '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0';

export interface UniformOverlaySpec {
  readonly rgb: string;
  readonly opacity: number;
}

export interface CompiledSvgBackdropFilter {
  readonly key: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly dispGUrl?: string;
  readonly dispRUrl?: string;
  readonly dispBUrl?: string;
  readonly colorMatrix?: string;
  readonly uniformOverlay?: UniformOverlaySpec;
  readonly overlayUrl?: string;
  readonly additiveUrl?: string;
}

export interface SvgPrimitiveDescriptor {
  readonly tag:
    'feImage' | 'feColorMatrix' | 'feDisplacementMap' | 'feBlend' | 'feFlood' | 'feComposite';
  readonly attrs: Readonly<Record<string, string>>;
}

/** Builds the declarative SVG `<filter>` primitive chain for a compiled backdrop shader. */
export function buildSvgFilterPrimitives(
  spec: CompiledSvgBackdropFilter,
): readonly SvgPrimitiveDescriptor[] {
  const W = String(spec.width);
  const H = String(spec.height);
  const nodes: SvgPrimitiveDescriptor[] = [];
  let current = 'SourceGraphic';

  if (spec.dispGUrl && spec.scale > 0) {
    const scaleStr = String(spec.scale);
    if (spec.dispRUrl && spec.dispBUrl) {
      const channels: ReadonlyArray<readonly [string, string, string]> = [
        ['R', spec.dispRUrl, CHANNEL_R_MATRIX],
        ['G', spec.dispGUrl, CHANNEL_G_MATRIX],
        ['B', spec.dispBUrl, CHANNEL_B_MATRIX],
      ];
      for (const [ch, href, matrix] of channels) {
        nodes.push(
          {
            tag: 'feImage',
            attrs: {
              href,
              x: '0',
              y: '0',
              width: W,
              height: H,
              preserveAspectRatio: 'none',
              result: `raw${ch}`,
            },
          },
          {
            tag: 'feColorMatrix',
            attrs: {
              in: `raw${ch}`,
              type: 'matrix',
              values: DISP_CENTER_BIAS_MATRIX,
              result: `map${ch}`,
            },
          },
          {
            tag: 'feDisplacementMap',
            attrs: {
              in: 'SourceGraphic',
              in2: `map${ch}`,
              scale: scaleStr,
              xChannelSelector: 'R',
              yChannelSelector: 'G',
              result: `d${ch}`,
            },
          },
          {
            tag: 'feColorMatrix',
            attrs: { in: `d${ch}`, type: 'matrix', values: matrix, result: `c${ch}` },
          },
        );
      }
      nodes.push(
        { tag: 'feBlend', attrs: { in: 'cR', in2: 'cG', mode: 'screen', result: 'rg' } },
        { tag: 'feBlend', attrs: { in: 'rg', in2: 'cB', mode: 'screen', result: 'dispOut' } },
      );
    } else {
      nodes.push(
        {
          tag: 'feImage',
          attrs: {
            href: spec.dispGUrl,
            x: '0',
            y: '0',
            width: W,
            height: H,
            preserveAspectRatio: 'none',
            result: 'rawG',
          },
        },
        {
          tag: 'feColorMatrix',
          attrs: {
            in: 'rawG',
            type: 'matrix',
            values: DISP_CENTER_BIAS_MATRIX,
            result: 'mapG',
          },
        },
        {
          tag: 'feDisplacementMap',
          attrs: {
            in: 'SourceGraphic',
            in2: 'mapG',
            scale: scaleStr,
            xChannelSelector: 'R',
            yChannelSelector: 'G',
            result: 'dispOut',
          },
        },
      );
    }
    current = 'dispOut';
  }

  if (spec.colorMatrix) {
    nodes.push({
      tag: 'feColorMatrix',
      attrs: { in: current, type: 'matrix', values: spec.colorMatrix, result: 'matOut' },
    });
    current = 'matOut';
  }

  if (spec.overlayUrl) {
    nodes.push(
      {
        tag: 'feImage',
        attrs: {
          href: spec.overlayUrl,
          x: '0',
          y: '0',
          width: W,
          height: H,
          preserveAspectRatio: 'none',
          result: 'ovImg',
        },
      },
      {
        tag: 'feComposite',
        attrs: { in: 'ovImg', in2: current, operator: 'over', result: 'ovOut' },
      },
    );
    current = 'ovOut';
  } else if (spec.uniformOverlay) {
    nodes.push(
      {
        tag: 'feFlood',
        attrs: {
          'flood-color': spec.uniformOverlay.rgb,
          'flood-opacity': String(spec.uniformOverlay.opacity),
          x: '0',
          y: '0',
          width: W,
          height: H,
          result: 'ovFlood',
        },
      },
      {
        tag: 'feComposite',
        attrs: { in: 'ovFlood', in2: current, operator: 'over', result: 'ovOut' },
      },
    );
    current = 'ovOut';
  }

  if (spec.additiveUrl) {
    nodes.push(
      {
        tag: 'feImage',
        attrs: {
          href: spec.additiveUrl,
          x: '0',
          y: '0',
          width: W,
          height: H,
          preserveAspectRatio: 'none',
          result: 'addImg',
        },
      },
      {
        tag: 'feComposite',
        attrs: {
          in: current,
          in2: 'addImg',
          operator: 'arithmetic',
          k1: '0',
          k2: '1',
          k3: '1',
          k4: '0',
          result: 'addOut',
        },
      },
    );
  }

  return nodes;
}

/**
 * The size to compile a filter for while its element changes its size: the same for sizes that are
 * near to each other. Stretched to the true size it is off by a thirtieth at most.
 */
export function coarseFilterSize(size: number): number {
  const step = 2 ** Math.floor(Math.log2(Math.max(1, size / 16)));
  return Math.max(2, Math.round(size / step) * step);
}

/** Fits a filter that was compiled for a near size to an element, mutating only changed axes. */
export function stretchSvgFilterElement(
  filterEl: SVGFilterElement,
  width: number,
  height: number,
  prevWidth?: number,
  prevHeight?: number,
): void {
  const updateW = prevWidth === undefined || prevWidth !== width;
  const updateH = prevHeight === undefined || prevHeight !== height;
  if (!updateW && !updateH) return;
  const wStr = updateW ? String(width) : '';
  const hStr = updateH ? String(height) : '';
  if (filterEl.hasAttribute('width')) {
    if (updateW) filterEl.setAttribute('width', wStr);
    if (updateH) filterEl.setAttribute('height', hStr);
  }
  const { children } = filterEl;
  for (let i = 0; i < children.length; i += 1) {
    const el = children[i]!;
    if (!el.hasAttribute('width')) continue;
    if (updateW) el.setAttribute('width', wStr);
    if (updateH) el.setAttribute('height', hStr);
  }
}

/** Populates a live SVG `<filter>` DOM node from a compiled backdrop shader spec. */
export function populateSvgFilterElement(
  doc: Document,
  filterEl: SVGFilterElement,
  filterId: string,
  spec: CompiledSvgBackdropFilter,
): void {
  filterEl.setAttribute('id', filterId);
  filterEl.setAttribute('filterUnits', 'userSpaceOnUse');
  filterEl.setAttribute('primitiveUnits', 'userSpaceOnUse');
  filterEl.setAttribute('x', '0');
  filterEl.setAttribute('y', '0');
  filterEl.setAttribute('width', String(spec.width));
  filterEl.setAttribute('height', String(spec.height));
  filterEl.setAttribute('color-interpolation-filters', 'sRGB');
  filterEl.replaceChildren();

  for (const prim of buildSvgFilterPrimitives(spec)) {
    const el = doc.createElementNS(SVG_NS, prim.tag);
    for (const [k, v] of Object.entries(prim.attrs)) {
      el.setAttribute(k, v);
    }
    filterEl.appendChild(el);
  }
}

const MAX_DECODED_IMAGE_URLS = 512;
const decodedImageUrls = new Set<string>();

/** Pre-decodes `<feImage>` data URLs so swapping `backdrop-filter: url(#...)` never flashes blank. */
export function preloadSvgFilterImages(spec: CompiledSvgBackdropFilter, onReady: () => void): void {
  const urls = [
    spec.dispGUrl,
    spec.dispRUrl,
    spec.dispBUrl,
    spec.overlayUrl,
    spec.additiveUrl,
  ].filter(
    (url): url is string => url !== undefined && url.length > 0 && !decodedImageUrls.has(url),
  );
  if (urls.length === 0 || typeof Image === 'undefined') {
    onReady();
    return;
  }
  let remaining = urls.length;
  let settled = false;
  const finish = (url: string): void => {
    if (decodedImageUrls.size >= MAX_DECODED_IMAGE_URLS) {
      const oldest = decodedImageUrls.values().next().value;
      if (oldest !== undefined) decodedImageUrls.delete(oldest);
    }
    decodedImageUrls.add(url);
    remaining -= 1;
    if (remaining === 0 && !settled) {
      settled = true;
      onReady();
    }
  };
  for (const url of urls) {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    if (img.complete && img.naturalWidth > 0) finish(url);
    else if (typeof img.decode === 'function')
      img.decode().then(
        () => finish(url),
        () => finish(url),
      );
    else {
      img.onload = () => finish(url);
      img.onerror = () => finish(url);
    }
  }
}
