/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  pct,
  px,
  SolidMaterial,
  type ColorValue,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostBounds } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Row } from '../elements.js';

/** Zero-footprint placeholder view rendering nothing. */
export function EmptyView(): React.ReactElement | null {
  return null;
}

export interface ForEachProps<T> {
  readonly data: readonly T[];
  readonly id?: keyof T | ((item: T, index: number) => React.Key);
  readonly children: (item: T, index: number) => React.ReactNode;
}

/** Declarative keyed collection iterator rendering views on demand from an ordered data source. */
export function ForEach<T>({ data, id, children }: ForEachProps<T>): React.ReactElement {
  return (
    <>
      {data.map((item, index) => {
        const key: React.Key =
          typeof id === 'function' ? id(item, index) : id !== undefined ? String(item[id]) : index;
        return <React.Fragment key={key}>{children(item, index)}</React.Fragment>;
      })}
    </>
  );
}

/** Single row container for 2D grid layouts supporting alignment and explicit spacing. */
export function GridRow({
  alignment = 'center',
  spacing = 8,
  className,
  style,
  children,
}: {
  readonly alignment?: 'top' | 'center' | 'bottom';
  readonly spacing?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const align = alignment === 'top' ? 'start' : alignment === 'bottom' ? 'end' : 'center';
  return (
    <Row
      align={align}
      gapPx={spacing}
      className={className}
      dataKind="grid-row"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {children}
    </Row>
  );
}

export interface GeometryProxy {
  readonly size: { readonly width: number; readonly height: number };
  readonly frame: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

/** Measures its container bounds and passes live dimensions to its render-prop child. */
export function GeometryReader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children: (geometry: GeometryProxy) => React.ReactNode;
}): React.ReactElement {
  const [bounds, setBounds] = React.useState<HostBounds>({ x: 0, y: 0, width: 0, height: 0 });
  const proxy = React.useMemo<GeometryProxy>(
    () => ({
      size: { width: bounds.width, height: bounds.height },
      frame: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
    }),
    [bounds],
  );
  return (
    <Box
      className={className}
      dataKind="geometry-reader"
      style={composeStyles(
        { layout: { width: pct(100), height: pct(100), position: 'relative' } },
        style,
      )}
      onBoundsChange={(next) => {
        setBounds((prev) =>
          Math.abs(prev.width - next.width) < 0.5 &&
          Math.abs(prev.height - next.height) < 0.5 &&
          Math.abs(prev.x - next.x) < 0.5 &&
          Math.abs(prev.y - next.y) < 0.5
            ? prev
            : next,
        );
      }}
    >
      {children(proxy)}
    </Box>
  );
}

export type ScrollAnchorAlignment = 'top' | 'center' | 'bottom' | 'leading' | 'trailing';

export interface ScrollViewProxy {
  scrollTo(
    id: string,
    options?: { readonly anchor?: ScrollAnchorAlignment; readonly animated?: boolean },
  ): void;
}

interface ScrollReaderRegistry {
  register(id: string, node: unknown): void;
  unregister(id: string): void;
}

const ScrollReaderContext = React.createContext<ScrollReaderRegistry | null>(null);

/** Registers a child anchor target inside `ScrollViewReader` for programmatic scrolling. */
export function ScrollAnchor({
  id,
  className,
  style,
  children,
}: {
  readonly id: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const registry = React.useContext(ScrollReaderContext);
  const setRef = React.useCallback(
    (node: unknown) => {
      if (!registry) return;
      if (node) registry.register(id, node);
      else registry.unregister(id);
    },
    [id, registry],
  );
  return (
    <Box id={id} boxRef={setRef} className={className} style={style}>
      {children}
    </Box>
  );
}

/** Provides a `ScrollViewProxy` to scroll programmatically to any `ScrollAnchor` or element ID. */
export function ScrollViewReader({
  children,
}: {
  readonly children: (proxy: ScrollViewProxy) => React.ReactNode;
}): React.ReactElement {
  const targetsRef = React.useRef<Map<string, unknown>>(new Map());
  const registry = React.useMemo<ScrollReaderRegistry>(
    () => ({
      register(id, node) {
        targetsRef.current.set(id, node);
      },
      unregister(id) {
        targetsRef.current.delete(id);
      },
    }),
    [],
  );
  const proxy = React.useMemo<ScrollViewProxy>(
    () => ({
      scrollTo(id, options) {
        const anchor = options?.anchor ?? 'top';
        const block: ScrollLogicalPosition =
          anchor === 'center' ? 'center' : anchor === 'bottom' ? 'end' : 'start';
        const inline: ScrollLogicalPosition =
          anchor === 'trailing' ? 'end' : anchor === 'leading' ? 'start' : 'nearest';
        const behavior: ScrollBehavior = options?.animated === false ? 'instant' : 'smooth';
        const target =
          targetsRef.current.get(id) ??
          (typeof document !== 'undefined' ? document.getElementById(id) : null);
        if (
          target &&
          typeof target === 'object' &&
          'scrollIntoView' in target &&
          typeof (target as { scrollIntoView?: unknown }).scrollIntoView === 'function'
        ) {
          (target as HTMLElement).scrollIntoView({ behavior, block, inline });
        }
      },
    }),
    [],
  );

  return (
    <ScrollReaderContext.Provider value={registry}>{children(proxy)}</ScrollReaderContext.Provider>
  );
}

/** Declarative solid color surface view filling its frame or explicit dimensions. */
export function ColorView({
  color,
  width,
  height,
  className,
  style,
}: {
  readonly color: ColorValue | SemanticColorToken;
  readonly width?: number;
  readonly height?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const resolved = typeof color === 'string' ? colorToken(color) : color;
  return (
    <Box
      className={className}
      dataKind="color"
      style={composeStyles(
        {
          layout: {
            width: width !== undefined ? px(width) : pct(100),
            height: height !== undefined ? px(height) : px(24),
          },
          material: new SolidMaterial(resolved),
        },
        style,
      )}
    />
  );
}

export { ColorView as Color };
