/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { px, type ColorValue } from '@kgx/ir';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { useRtl } from '../../adaptive/direction.js';
import { useKgxUi } from '../context.js';
import { Box, VectorGraphic } from '../elements.js';
import { ForegroundContext, useStableForegroundColor } from '../text/foreground.js';
import { useIconOptions, useIconProvider } from './context.js';
import { resolveIconOptions } from './factories.js';
import { lucideIconProvider } from './packs/core.js';
import {
  extractResolvedIconGeometry,
  isIconifyIconData,
  scaleGeometryStrokeWidth,
} from './svg-parse.js';
import type { IconPackOptions, IconSource, ResolvedIcon, SemanticIconName } from './types.js';

export interface KgxIconProps {
  /** Semantic icon name resolved from the active `IconProvider`, or an explicit vector icon. */
  readonly icon?: IconSource;
  /** Semantic icon name shorthand (takes precedence over `icon` when both are combined). */
  readonly name?: SemanticIconName | (string & {});
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly color?: ColorValue;
  readonly label?: string;
  /** Per-icon overrides for pack-specific customization options (e.g. `{ filled: true }` or `{ weight: 'bold' }`). */
  readonly iconOptions?: IconPackOptions;
}

/** Names that mean back and forward rather than a side. They turn over with the writing. */
const MIRRORED: Readonly<Record<string, string>> = {
  'arrow-left': 'arrow-right',
  'arrow-right': 'arrow-left',
  'chevron-left': 'chevron-right',
  'chevron-right': 'chevron-left',
};

function resolveIcon(
  name: string | undefined,
  icon: IconSource | undefined,
  provider: ReturnType<typeof useIconProvider>,
  options: IconPackOptions,
  rtl: boolean,
): ResolvedIcon | undefined {
  const asked = name ?? (typeof icon === 'string' ? icon : undefined);
  const key = asked !== undefined && rtl ? (MIRRORED[asked] ?? asked) : asked;
  if (key !== undefined) {
    return provider.resolve(key, options) ?? lucideIconProvider.resolve(key, options);
  }
  if (icon && typeof icon !== 'string') return icon;
  return undefined;
}

function computeEffectiveStrokeWidth(
  propStrokeWidth: number | undefined,
  options: IconPackOptions,
  providerDefaultStrokeWidth: number | undefined,
  size: number,
): number | undefined {
  const configured =
    typeof options.strokeWidth === 'number' && Number.isFinite(options.strokeWidth)
      ? options.strokeWidth
      : undefined;
  const baseline = providerDefaultStrokeWidth ?? 1.85;
  let width: number | undefined;
  if (configured !== undefined) {
    width =
      propStrokeWidth !== undefined && baseline > 0
        ? Number(((propStrokeWidth * configured) / baseline).toFixed(2))
        : configured;
  } else if (propStrokeWidth !== undefined) {
    width = propStrokeWidth;
  } else if (providerDefaultStrokeWidth !== undefined) {
    width = providerDefaultStrokeWidth;
  }
  if (width !== undefined && options.absoluteStrokeWidth === true && size > 0) {
    width = Number(((width * 24) / size).toFixed(2));
  }
  return width;
}

/**
 * Renders any semantic icon (through the active `IconProvider`), icon component,
 * or Iconify vector object across DOM, Canvas, WASM, Native, and Mobile hosts.
 * An arrow or a chevron named by its side points the other way where writing goes from right to
 * left. Pass the vector itself as `icon` for one that must not.
 */
export function KgxIcon({
  icon,
  name,
  size = 15,
  strokeWidth,
  color,
  label,
  iconOptions,
}: KgxIconProps): React.ReactElement {
  const ctx = useKgxUi();
  const provider = useIconProvider();
  const ctxOptions = useIconOptions();
  const rtl = useRtl();
  const mergedOptions = React.useMemo(
    () =>
      iconOptions ? resolveIconOptions(provider, { ...ctxOptions, ...iconOptions }) : ctxOptions,
    [provider, ctxOptions, iconOptions],
  );
  const resolved = React.useMemo(
    () => resolveIcon(name, icon, provider, mergedOptions, rtl),
    [icon, name, provider, mergedOptions, rtl],
  );

  const isDom = ctx.host === DOM_HOST_ADAPTER && !ctx.contentHost.renderVector;
  const configuredStroke = React.useMemo(
    () =>
      computeEffectiveStrokeWidth(strokeWidth, mergedOptions, provider.defaultStrokeWidth, size),
    [strokeWidth, mergedOptions, provider.defaultStrokeWidth, size],
  );
  const geom = React.useMemo(() => {
    if (!resolved) return null;
    const base = extractResolvedIconGeometry(resolved);
    if (isIconifyIconData(resolved) && configuredStroke !== undefined && base.stroked) {
      return scaleGeometryStrokeWidth(base, configuredStroke, provider.defaultStrokeWidth);
    }
    return base;
  }, [resolved, configuredStroke, provider.defaultStrokeWidth]);

  const stableColor = useStableForegroundColor(color);
  const wrap = (inner: React.ReactElement): React.ReactElement => {
    const node = (
      <Box
        ariaHidden={label ? undefined : true}
        ariaLabel={label}
        style={{
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          },
          ...(stableColor !== undefined ? { typography: { color: stableColor } } : {}),
        }}
      >
        {inner}
      </Box>
    );
    return stableColor !== undefined ? (
      <ForegroundContext.Provider value={stableColor}>{node}</ForegroundContext.Provider>
    ) : (
      node
    );
  };

  if (resolved && !isIconifyIconData(resolved) && isDom) {
    const IconComponent = resolved;
    return wrap(<IconComponent size={size} strokeWidth={configuredStroke ?? 1.85} aria-hidden />);
  }

  if (!geom) {
    return wrap(<Box style={{ layout: { width: px(size), height: px(size) } }} />);
  }

  const isIconify = Boolean(resolved && isIconifyIconData(resolved));
  // Iconify shapes carry exact per-element author fill/stroke; never let root fill/stroke bleed onto them.
  const effectiveStroke = isIconify ? 'none' : geom.stroked ? 'currentColor' : 'none';
  const effectiveFill = isIconify ? 'none' : geom.filled ? 'currentColor' : 'none';
  const scaleFactor = geom.viewWidth > 0 ? geom.viewWidth / 24 : 1;
  const effectiveStrokeWidth = geom.stroked
    ? (geom.defaultStrokeWidth ?? Number(((configuredStroke ?? 1.85) * scaleFactor).toFixed(2)))
    : undefined;

  return wrap(
    <VectorGraphic
      viewX={geom.viewX || undefined}
      viewY={geom.viewY || undefined}
      viewWidth={geom.viewWidth}
      viewHeight={geom.viewHeight}
      width={size}
      height={size}
      stroke={effectiveStroke}
      strokeWidth={effectiveStrokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={effectiveFill}
      paths={geom.paths.length > 0 ? geom.paths : undefined}
      circles={geom.circles.length > 0 ? geom.circles : undefined}
      lines={geom.lines.length > 0 ? geom.lines : undefined}
      rects={geom.rects.length > 0 ? geom.rects : undefined}
      ariaHidden={!label}
      ariaLabel={label}
    />,
  );
}

export { KgxIcon as Icon, type KgxIconProps as IconProps };
