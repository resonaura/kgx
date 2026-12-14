/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { px, type ColorValue } from '@kgx/ir';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { useKgxUi } from '../context.js';
import { Box, VectorGraphic } from '../elements.js';
import { ForegroundContext } from '../text/foreground.js';
import { useIconProvider } from './context.js';
import { lucideIconProvider } from './packs/core.js';
import { extractResolvedIconGeometry, isIconifyIconData } from './svg-parse.js';
import type { IconSource, ResolvedIcon, SemanticIconName } from './types.js';

export interface KgxIconProps {
  /** Semantic icon name resolved from the active `IconProvider`, or an explicit Lucide/Iconify icon. */
  readonly icon?: IconSource;
  /** Semantic icon name shorthand (takes precedence over `icon` when both are omitted/combined). */
  readonly name?: SemanticIconName | (string & {});
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly color?: ColorValue;
  readonly label?: string;
}

function resolveIcon(
  name: string | undefined,
  icon: IconSource | undefined,
  provider: ReturnType<typeof useIconProvider>,
): ResolvedIcon | undefined {
  const key = name ?? (typeof icon === 'string' ? icon : undefined);
  if (key !== undefined) {
    return provider.resolve(key) ?? lucideIconProvider.resolve(key);
  }
  if (icon && typeof icon !== 'string') return icon;
  return undefined;
}

/**
 * Renders any semantic icon (through the active `IconProvider`), `lucide-react` component,
 * or Iconify vector object across DOM, Canvas, WASM, Native, and Mobile hosts.
 */
export function KgxIcon({
  icon,
  name,
  size = 15,
  strokeWidth = 1.85,
  color,
  label,
}: KgxIconProps): React.ReactElement {
  const ctx = useKgxUi();
  const provider = useIconProvider();
  const resolved = React.useMemo(() => resolveIcon(name, icon, provider), [icon, name, provider]);

  const isDom = ctx.host === DOM_HOST_ADAPTER && !ctx.contentHost.renderVector;
  const geom = React.useMemo(
    () => (resolved ? extractResolvedIconGeometry(resolved) : null),
    [resolved],
  );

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
          ...(color !== undefined ? { typography: { color } } : {}),
        }}
      >
        {inner}
      </Box>
    );
    return color !== undefined ? (
      <ForegroundContext.Provider value={color}>{node}</ForegroundContext.Provider>
    ) : (
      node
    );
  };

  if (resolved && !isIconifyIconData(resolved) && isDom) {
    const LucideComponent = resolved;
    return wrap(<LucideComponent size={size} strokeWidth={strokeWidth} aria-hidden />);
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
    ? (geom.defaultStrokeWidth ?? Number((strokeWidth * scaleFactor).toFixed(2)))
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
