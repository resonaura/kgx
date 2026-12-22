/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { toSrgbCss } from '@kgx/host';
import {
  createDefaultCanvas2dState,
  escapeXml,
  fmt,
  parseFontPx,
  parseFontWeight,
  type Canvas2dDrawState,
  type CanvasGradientLike,
} from './svg-helpers.js';
import { conicWedges, IDENTITY, multiply, radialStops } from './paint.js';

export type { CanvasGradientLike } from './svg-helpers.js';

/** What the context needs to know about the canvas it belongs to. */
interface Surface {
  readonly width: number;
  readonly height: number;
}

/** Drawings can share a page, where a name of a paint has to be the only one. */
let nextId = 1;

/**
 * Vector-backed HTML5 Canvas 2D context for React Native.
 * Records standard 2D drawing commands and flushes them into crisp SVG markup rendered via `SvgXml`.
 */
export class ReactNativeCanvas2dContext {
  private readonly stack: Canvas2dDrawState[] = [];
  private state: Canvas2dDrawState = createDefaultCanvas2dState();
  private pathParts: string[] = [];
  private shapes: string[] = [];
  private defs: string[] = [];

  constructor(
    readonly canvas: Surface,
    private readonly onMutate: () => void,
  ) {}

  get fillStyle(): string | CanvasGradientLike {
    return this.state.fillStyle;
  }
  set fillStyle(v: string | CanvasGradientLike) {
    this.state.fillStyle = typeof v === 'string' ? toSrgbCss(v) : v;
  }

  get strokeStyle(): string | CanvasGradientLike {
    return this.state.strokeStyle;
  }
  set strokeStyle(v: string | CanvasGradientLike) {
    this.state.strokeStyle = typeof v === 'string' ? toSrgbCss(v) : v;
  }

  get lineWidth(): number {
    return this.state.lineWidth;
  }
  set lineWidth(v: number) {
    this.state.lineWidth = v;
  }

  get lineCap(): Canvas2dDrawState['lineCap'] {
    return this.state.lineCap;
  }
  set lineCap(v: Canvas2dDrawState['lineCap']) {
    this.state.lineCap = v;
  }

  get lineJoin(): Canvas2dDrawState['lineJoin'] {
    return this.state.lineJoin;
  }
  set lineJoin(v: Canvas2dDrawState['lineJoin']) {
    this.state.lineJoin = v;
  }

  get globalAlpha(): number {
    return this.state.globalAlpha;
  }
  set globalAlpha(v: number) {
    this.state.globalAlpha = Math.max(0, Math.min(1, v));
  }

  get font(): string {
    return this.state.font;
  }
  set font(v: string) {
    this.state.font = v;
  }

  get textAlign(): Canvas2dDrawState['textAlign'] {
    return this.state.textAlign;
  }
  set textAlign(v: Canvas2dDrawState['textAlign']) {
    this.state.textAlign = v;
  }

  get textBaseline(): Canvas2dDrawState['textBaseline'] {
    return this.state.textBaseline;
  }
  set textBaseline(v: Canvas2dDrawState['textBaseline']) {
    this.state.textBaseline = v;
  }

  save(): void {
    this.stack.push({ ...this.state, lineDash: [...this.state.lineDash] });
  }

  restore(): void {
    const prev = this.stack.pop();
    if (prev) this.state = prev;
  }

  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.state.matrix = multiply(this.state.matrix, [a, b, c, d, e, f]);
  }

  translate(x: number, y: number): void {
    this.transform(1, 0, 0, 1, x, y);
  }

  scale(x: number, y: number): void {
    this.transform(x, 0, 0, y, 0, 0);
  }

  rotate(radians: number): void {
    const [sin, cos] = [Math.sin(radians), Math.cos(radians)];
    this.transform(cos, sin, -sin, cos, 0, 0);
  }

  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.state.matrix = [a, b, c, d, e, f];
  }

  resetTransform(): void {
    this.state.matrix = IDENTITY;
  }

  getTransform(): Record<'a' | 'b' | 'c' | 'd' | 'e' | 'f', number> {
    const [a, b, c, d, e, f] = this.state.matrix;
    return { a, b, c, d, e, f };
  }

  setLineDash(segments: readonly number[]): void {
    this.state.lineDash = [...segments];
  }

  getLineDash(): number[] {
    return [...this.state.lineDash];
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradientLike {
    return this.gradient({ kind: 'linear', x0, y0, x1, y1 });
  }

  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CanvasGradientLike {
    return this.gradient({ kind: 'radial', x0, y0, r0, x1, y1, r1 });
  }

  createConicGradient(startAngle: number, x: number, y: number): CanvasGradientLike {
    return this.gradient({ kind: 'conic', x0: x, y0: y, x1: x, y1: y, startAngle });
  }

  private gradient(
    shape: Omit<CanvasGradientLike, 'id' | 'stops' | 'addColorStop'>,
  ): CanvasGradientLike {
    const stops: CanvasGradientLike['stops'] = [];
    return {
      ...shape,
      id: `kgx-rn-g-${nextId++}`,
      stops,
      addColorStop: (offset, color) => {
        stops.push({ offset: Math.max(0, Math.min(1, offset)), color: toSrgbCss(color) });
      },
    };
  }

  /** Forgets what was drawn when all of the canvas is cleared, in whatever units it is asked. */
  clearRect(x: number, y: number, w: number, h: number): void {
    const [a, b, c, d, e, f] = this.state.matrix;
    const { width, height } = this.canvas;
    // Half a pixel is lost to rounding when a size is not a whole number of points.
    const covers =
      b === 0 &&
      c === 0 &&
      a * x + e <= 0.5 &&
      d * y + f <= 0.5 &&
      a * (x + w) + e >= width - 1 &&
      d * (y + h) + f >= height - 1;
    if (covers) {
      this.shapes = [];
      this.defs = [];
    }
    this.onMutate();
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    const { fillStyle } = this.state;
    if (typeof fillStyle !== 'string' && fillStyle.kind === 'conic') {
      const outline = `M${fmt(x)} ${fmt(y)}h${fmt(w)}v${fmt(h)}h${fmt(-w)}Z`;
      this.fillConic(fillStyle, outline, [
        [x, y],
        [x + w, y],
        [x, y + h],
        [x + w, y + h],
      ]);
      return;
    }
    const paint = this.resolvePaint(this.state.fillStyle);
    this.shapes.push(
      `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" fill="${paint}"${this.commonAttrs()} />`,
    );
    this.onMutate();
  }

  strokeRect(x: number, y: number, w: number, h: number): void {
    const paint = this.resolvePaint(this.state.strokeStyle);
    this.shapes.push(
      `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" fill="none" stroke="${paint}"${this.strokeAttrs()}${this.commonAttrs()} />`,
    );
    this.onMutate();
  }

  beginPath(): void {
    this.pathParts = [];
  }

  closePath(): void {
    this.pathParts.push('Z');
  }

  moveTo(x: number, y: number): void {
    this.pathParts.push(`M${fmt(x)} ${fmt(y)}`);
  }

  lineTo(x: number, y: number): void {
    this.pathParts.push(`L${fmt(x)} ${fmt(y)}`);
  }

  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void {
    this.pathParts.push(`Q${fmt(cpx)} ${fmt(cpy)} ${fmt(x)} ${fmt(y)}`);
  }

  bezierCurveTo(
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ): void {
    this.pathParts.push(`C${fmt(cp1x)} ${fmt(cp1y)} ${fmt(cp2x)} ${fmt(cp2y)} ${fmt(x)} ${fmt(y)}`);
  }

  rect(x: number, y: number, w: number, h: number): void {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }

  roundRect(x: number, y: number, w: number, h: number, radii = 0): void {
    const r = Math.max(0, Math.min(radii, Math.abs(w) / 2, Math.abs(h) / 2));
    if (r <= 0) {
      this.rect(x, y, w, h);
      return;
    }
    this.moveTo(x + r, y);
    this.lineTo(x + w - r, y);
    this.quadraticCurveTo(x + w, y, x + w, y + r);
    this.lineTo(x + w, y + h - r);
    this.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    this.lineTo(x + r, y + h);
    this.quadraticCurveTo(x, y + h, x, y + h - r);
    this.lineTo(x, y + r);
    this.quadraticCurveTo(x, y, x + r, y);
    this.closePath();
  }

  arc(cx: number, cy: number, r: number, startAngle: number, endAngle: number, ccw = false): void {
    const sweep = ccw ? startAngle - endAngle : endAngle - startAngle;
    if (Math.abs(sweep) >= Math.PI * 2 - 1e-4) {
      this.pathParts.push(
        `M${fmt(cx - r)} ${fmt(cy)} A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)} A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)}`,
      );
      return;
    }
    const sx = cx + Math.cos(startAngle) * r;
    const sy = cy + Math.sin(startAngle) * r;
    const ex = cx + Math.cos(endAngle) * r;
    const ey = cy + Math.sin(endAngle) * r;
    const largeArc = Math.abs(sweep) > Math.PI ? 1 : 0;
    const sweepFlag = ccw ? 0 : 1;
    const cmd = this.pathParts.length === 0 ? 'M' : 'L';
    this.pathParts.push(
      `${cmd}${fmt(sx)} ${fmt(sy)} A${fmt(r)} ${fmt(r)} 0 ${largeArc} ${sweepFlag} ${fmt(ex)} ${fmt(ey)}`,
    );
  }

  ellipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
    ccw = false,
  ): void {
    const turn = (rotation * 180) / Math.PI;
    const at = (angle: number): string => {
      const [x, y] = [Math.cos(angle) * rx, Math.sin(angle) * ry];
      const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
      return `${fmt(cx + x * cos - y * sin)} ${fmt(cy + x * sin + y * cos)}`;
    };
    const full = Math.abs(endAngle - startAngle) >= Math.PI * 2 - 1e-4;
    // An arc cannot end where it began, so a whole ellipse is two halves.
    const stops = full ? [startAngle, startAngle + Math.PI, startAngle] : [startAngle, endAngle];
    const large = !full && Math.abs(endAngle - startAngle) > Math.PI ? 1 : 0;
    const arcs = stops
      .slice(1)
      .map((angle) => `A${fmt(rx)} ${fmt(ry)} ${fmt(turn)} ${large} ${ccw ? 0 : 1} ${at(angle)}`);
    this.pathParts.push(`${this.pathParts.length === 0 ? 'M' : 'L'}${at(startAngle)}`, ...arcs);
  }

  /** What is drawn from now on shows only inside the current path, until `restore`. */
  clip(): void {
    const id = `kgx-rn-c-${nextId++}`;
    const outer = this.state.clip ? ` clip-path="url(#${this.state.clip})"` : '';
    this.defs.push(
      `<clipPath id="${id}"${outer}><path d="${this.pathParts.join(' ')}"${this.transformAttr()} /></clipPath>`,
    );
    this.state.clip = id;
  }

  /** SVG has no gradient around a point, so thin wedges of one colour each stand in for it. */
  private fillConic(
    style: CanvasGradientLike,
    outline: string,
    corners: readonly (readonly [number, number])[],
  ): void {
    const reach = Math.max(...corners.map(([x, y]) => Math.hypot(x - style.x0, y - style.y0)));
    const id = `kgx-rn-c-${nextId++}`;
    this.defs.push(`<clipPath id="${id}"><path d="${outline}" /></clipPath>`);
    this.shapes.push(
      `<g${this.commonAttrs()}><g clip-path="url(#${id})">${conicWedges(style, reach)}</g></g>`,
    );
    this.onMutate();
  }

  fill(): void {
    if (this.pathParts.length === 0) return;
    const paint = this.resolvePaint(this.state.fillStyle);
    this.shapes.push(
      `<path d="${this.pathParts.join(' ')}" fill="${paint}"${this.commonAttrs()} />`,
    );
    this.onMutate();
  }

  stroke(): void {
    if (this.pathParts.length === 0) return;
    const paint = this.resolvePaint(this.state.strokeStyle);
    this.shapes.push(
      `<path d="${this.pathParts.join(' ')}" fill="none" stroke="${paint}"${this.strokeAttrs()}${this.commonAttrs()} />`,
    );
    this.onMutate();
  }

  fillText(text: string, x: number, y: number): void {
    const paint = this.resolvePaint(this.state.fillStyle);
    const size = parseFontPx(this.state.font);
    const weight = parseFontWeight(this.state.font);
    const anchor =
      this.state.textAlign === 'center'
        ? 'middle'
        : this.state.textAlign === 'right' || this.state.textAlign === 'end'
          ? 'end'
          : 'start';
    const dy =
      this.state.textBaseline === 'top' || this.state.textBaseline === 'hanging'
        ? size * 0.82
        : this.state.textBaseline === 'middle'
          ? size * 0.35
          : 0;
    this.shapes.push(
      `<text x="${fmt(x)}" y="${fmt(y + dy)}" fill="${paint}" font-size="${fmt(size)}"${weight ? ` font-weight="${weight}"` : ''} text-anchor="${anchor}"${this.commonAttrs()}>${escapeXml(text)}</text>`,
    );
    this.onMutate();
  }

  strokeText(text: string, x: number, y: number): void {
    const paint = this.resolvePaint(this.state.strokeStyle);
    const size = parseFontPx(this.state.font);
    this.shapes.push(
      `<text x="${fmt(x)}" y="${fmt(y)}" fill="none" stroke="${paint}" font-size="${fmt(size)}"${this.strokeAttrs()}${this.commonAttrs()}>${escapeXml(text)}</text>`,
    );
    this.onMutate();
  }

  measureText(text: string): { readonly width: number } {
    return { width: text.length * parseFontPx(this.state.font) * 0.56 };
  }

  toSvgMarkup(): string {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const defsBlock = this.defs.length > 0 ? `<defs>${this.defs.join('')}</defs>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt(w)} ${fmt(h)}" width="100%" height="100%">${defsBlock}${this.shapes.join('')}</svg>`;
  }

  private resolvePaint(style: string | CanvasGradientLike): string {
    if (typeof style === 'string') return escapeXml(style);
    const stops = style.kind === 'radial' ? radialStops(style) : style.stops;
    const stopsXml = stops
      .map((s) => `<stop offset="${fmt(s.offset * 100)}%" stop-color="${escapeXml(s.color)}" />`)
      .join('');
    this.defs.push(
      style.kind === 'radial'
        ? `<radialGradient id="${style.id}" gradientUnits="userSpaceOnUse" cx="${fmt(style.x1)}" cy="${fmt(style.y1)}" r="${fmt(style.r1 ?? 0)}" fx="${fmt(style.x0)}" fy="${fmt(style.y0)}">${stopsXml}</radialGradient>`
        : `<linearGradient id="${style.id}" gradientUnits="userSpaceOnUse" x1="${fmt(style.x0)}" y1="${fmt(style.y0)}" x2="${fmt(style.x1)}" y2="${fmt(style.y1)}">${stopsXml}</linearGradient>`,
    );
    return `url(#${style.id})`;
  }

  private strokeAttrs(): string {
    const dash =
      this.state.lineDash.length > 0
        ? ` stroke-dasharray="${this.state.lineDash.map(fmt).join(' ')}"`
        : '';
    return ` stroke-width="${fmt(this.state.lineWidth)}" stroke-linecap="${this.state.lineCap}" stroke-linejoin="${this.state.lineJoin}"${dash}`;
  }

  private commonAttrs(): string {
    const alpha = this.state.globalAlpha < 1 ? ` opacity="${fmt(this.state.globalAlpha)}"` : '';
    const clip = this.state.clip ? ` clip-path="url(#${this.state.clip})"` : '';
    return `${alpha}${clip}${this.transformAttr()}`;
  }

  private transformAttr(): string {
    const { matrix } = this.state;
    return matrix.every((value, index) => value === IDENTITY[index])
      ? ''
      : ` transform="matrix(${matrix.map((value) => Number(value.toFixed(4))).join(' ')})"`;
  }
}
