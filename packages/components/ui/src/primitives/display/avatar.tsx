/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  mixColor,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import type { ControlSize } from '../../tokens/controls.js';
import { Box, Grid, Image, Row, Text } from '../elements.js';

export type AvatarColor = 'default' | 'accent' | 'success' | 'warning' | 'danger';
export type AvatarVariant = 'default' | 'soft';

const AVATAR_SIZE_PX: Readonly<Record<ControlSize, number>> = { sm: 28, md: 38, lg: 48 };
const AVATAR_COLOR_TOKEN: Readonly<Record<AvatarColor, SemanticColorToken>> = {
  default: 'surfaceElevated',
  accent: 'accent',
  success: 'success',
  warning: 'warning',
  danger: 'critical',
};
const AVATAR_FG_TOKEN: Readonly<Record<AvatarColor, SemanticColorToken>> = {
  default: 'textPrimary',
  accent: 'accentForeground',
  success: 'successForeground',
  warning: 'warningForeground',
  danger: 'criticalForeground',
};

interface AvatarGroupCtx {
  readonly size: ControlSize;
  readonly color: AvatarColor;
  readonly variant: AvatarVariant;
  readonly overlap: boolean;
}

const AvatarGroupContext = React.createContext<AvatarGroupCtx | null>(null);

interface AvatarCtx {
  readonly size: ControlSize;
  readonly color: AvatarColor;
  readonly variant: AvatarVariant;
  readonly imageStatus: 'idle' | 'loaded' | 'error';
  readonly setImageStatus: (status: 'idle' | 'loaded' | 'error') => void;
}

const AvatarContext = React.createContext<AvatarCtx | null>(null);

export interface AvatarProps {
  readonly id?: string;
  readonly size?: ControlSize;
  readonly color?: AvatarColor;
  readonly variant?: AvatarVariant;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function AvatarRoot({
  id,
  size: explicitSize,
  color: explicitColor,
  variant: explicitVariant,
  className,
  style,
  children,
}: AvatarProps): React.ReactElement {
  const group = React.useContext(AvatarGroupContext);
  const size = explicitSize ?? group?.size ?? 'md';
  const color = explicitColor ?? group?.color ?? 'default';
  const variant = explicitVariant ?? group?.variant ?? 'default';
  const dim = AVATAR_SIZE_PX[size];
  const [imageStatus, setImageStatus] = React.useState<'idle' | 'loaded' | 'error'>('idle');

  const fillToken = AVATAR_COLOR_TOKEN[color];
  const bg =
    variant === 'soft' && color !== 'default'
      ? mixColor(colorToken('surface'), colorToken(fillToken), 0.18)
      : colorToken(fillToken);

  return (
    <AvatarContext.Provider value={{ size, color, variant, imageStatus, setImageStatus }}>
      <Box
        id={id}
        className={className}
        dataKind="avatar"
        style={composeStyles(
          {
            layout: {
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(dim),
              height: px(dim),
              overflow: 'hidden',
              flexShrink: 0,
            },
            material: new SolidMaterial(bg),
            corners: corners(999, 'round'),
            border: { width: 1.5, style: 'solid', color: colorToken('surface') },
          },
          style,
        )}
      >
        {children}
      </Box>
    </AvatarContext.Provider>
  );
}

export interface AvatarImageProps {
  readonly src?: string;
  readonly alt?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onLoad?: () => void;
  readonly onError?: () => void;
}

export function AvatarImage({
  src,
  alt = '',
  className,
  style,
  onLoad,
  onError,
}: AvatarImageProps): React.ReactElement | null {
  const ctx = React.useContext(AvatarContext);
  React.useEffect(() => {
    if (!src) {
      ctx?.setImageStatus('error');
      onError?.();
    } else {
      ctx?.setImageStatus('loaded');
    }
  }, [ctx, onError, src]);

  if (!src || ctx?.imageStatus === 'error') return null;
  return (
    <Image
      src={src}
      alt={alt}
      objectFit="cover"
      className={className}
      style={composeStyles(
        { layout: { width: pct(100), height: pct(100) }, corners: corners(999, 'round') },
        style,
      )}
      onLoad={() => {
        ctx?.setImageStatus('loaded');
        onLoad?.();
      }}
    />
  );
}

export interface AvatarFallbackProps {
  readonly delayMs?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function AvatarFallback({
  delayMs = 0,
  className,
  style,
  children,
}: AvatarFallbackProps): React.ReactElement | null {
  const ctx = React.useContext(AvatarContext);
  const [ready, setReady] = React.useState(delayMs <= 0);

  React.useEffect(() => {
    if (delayMs <= 0) {
      setReady(true);
      return undefined;
    }
    const timer = setTimeout(() => setReady(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  if (!ready || ctx?.imageStatus === 'loaded') return null;
  const color = ctx?.color ?? 'default';
  const fg =
    ctx?.variant === 'soft' && color !== 'default'
      ? colorToken(AVATAR_COLOR_TOKEN[color])
      : colorToken(AVATAR_FG_TOKEN[color]);
  const fontSize = ctx?.size === 'lg' ? 15 : ctx?.size === 'sm' ? 11 : 13;

  return (
    <Box
      className={className}
      dataKind="avatar-fallback"
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: pct(100),
            height: pct(100),
          },
          material: new SolidMaterial(transparentColor),
        },
        style,
      )}
    >
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text size={fontSize} weight={600} style={{ typography: { color: fg } }}>
          {children}
        </Text>
      ) : (
        children
      )}
    </Box>
  );
}

export const Avatar = Object.assign(AvatarRoot, {
  Image: AvatarImage,
  Fallback: AvatarFallback,
});

export interface AvatarGroupProps {
  readonly id?: string;
  readonly size?: ControlSize;
  readonly color?: AvatarColor;
  readonly variant?: AvatarVariant;
  readonly max?: number;
  readonly isGrid?: boolean;
  readonly overlap?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function AvatarGroupRoot({
  id,
  size = 'md',
  color = 'default',
  variant = 'default',
  max,
  isGrid = false,
  overlap = true,
  className,
  style,
  children,
}: AvatarGroupProps): React.ReactElement {
  const all = React.Children.toArray(children);
  const visible = max !== undefined && max >= 0 ? all.slice(0, max) : all;
  const overflow = max !== undefined && all.length > max ? all.length - max : 0;

  const content = (
    <>
      {visible.map((child, idx) => (
        <Box
          key={React.isValidElement(child) && child.key != null ? child.key : idx}
          style={
            !isGrid && overlap && idx > 0 ? { layout: { margin: { left: px(-10) } } } : undefined
          }
        >
          {child}
        </Box>
      ))}
      {overflow > 0 && (
        <Box style={!isGrid && overlap ? { layout: { margin: { left: px(-10) } } } : undefined}>
          <AvatarGroupCount>+{overflow}</AvatarGroupCount>
        </Box>
      )}
    </>
  );

  return (
    <AvatarGroupContext.Provider value={{ size, color, variant, overlap }}>
      {isGrid ? (
        <Grid
          id={id}
          columns={3}
          gapPx={6}
          className={className}
          dataKind="avatar-group"
          style={style}
        >
          {content}
        </Grid>
      ) : (
        <Row
          id={id}
          gapPx={overlap ? 0 : 6}
          align="center"
          className={className}
          dataKind="avatar-group"
          style={style}
        >
          {content}
        </Row>
      )}
    </AvatarGroupContext.Provider>
  );
}

export function AvatarGroupCount({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const group = React.useContext(AvatarGroupContext);
  return (
    <Avatar size={group?.size ?? 'md'} color="default" className={className} style={style}>
      <AvatarFallback>{children}</AvatarFallback>
    </Avatar>
  );
}

export const AvatarGroup = Object.assign(AvatarGroupRoot, {
  Count: AvatarGroupCount,
});
