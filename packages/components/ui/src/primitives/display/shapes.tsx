/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type ColorValue,
  type CornerRadius,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, VectorGraphic } from '../elements.js';
import { Canvas } from '../collection/list-outline.js';
import { useSay } from '../provider/language.js';

export interface ShapeProps {
  readonly fill?: ColorValue | SemanticColorToken;
  readonly stroke?: ColorValue | SemanticColorToken;
  readonly strokeWidth?: number;
  readonly width?: number;
  readonly height?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function resolveColorInput(c: ColorValue | SemanticColorToken | undefined): ColorValue | undefined {
  if (c === undefined) return undefined;
  return typeof c === 'string' ? colorToken(c) : c;
}

function renderShapeSurface(
  kind: string,
  shapeCorners: CornerRadius,
  {
    fill = 'accent',
    stroke,
    strokeWidth = 1.5,
    width = 80,
    height = 48,
    className,
    style,
    children,
  }: ShapeProps,
): React.ReactElement {
  const fillVal = resolveColorInput(fill);
  const strokeVal = resolveColorInput(stroke);
  return (
    <Box
      className={className}
      dataKind={kind}
      style={composeStyles(
        {
          layout: { width: px(width), height: px(height), flexShrink: 0 },
          corners: shapeCorners,
          material: new SolidMaterial(fillVal ?? transparentColor),
          ...(strokeVal
            ? { border: { width: strokeWidth, style: 'solid', color: strokeVal } }
            : {}),
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

/** Sharp-cornered rectangular shape surface. */
export function Rectangle(props: ShapeProps): React.ReactElement {
  return renderShapeSurface('shape-rectangle', corners(0, 'round'), props);
}

/** Rounded rectangle shape supporting circular or continuous superellipse corners. */
export function RoundedRectangle({
  cornerRadius = 12,
  cornerStyle = 'continuous',
  ...props
}: ShapeProps & {
  readonly cornerRadius?: number;
  readonly cornerStyle?: 'circular' | 'continuous';
}): React.ReactElement {
  return renderShapeSurface(
    'shape-rounded-rectangle',
    corners(cornerRadius, cornerStyle === 'continuous' ? 'superellipse' : 'round'),
    props,
  );
}

/** Rectangle shape with independent per-corner radii. */
export function UnevenRoundedRectangle({
  topLeadingRadius = 16,
  topTrailingRadius = 4,
  bottomTrailingRadius = 16,
  bottomLeadingRadius = 4,
  cornerStyle = 'continuous',
  ...props
}: ShapeProps & {
  readonly topLeadingRadius?: number;
  readonly topTrailingRadius?: number;
  readonly bottomTrailingRadius?: number;
  readonly bottomLeadingRadius?: number;
  readonly cornerStyle?: 'circular' | 'continuous';
}): React.ReactElement {
  return renderShapeSurface(
    'shape-uneven-rounded-rectangle',
    {
      topLeft: topLeadingRadius,
      topRight: topTrailingRadius,
      bottomRight: bottomTrailingRadius,
      bottomLeft: bottomLeadingRadius,
      shape: cornerStyle === 'continuous' ? 'superellipse' : 'round',
    },
    props,
  );
}

/** Circular shape constrained to equal width and height. */
export function Circle({
  size = 48,
  width,
  height,
  ...props
}: ShapeProps & { readonly size?: number }): React.ReactElement {
  const side = width ?? height ?? size;
  return renderShapeSurface('shape-circle', corners(9999, 'round'), {
    ...props,
    width: side,
    height: side,
  });
}

/** Pill-shaped capsule with fully rounded ends. */
export function Capsule(props: ShapeProps): React.ReactElement {
  return renderShapeSurface('shape-capsule', corners(9999, 'round'), {
    width: 112,
    height: 40,
    ...props,
  });
}

/** Vector ellipse conforming to its width and height frame. */
export function Ellipse({
  fill = 'accent',
  stroke,
  strokeWidth = 0,
  width = 110,
  height = 56,
  className,
  style,
}: ShapeProps): React.ReactElement {
  const ctx = useKgxUi();
  const fillCss = resolveColorToCss(resolveColorInput(fill) ?? colorToken('accent'), ctx.theme);
  const strokeCss = stroke ? resolveColorToCss(resolveColorInput(stroke)!, ctx.theme) : undefined;
  const cx = width / 2;
  const cy = height / 2;
  const rx = Math.max(1, width / 2 - strokeWidth);
  const ry = Math.max(1, height / 2 - strokeWidth);
  const ellipsePath = `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
  return (
    <VectorGraphic
      width={width}
      height={height}
      viewWidth={width}
      viewHeight={height}
      preserveColors
      className={className}
      style={style}
      paths={[
        {
          d: ellipsePath,
          fill: fillCss,
          ...(strokeCss ? { stroke: strokeCss, strokeWidth } : {}),
        },
      ]}
    />
  );
}

/** Custom SVG path shape rendered through the renderer-neutral `VectorGraphic` primitive. */
export function Path({
  d,
  viewWidth = 100,
  viewHeight = 100,
  fill = 'none',
  stroke = 'accent',
  strokeWidth = 2,
  width = 100,
  height = 100,
  className,
  style,
}: {
  readonly d: string;
  readonly viewWidth?: number;
  readonly viewHeight?: number;
  readonly fill?: ColorValue | SemanticColorToken | 'none';
  readonly stroke?: ColorValue | SemanticColorToken | 'none';
  readonly strokeWidth?: number;
  readonly width?: number;
  readonly height?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = useKgxUi();
  const fillCss =
    fill === 'none'
      ? 'none'
      : resolveColorToCss(resolveColorInput(fill) ?? colorToken('accent'), ctx.theme);
  const strokeCss =
    stroke === 'none'
      ? undefined
      : resolveColorToCss(resolveColorInput(stroke) ?? colorToken('accent'), ctx.theme);
  return (
    <VectorGraphic
      width={width}
      height={height}
      viewWidth={viewWidth}
      viewHeight={viewHeight}
      preserveColors
      className={className}
      style={style}
      paths={[
        {
          d,
          fill: fillCss,
          ...(strokeCss
            ? { stroke: strokeCss, strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round' }
            : {}),
        },
      ]}
    />
  );
}

export interface GradientStopInput {
  readonly color: ColorValue | SemanticColorToken;
  readonly location?: number;
}

export interface GradientViewProps {
  readonly colors?: readonly (ColorValue | SemanticColorToken)[];
  readonly stops?: readonly GradientStopInput[];
  readonly width?: number;
  readonly height?: number;
  readonly cornerRadius?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

function normalizedStops(
  props: GradientViewProps,
): readonly { readonly offset: number; readonly color: ColorValue }[] {
  if (props.stops && props.stops.length > 0) {
    return props.stops.map((s, idx, arr) => ({
      offset: s.location ?? (arr.length > 1 ? idx / (arr.length - 1) : 0),
      color: resolveColorInput(s.color) ?? colorToken('accent'),
    }));
  }
  const list =
    props.colors && props.colors.length > 0 ? props.colors : (['accent', 'info'] as const);
  return list.map((c, idx, arr) => ({
    offset: arr.length > 1 ? idx / (arr.length - 1) : 0,
    color: resolveColorInput(c) ?? colorToken('accent'),
  }));
}

/** Linear color gradient surface backed directly by KGX `GradientMaterial`. */
export function LinearGradient({
  angleDeg = 135,
  width,
  height = 84,
  cornerRadius = 12,
  className,
  style,
  ...rest
}: GradientViewProps & { readonly angleDeg?: number }): React.ReactElement {
  const stops = normalizedStops(rest);
  return (
    <Box
      className={className}
      dataKind="linear-gradient"
      style={composeStyles(
        {
          layout: { width: width !== undefined ? px(width) : pct(100), height: px(height) },
          corners: corners(cornerRadius, 'round'),
          material: new GradientMaterial(stops, angleDeg),
        },
        style,
      )}
    />
  );
}

/** Radial gradient surface rendered smoothly across DOM, Native, and WASM via `CanvasSurface`. */
export function RadialGradient({
  centerX = 0.5,
  centerY = 0.5,
  width = 180,
  height = 96,
  cornerRadius = 12,
  className,
  style,
  ...rest
}: GradientViewProps & {
  readonly centerX?: number;
  readonly centerY?: number;
}): React.ReactElement {
  const t = useSay();
  const ctx = useKgxUi();
  const stops = normalizedStops(rest).map((s) => ({
    offset: s.offset,
    css: resolveColorToCss(s.color, ctx.theme),
  }));
  return (
    <Box
      className={className}
      dataKind="radial-gradient"
      style={composeStyles(
        {
          layout: { width: px(width), height: px(height), overflow: 'hidden' },
          corners: corners(cornerRadius, 'round'),
        },
        style,
      )}
    >
      <Canvas
        width={width}
        height={height}
        aria-label={t('Radial gradient')}
        onDraw={(c2d, size) => {
          const cx = size.width * centerX;
          const cy = size.height * centerY;
          const grad = c2d.createRadialGradient(
            cx,
            cy,
            0,
            cx,
            cy,
            Math.hypot(size.width, size.height) * 0.65,
          );
          for (const s of stops) grad.addColorStop(Math.max(0, Math.min(1, s.offset)), s.css);
          c2d.fillStyle = grad;
          c2d.fillRect(0, 0, size.width, size.height);
        }}
      />
    </Box>
  );
}

/** Conic/angular gradient sweeping colors smoothly around a center anchor. */
export function AngularGradient({
  startAngleDeg = 0,
  width = 180,
  height = 96,
  cornerRadius = 12,
  className,
  style,
  ...rest
}: GradientViewProps & { readonly startAngleDeg?: number }): React.ReactElement {
  const t = useSay();
  const ctx = useKgxUi();
  const stops = normalizedStops(rest).map((s) => ({
    offset: s.offset,
    css: resolveColorToCss(s.color, ctx.theme),
  }));
  return (
    <Box
      className={className}
      dataKind="angular-gradient"
      style={composeStyles(
        {
          layout: { width: px(width), height: px(height), overflow: 'hidden' },
          corners: corners(cornerRadius, 'round'),
        },
        style,
      )}
    >
      <Canvas
        width={width}
        height={height}
        aria-label={t('Angular gradient')}
        onDraw={(c2d, size) => {
          const cx = size.width / 2;
          const cy = size.height / 2;
          const hasConic = typeof c2d.createConicGradient === 'function';
          if (hasConic) {
            const grad = c2d.createConicGradient((startAngleDeg * Math.PI) / 180, cx, cy);
            for (const s of stops) grad.addColorStop(Math.max(0, Math.min(1, s.offset)), s.css);
            c2d.fillStyle = grad;
          } else {
            const grad = c2d.createLinearGradient(0, 0, size.width, size.height);
            for (const s of stops) grad.addColorStop(Math.max(0, Math.min(1, s.offset)), s.css);
            c2d.fillStyle = grad;
          }
          c2d.fillRect(0, 0, size.width, size.height);
        }}
      />
    </Box>
  );
}

/** 2D grid color mesh gradient rendered through `CanvasSurface`. */
export function MeshGradient({
  columns = 2,
  rows = 2,
  colors = ['accent', 'info', 'success', 'warning'],
  width = 220,
  height = 110,
  cornerRadius = 12,
  className,
  style,
}: {
  readonly columns?: number;
  readonly rows?: number;
  readonly colors?: readonly (ColorValue | SemanticColorToken)[];
  readonly width?: number;
  readonly height?: number;
  readonly cornerRadius?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const ctx = useKgxUi();
  const cssColors = colors.map((c) =>
    resolveColorToCss(resolveColorInput(c) ?? colorToken('accent'), ctx.theme),
  );
  return (
    <Box
      className={className}
      dataKind="mesh-gradient"
      style={composeStyles(
        {
          layout: { width: px(width), height: px(height), overflow: 'hidden' },
          corners: corners(cornerRadius, 'round'),
        },
        style,
      )}
    >
      <Canvas
        width={width}
        height={height}
        aria-label={t('Mesh gradient')}
        onDraw={(c2d, size) => {
          c2d.fillStyle = cssColors[0] ?? '#3b82f6';
          c2d.fillRect(0, 0, size.width, size.height);
          const cols = Math.max(2, columns);
          const rws = Math.max(2, rows);
          for (let r = 0; r < rws; r++) {
            for (let c = 0; c < cols; c++) {
              const idx = (r * cols + c) % Math.max(1, cssColors.length);
              const pxX = (c / (cols - 1)) * size.width;
              const pxY = (r / (rws - 1)) * size.height;
              const rad = Math.hypot(size.width / (cols - 1), size.height / (rws - 1)) * 0.9;
              const g = c2d.createRadialGradient(pxX, pxY, 0, pxX, pxY, rad);
              g.addColorStop(0, cssColors[idx] ?? '#3b82f6');
              g.addColorStop(1, 'rgba(0,0,0,0)');
              c2d.fillStyle = g;
              c2d.fillRect(0, 0, size.width, size.height);
            }
          }
        }}
      />
    </Box>
  );
}
