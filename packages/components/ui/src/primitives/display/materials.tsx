/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
  type ColorValue,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { parseColorInput } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import type { IconSource } from '../icons/types.js';
import { Glass } from '../kit/glass.js';
import { useControllable } from '../kit/controllable.js';
import { Canvas } from '../collection/list-outline.js';
import { normalizeSystemIcon } from '../layout/style-context.js';
import { useSay } from '../provider/language.js';

export const ContainerShapeContext = React.createContext<number>(16);

export interface ContainerShapeProviderProps {
  readonly radiusPx: number;
  readonly children?: React.ReactNode;
}

/** Provides an enclosing container corner radius so nested `ContainerRelativeShape` surfaces stay concentric. */
export function ContainerShapeProvider({
  radiusPx,
  children,
}: ContainerShapeProviderProps): React.ReactElement {
  return (
    <ContainerShapeContext.Provider value={radiusPx}>{children}</ContainerShapeContext.Provider>
  );
}

export interface ContainerRelativeShapeProps {
  readonly inset?: number;
  readonly fill?: string | ColorValue;
  readonly stroke?: string | ColorValue;
  readonly strokeWidth?: number;
  readonly width?: number;
  readonly height?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

/** Concentric rounded shape automatically matching its enclosing container corner radius minus `inset`. */
export function ContainerRelativeShape({
  inset = 6,
  fill,
  stroke,
  strokeWidth = 0,
  width,
  height,
  className,
  style,
  children,
}: ContainerRelativeShapeProps): React.ReactElement {
  const outerRadius = React.useContext(ContainerShapeContext);
  const resolvedRadius = Math.max(2, outerRadius - inset);
  const fillVal = fill !== undefined ? parseColorInput(fill, colorToken('accent')) : undefined;
  const strokeVal =
    stroke !== undefined ? parseColorInput(stroke, colorToken('border')) : undefined;

  return (
    <ContainerShapeContext.Provider value={resolvedRadius}>
      <Box
        className={className}
        dataKind="container-relative-shape"
        style={composeStyles(
          {
            layout: {
              ...(width !== undefined ? { width: px(width) } : { width: pct(100) }),
              ...(height !== undefined ? { height: px(height) } : {}),
              overflow: 'hidden',
            },
            ...(fillVal ? { material: new SolidMaterial(fillVal) } : {}),
            corners: corners(resolvedRadius, 'superellipse', 1.35),
            ...(strokeVal && strokeWidth > 0
              ? { border: { width: strokeWidth, style: 'solid', color: strokeVal } }
              : {}),
          },
          style,
        )}
      >
        {children}
      </Box>
    </ContainerShapeContext.Provider>
  );
}

export interface EllipticalGradientProps {
  /** Names of theme colours, CSS hex or rgb, or colour values. */
  readonly colors?: readonly (string | ColorValue)[];
  readonly centerX?: number;
  readonly centerY?: number;
  readonly radiusFractionX?: number;
  readonly radiusFractionY?: number;
  readonly width?: number;
  readonly height?: number;
  readonly cornerRadius?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

/** Elliptical radial gradient surface rendered smoothly across DOM, Native, and WASM via `Canvas`. */
export function EllipticalGradient({
  colors = ['#38bdf8', '#6366f1', '#1e1b4b'],
  centerX = 0.5,
  centerY = 0.5,
  radiusFractionX = 0.75,
  radiusFractionY = 0.48,
  width = 180,
  height = 96,
  cornerRadius = 12,
  className,
  style,
}: EllipticalGradientProps): React.ReactElement {
  const t = useSay();
  const ctx = useKgxUi();
  const list = colors.length >= 2 ? colors : [colorToken('accent'), colorToken('surfaceSecondary')];
  const stops = list.map((c, idx) => ({
    offset: idx / Math.max(1, list.length - 1),
    css: resolveColorToCss(
      typeof c === 'string' && /^[a-z]+$/i.test(c)
        ? colorToken(c as SemanticColorToken)
        : parseColorInput(c, colorToken('accent')),
      ctx.theme,
    ),
  }));

  return (
    <Box
      className={className}
      dataKind="elliptical-gradient"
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
        aria-label={t('Elliptical gradient')}
        onDraw={(c2d, size) => {
          const cx = size.width * centerX;
          const cy = size.height * centerY;
          const rx = Math.max(1, size.width * radiusFractionX);
          const ry = Math.max(1, size.height * radiusFractionY);
          const maxR = Math.max(rx, ry);
          c2d.save();
          c2d.translate(cx, cy);
          c2d.scale(rx / maxR, ry / maxR);
          const grad = c2d.createRadialGradient(0, 0, 0, 0, 0, maxR);
          for (const s of stops) grad.addColorStop(Math.max(0, Math.min(1, s.offset)), s.css);
          c2d.fillStyle = grad;
          c2d.fillRect(
            (-cx * maxR) / rx,
            (-cy * maxR) / ry,
            (size.width * maxR) / rx,
            (size.height * maxR) / ry,
          );
          c2d.restore();
        }}
      />
    </Box>
  );
}

export type MaterialTier =
  'ultraThin' | 'thin' | 'regular' | 'thick' | 'ultraThick' | 'bar' | 'glass';

const MATERIAL_TIER_PRESET: Record<
  MaterialTier,
  { readonly variant: 'regular' | 'clear'; readonly blurPx: number; readonly refraction: number }
> = {
  ultraThin: { variant: 'clear', blurPx: 10, refraction: 0.25 },
  thin: { variant: 'clear', blurPx: 16, refraction: 0.4 },
  regular: { variant: 'regular', blurPx: 24, refraction: 0.55 },
  thick: { variant: 'regular', blurPx: 34, refraction: 0.7 },
  ultraThick: { variant: 'regular', blurPx: 46, refraction: 0.85 },
  bar: { variant: 'regular', blurPx: 28, refraction: 0.5 },
  glass: { variant: 'regular', blurPx: 22, refraction: 0.8 },
};

export interface MaterialSurfaceProps {
  readonly id?: string;
  readonly material?: MaterialTier;
  readonly tint?: string | ColorValue;
  readonly radiusPx?: number;
  readonly paddingPx?: number;
  readonly interactive?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

/** Layered translucent material container backed by KGX glass shaders and concentric shape context. */
export function MaterialSurface({
  id,
  material = 'regular',
  tint,
  radiusPx,
  paddingPx = 14,
  interactive = false,
  className,
  style,
  children,
}: MaterialSurfaceProps): React.ReactElement {
  const { theme } = useKgxUi();
  const preset = MATERIAL_TIER_PRESET[material];
  const resolvedRadius = radiusPx ?? theme.palette.radii.card;

  return (
    <ContainerShapeProvider radiusPx={resolvedRadius}>
      <Glass
        id={id}
        variant={preset.variant}
        blurPx={preset.blurPx}
        refractionStrength={preset.refraction}
        tint={tint}
        radiusPx={resolvedRadius}
        paddingPx={paddingPx}
        interactive={interactive}
        className={className}
        dataKind="material-surface"
        style={style}
      >
        {children}
      </Glass>
    </ContainerShapeProvider>
  );
}

export interface TipAction {
  readonly id: string;
  readonly label: string;
  readonly onPress?: () => void;
}

export interface TipViewProps {
  readonly id?: string;
  readonly title: React.ReactNode;
  readonly message?: React.ReactNode;
  readonly icon?: IconSource;
  readonly isPresented?: boolean;
  readonly defaultPresented?: boolean;
  readonly onDismiss?: () => void;
  readonly actions?: readonly TipAction[];
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

/** Inline or floating contextual onboarding tip card with icon badge, dismiss button, and quick actions. */
export function TipView({
  id,
  title,
  message,
  icon = 'sparkles',
  isPresented: controlled,
  defaultPresented = true,
  onDismiss,
  actions,
  className,
  style,
}: TipViewProps): React.ReactElement | null {
  const t = useSay();
  const { theme } = useKgxUi();
  const [visible, setVisible] = useControllable(controlled, defaultPresented, (next) => {
    if (!next) onDismiss?.();
  });

  if (!visible) return null;

  return (
    <Box
      id={id}
      role="status"
      className={className}
      dataKind="tip-view"
      style={composeStyles(
        {
          layout: { width: pct(100), padding: insets(12, 14) },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(theme.palette.radii.card, 'superellipse', 1.3),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          shadows: [{ offsetX: 0, offsetY: 4, blurRadius: 14, color: rgba(0, 0, 0, 0.14) }],
        },
        style,
      )}
    >
      <Row align="start" gapPx={12} style={{ layout: { width: pct(100) } }}>
        <Box
          ariaHidden
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(32),
              height: px(32),
              flexShrink: 0,
            },
            material: new SolidMaterial(colorToken('soft')),
            corners: corners(10, 'superellipse'),
            typography: { color: colorToken('accent') },
          }}
        >
          <KgxIcon icon={normalizeSystemIcon(icon)} size={16} />
        </Box>
        <Stack gapPx={4} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          {typeof title === 'string' || typeof title === 'number' ? (
            <Text size={13.5} weight={600} tone="primary">
              {title}
            </Text>
          ) : (
            title
          )}
          {message !== undefined &&
            (typeof message === 'string' || typeof message === 'number' ? (
              <Text size={12.5} tone="secondary">
                {message}
              </Text>
            ) : (
              message
            ))}
          {actions && actions.length > 0 && (
            <Row gapPx={10} wrap style={{ layout: { padding: insets(4, 0, 0, 0) } }}>
              {actions.map((action) => (
                <Pressable
                  key={action.id}
                  onActivate={() => action.onPress?.()}
                  style={{
                    layout: { padding: insets(3, 0) },
                    material: new SolidMaterial(transparentColor),
                    border: { width: 0, style: 'none', color: transparentColor },
                    cursor: 'pointer',
                  }}
                >
                  <Text size={12.5} weight={600} tone="accent">
                    {action.label}
                  </Text>
                </Pressable>
              ))}
            </Row>
          )}
        </Stack>
        <Pressable
          ariaLabel={t('Dismiss tip')}
          onActivate={() => setVisible(false)}
          style={{
            layout: {
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(22),
              height: px(22),
              flexShrink: 0,
            },
            material: new SolidMaterial(transparentColor),
            corners: corners(999, 'round'),
            border: { width: 0, style: 'none', color: transparentColor },
            typography: { color: colorToken('textMuted') },
            cursor: 'pointer',
            states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
          }}
        >
          <KgxIcon name="close" size={13} />
        </Pressable>
      </Row>
    </Box>
  );
}
