/* SPDX-License-Identifier: Apache-2.0. */
import type { LucideIcon } from 'lucide-react';
import type { HostVectorCircle, HostVectorLine, HostVectorPath, HostVectorRect } from '@kgx/host';
import type { ExtractedIconGeometry, IconifyIconData, ResolvedIcon } from './types.js';

type LucideNodeTuple = readonly [string, Readonly<Record<string, unknown>>];

interface GroupStyle {
  readonly fill?: string;
  readonly fillRule?: 'nonzero' | 'evenodd';
  readonly clipRule?: 'nonzero' | 'evenodd';
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly strokeLinecap?: 'butt' | 'round' | 'square';
  readonly strokeLinejoin?: 'miter' | 'round' | 'bevel';
  readonly strokeMiterlimit?: number;
  readonly opacity?: number;
  readonly transform?: string;
}

function ellipseToPath(cx: number, cy: number, rx: number, ry: number): string {
  if (rx <= 0 || ry <= 0) return '';
  return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
}

function parseRule(val: string | undefined): 'nonzero' | 'evenodd' | undefined {
  return val === 'nonzero' || val === 'evenodd' ? val : undefined;
}

function parseFiniteNum(val: string | undefined): number | undefined {
  if (val === undefined) return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function combineTransforms(
  parent: string | undefined,
  child: string | undefined,
): string | undefined {
  if (parent && child) return `${parent} ${child}`;
  return child ?? parent;
}

function combineOpacity(parent: number | undefined, child: number | undefined): number | undefined {
  if (parent !== undefined && child !== undefined) return Number((parent * child).toFixed(4));
  return child ?? parent;
}

function polygonToPath(points: string, close: boolean): string {
  const nums = points
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  const parts: string[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    parts.push(`${i === 0 ? 'M' : 'L'}${nums[i]} ${nums[i + 1]}`);
  }
  if (close && parts.length > 0) parts.push('Z');
  return parts.join(' ');
}

function numAttr(attrs: Readonly<Record<string, unknown>>, key: string, fallback = 0): number {
  const raw = attrs[key];
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function parseSvgAttrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(raw)) !== null) {
    out[match[1]] = match[2] ?? match[3] ?? '';
  }
  return out;
}

function parseLinecap(val: string | undefined): 'butt' | 'round' | 'square' | undefined {
  return val === 'butt' || val === 'round' || val === 'square' ? val : undefined;
}

function parseLinejoin(val: string | undefined): 'miter' | 'round' | 'bevel' | undefined {
  return val === 'miter' || val === 'round' || val === 'bevel' ? val : undefined;
}

export function isIconifyIconData(value: unknown): value is IconifyIconData {
  return (
    typeof value === 'object' &&
    value !== null &&
    'body' in value &&
    typeof (value as { body: unknown }).body === 'string'
  );
}

/** Checks whether a value is a forwardRef vector icon component (e.g. LucideIcon). */
export function isIconComponent(value: unknown): value is LucideIcon {
  return (
    typeof value === 'object' &&
    value !== null &&
    'render' in value &&
    typeof Reflect.get(value, 'render') === 'function'
  );
}

export function extractIconifyGeometry(data: IconifyIconData): ExtractedIconGeometry {
  const paths: HostVectorPath[] = [];
  const circles: HostVectorCircle[] = [];
  const lines: HostVectorLine[] = [];
  const rects: HostVectorRect[] = [];
  const groupStack: GroupStyle[] = [{}];
  let filled = false;
  let stroked = false;
  let defaultStrokeWidth: number | undefined;

  const tagRe = /<(\/?)([a-zA-Z]+)((?:\s+[^<>]*?)?)(\/?)>/g;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(data.body)) !== null) {
    const closing = match[1] === '/';
    const tag = match[2].toLowerCase();
    const selfClosing = match[4] === '/';
    const attrs = parseSvgAttrs(match[3] ?? '');
    const parent = groupStack[groupStack.length - 1] ?? {};

    if (closing) {
      if (tag === 'g' && groupStack.length > 1) groupStack.pop();
      continue;
    }

    const fill = attrs.fill ?? parent.fill;
    const fillRule = parseRule(attrs['fill-rule']) ?? parent.fillRule;
    const clipRule = parseRule(attrs['clip-rule']) ?? parent.clipRule;
    const stroke = attrs.stroke ?? parent.stroke;
    const swRaw = attrs['stroke-width'];
    const sw = swRaw !== undefined ? Number(swRaw) : parent.strokeWidth;
    const strokeWidth = sw !== undefined && Number.isFinite(sw) ? sw : undefined;
    const strokeLinecap = parseLinecap(attrs['stroke-linecap']) ?? parent.strokeLinecap;
    const strokeLinejoin = parseLinejoin(attrs['stroke-linejoin']) ?? parent.strokeLinejoin;
    const strokeMiterlimit = parseFiniteNum(attrs['stroke-miterlimit']) ?? parent.strokeMiterlimit;
    const opacity = combineOpacity(
      parent.opacity,
      combineOpacity(parseFiniteNum(attrs.opacity), parseFiniteNum(attrs['fill-opacity'])),
    );
    const transform = combineTransforms(parent.transform, attrs.transform);

    if (tag === 'g') {
      if (!selfClosing) {
        groupStack.push({
          fill,
          fillRule,
          clipRule,
          stroke,
          strokeWidth,
          strokeLinecap,
          strokeLinejoin,
          strokeMiterlimit,
          opacity,
          transform,
        });
      }
      continue;
    }

    // Standard SVG defaults: unspecified fill is currentColor unless stroke is set; never invent stroke.
    const effFill = fill ?? (stroke ? 'none' : 'currentColor');
    const effStroke = stroke ?? 'none';
    if (effFill === 'none' && effStroke === 'none') continue;
    if (effFill !== 'none') filled = true;
    if (effStroke !== 'none') stroked = true;
    if (strokeWidth !== undefined && defaultStrokeWidth === undefined) {
      defaultStrokeWidth = strokeWidth;
    }

    if (tag === 'path' && attrs.d) {
      paths.push({
        d: attrs.d,
        fill: effFill,
        fillRule,
        clipRule,
        stroke: effStroke,
        strokeWidth,
        strokeLinecap,
        strokeLinejoin,
        strokeMiterlimit,
        opacity,
        transform,
      });
    } else if (tag === 'circle') {
      circles.push({
        cx: numAttr(attrs, 'cx'),
        cy: numAttr(attrs, 'cy'),
        r: numAttr(attrs, 'r'),
        fill: effFill,
        stroke: effStroke,
        strokeWidth,
        strokeLinecap,
        strokeLinejoin,
        opacity,
        transform,
      });
    } else if (tag === 'ellipse') {
      const d = ellipseToPath(
        numAttr(attrs, 'cx'),
        numAttr(attrs, 'cy'),
        numAttr(attrs, 'rx'),
        numAttr(attrs, 'ry'),
      );
      if (d) {
        paths.push({
          d,
          fill: effFill,
          fillRule,
          clipRule,
          stroke: effStroke,
          strokeWidth,
          strokeLinecap,
          strokeLinejoin,
          strokeMiterlimit,
          opacity,
          transform,
        });
      }
    } else if (tag === 'line') {
      lines.push({
        x1: numAttr(attrs, 'x1'),
        y1: numAttr(attrs, 'y1'),
        x2: numAttr(attrs, 'x2'),
        y2: numAttr(attrs, 'y2'),
        stroke: effStroke,
        strokeWidth,
        strokeLinecap,
        strokeLinejoin,
        opacity,
      });
    } else if (tag === 'rect') {
      rects.push({
        x: numAttr(attrs, 'x'),
        y: numAttr(attrs, 'y'),
        width: numAttr(attrs, 'width'),
        height: numAttr(attrs, 'height'),
        rx: attrs.rx !== undefined ? numAttr(attrs, 'rx') : undefined,
        ry: attrs.ry !== undefined ? numAttr(attrs, 'ry') : undefined,
        fill: effFill,
        stroke: effStroke,
        strokeWidth,
        strokeLinecap,
        strokeLinejoin,
        opacity,
        transform,
      });
    } else if ((tag === 'polyline' || tag === 'polygon') && attrs.points) {
      const d = polygonToPath(attrs.points, tag === 'polygon');
      if (d) {
        paths.push({
          d,
          fill: effFill,
          fillRule,
          clipRule,
          stroke: effStroke,
          strokeWidth,
          strokeLinecap,
          strokeLinejoin,
          strokeMiterlimit,
          opacity,
          transform,
        });
      }
    }
  }

  return {
    viewX: data.left ?? 0,
    viewY: data.top ?? 0,
    viewWidth: data.width ?? 24,
    viewHeight: data.height ?? 24,
    filled,
    stroked: stroked || !filled,
    defaultStrokeWidth,
    paths,
    circles,
    lines,
    rects,
  };
}

export function extractLucideGeometry(icon: LucideIcon): ExtractedIconGeometry {
  const paths: HostVectorPath[] = [];
  const circles: HostVectorCircle[] = [];
  const lines: HostVectorLine[] = [];
  const rects: HostVectorRect[] = [];
  const renderer = Reflect.get(icon, 'render');
  if (typeof renderer !== 'function') {
    return {
      viewX: 0,
      viewY: 0,
      viewWidth: 24,
      viewHeight: 24,
      filled: false,
      stroked: true,
      paths,
      circles,
      lines,
      rects,
    };
  }
  const rendered: unknown = renderer({ size: 24 }, null);
  const props =
    rendered && typeof rendered === 'object' ? Reflect.get(rendered, 'props') : undefined;
  const iconData = props && typeof props === 'object' ? Reflect.get(props, 'icon') : undefined;
  const node = iconData && typeof iconData === 'object' ? Reflect.get(iconData, 'node') : undefined;
  if (!Array.isArray(node)) {
    return {
      viewX: 0,
      viewY: 0,
      viewWidth: 24,
      viewHeight: 24,
      filled: false,
      stroked: true,
      paths,
      circles,
      lines,
      rects,
    };
  }

  for (const entry of node as readonly LucideNodeTuple[]) {
    const [tag, attrs] = entry;
    const explicitFill = typeof attrs.fill === 'string' ? attrs.fill : undefined;
    if (tag === 'path' && typeof attrs.d === 'string') {
      paths.push({ d: attrs.d, ...(explicitFill ? { fill: explicitFill } : {}) });
    } else if (tag === 'circle') {
      circles.push({
        cx: numAttr(attrs, 'cx'),
        cy: numAttr(attrs, 'cy'),
        r: numAttr(attrs, 'r'),
        ...(explicitFill ? { fill: explicitFill } : {}),
      });
    } else if (tag === 'ellipse') {
      const d = ellipseToPath(
        numAttr(attrs, 'cx'),
        numAttr(attrs, 'cy'),
        numAttr(attrs, 'rx'),
        numAttr(attrs, 'ry'),
      );
      if (d) paths.push({ d, ...(explicitFill ? { fill: explicitFill } : {}) });
    } else if (tag === 'line') {
      lines.push({
        x1: numAttr(attrs, 'x1'),
        y1: numAttr(attrs, 'y1'),
        x2: numAttr(attrs, 'x2'),
        y2: numAttr(attrs, 'y2'),
      });
    } else if (tag === 'rect') {
      rects.push({
        x: numAttr(attrs, 'x'),
        y: numAttr(attrs, 'y'),
        width: numAttr(attrs, 'width'),
        height: numAttr(attrs, 'height'),
        rx: attrs.rx !== undefined ? numAttr(attrs, 'rx') : undefined,
        ry: attrs.ry !== undefined ? numAttr(attrs, 'ry') : undefined,
        ...(explicitFill ? { fill: explicitFill } : {}),
      });
    } else if ((tag === 'polyline' || tag === 'polygon') && typeof attrs.points === 'string') {
      const d = polygonToPath(attrs.points, tag === 'polygon');
      if (d) paths.push({ d, ...(explicitFill ? { fill: explicitFill } : {}) });
    }
  }
  return {
    viewX: 0,
    viewY: 0,
    viewWidth: 24,
    viewHeight: 24,
    filled: false,
    stroked: true,
    paths,
    circles,
    lines,
    rects,
  };
}

export function extractResolvedIconGeometry(icon: ResolvedIcon): ExtractedIconGeometry {
  return isIconifyIconData(icon) ? extractIconifyGeometry(icon) : extractLucideGeometry(icon);
}

/**
 * Scales per-element stroke widths in an extracted stroked geometry when a pack or caller
 * customizes stroke thickness, leaving purely filled shapes untouched.
 */
export function scaleGeometryStrokeWidth(
  geom: ExtractedIconGeometry,
  targetStrokeWidth: number,
  baseStrokeWidth?: number,
): ExtractedIconGeometry {
  if (!geom.stroked || !Number.isFinite(targetStrokeWidth) || targetStrokeWidth <= 0) return geom;
  const viewScale = geom.viewWidth > 0 ? geom.viewWidth / 24 : 1;
  const baseline = geom.defaultStrokeWidth ?? (baseStrokeWidth ?? 2) * viewScale;
  const scaledTarget = targetStrokeWidth * viewScale;
  if (baseline <= 0 || Math.abs(scaledTarget - baseline) < 0.005) return geom;
  const ratio = scaledTarget / baseline;
  const scale = (stroke: string | undefined, sw: number | undefined): number | undefined => {
    if (stroke === 'none') return sw;
    const next = sw !== undefined ? sw * ratio : scaledTarget;
    return Number(next.toFixed(2));
  };
  return {
    ...geom,
    defaultStrokeWidth: Number(scaledTarget.toFixed(2)),
    paths: geom.paths.map((p) =>
      p.stroke && p.stroke !== 'none' ? { ...p, strokeWidth: scale(p.stroke, p.strokeWidth) } : p,
    ),
    circles: geom.circles.map((c) =>
      c.stroke && c.stroke !== 'none' ? { ...c, strokeWidth: scale(c.stroke, c.strokeWidth) } : c,
    ),
    lines: geom.lines.map((l) =>
      l.stroke !== 'none' ? { ...l, strokeWidth: scale(l.stroke, l.strokeWidth) } : l,
    ),
    rects: geom.rects.map((r) =>
      r.stroke && r.stroke !== 'none' ? { ...r, strokeWidth: scale(r.stroke, r.strokeWidth) } : r,
    ),
  };
}
