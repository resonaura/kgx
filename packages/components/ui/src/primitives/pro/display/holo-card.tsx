/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Image, Stack } from '../../elements.js';

interface HoloCardCtx {
  readonly tiltX: number;
  readonly tiltY: number;
  readonly pointerX: number;
  readonly pointerY: number;
  readonly hovered: boolean;
  readonly isDisabled: boolean;
}

const HoloCardContext = React.createContext<HoloCardCtx>({
  tiltX: 0,
  tiltY: 0,
  pointerX: 0.5,
  pointerY: 0.5,
  hovered: false,
  isDisabled: false,
});

export interface HoloCardProps {
  readonly id?: string;
  readonly isInteractive?: boolean;
  readonly isDisabled?: boolean;
  readonly maxTilt?: number;
  readonly hoverScale?: number;
  readonly shineOpacity?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function HoloCardRoot({
  id,
  isInteractive = true,
  isDisabled = false,
  maxTilt = 14,
  hoverScale = 1.02,
  className,
  style,
  children,
}: HoloCardProps): React.ReactElement {
  const [hovered, setHovered] = React.useState(false);
  const [pointer, setPointer] = React.useState({ x: 0.5, y: 0.5 });
  const sizeRef = React.useRef({ width: 300, height: 190 });
  const active = isInteractive && !isDisabled;

  const handleMove = (ev: HostSurfacePointerEvent) => {
    if (!active) return;
    const w = Math.max(1, ev.rect.width || sizeRef.current.width);
    const h = Math.max(1, ev.rect.height || sizeRef.current.height);
    const nx = Math.max(0, Math.min(1, (ev.clientX - ev.rect.left) / w));
    const ny = Math.max(0, Math.min(1, (ev.clientY - ev.rect.top) / h));
    setPointer({ x: nx, y: ny });
  };

  const tiltY = active && hovered ? (pointer.x - 0.5) * 2 * maxTilt : 0;
  const tiltX = active && hovered ? (0.5 - pointer.y) * 2 * maxTilt : 0;

  return (
    <HoloCardContext.Provider
      value={{ tiltX, tiltY, pointerX: pointer.x, pointerY: pointer.y, hovered, isDisabled }}
    >
      <Box
        id={id}
        className={className}
        dataKind="holo-card"
        onLayout={(s) => {
          if (s.width > 0 && s.height > 0) sizeRef.current = s;
        }}
        onPointerEnter={() => active && setHovered(true)}
        onPointerLeave={() => {
          setHovered(false);
          setPointer({ x: 0.5, y: 0.5 });
        }}
        onPointerMoveEvent={handleMove}
        style={composeStyles(
          {
            layout: { position: 'relative', width: px(320), height: px(200) },
            transform: active && hovered ? { scale: hoverScale } : undefined,
            transitionMs: 180,
          },
          style,
        )}
      >
        {children}
      </Box>
    </HoloCardContext.Provider>
  );
}

export function HoloCardRotator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(HoloCardContext);
  return (
    <Box
      className={className}
      dataKind="holo-card-rotator"
      style={composeStyles(
        {
          layout: { width: pct(100), height: pct(100), position: 'relative' },
          transform: { rotateDeg: Number((ctx.tiltY * 0.25).toFixed(2)) },
          transitionMs: 120,
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function HoloCardFrame({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      className={className}
      dataKind="holo-card-frame"
      style={composeStyles(
        {
          layout: { position: 'relative', width: pct(100), height: pct(100), overflow: 'hidden' },
          corners: corners(18, 'superellipse', 1.4),
          border: { width: 1, style: 'solid', color: colorToken('materialEdge') },
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function HoloCardSurface({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      className={className}
      dataKind="holo-card-surface"
      style={composeStyles(
        {
          layout: {
            position: 'relative',
            width: pct(100),
            height: pct(100),
            padding: insets(18),
            display: 'flex',
            direction: 'column',
            justifyContent: 'between',
          },
          material: new GradientMaterial(
            [
              { offset: 0, color: colorToken('surfaceElevated') },
              { offset: 1, color: colorToken('surfaceSecondary') },
            ],
            135,
          ),
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function HoloCardImage({
  src,
  alt = '',
  className,
  style,
}: {
  readonly src: string;
  readonly alt?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Image
      src={src}
      alt={alt}
      objectFit="cover"
      className={className}
      style={composeStyles(
        { layout: { position: 'absolute', inset: insets(0), width: pct(100), height: pct(100) } },
        style,
      )}
    />
  );
}

export function HoloCardInset({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      className={className}
      style={composeStyles({ layout: { position: 'relative', flexGrow: 1 } }, style)}
    >
      {children}
    </Box>
  );
}

export function HoloCardContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      gapPx={8}
      className={className}
      dataKind="holo-card-content"
      style={composeStyles({ layout: { position: 'relative', zIndex: 2 } }, style)}
    >
      {children}
    </Stack>
  );
}

export function HoloCardShine({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(HoloCardContext);
  const angle = Math.round(ctx.pointerX * 180 + ctx.pointerY * 90);
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="holo-card-shine"
      style={composeStyles(
        {
          layout: { position: 'absolute', inset: insets(0), zIndex: 3 },
          material: new GradientMaterial(
            [
              { offset: 0, color: transparentColor },
              { offset: 0.45, color: rgba(255, 255, 255, ctx.hovered ? 0.28 : 0.08) },
              { offset: 0.55, color: rgba(140, 210, 255, ctx.hovered ? 0.22 : 0.04) },
              { offset: 1, color: transparentColor },
            ],
            angle,
          ),
          pointerEvents: 'none',
        },
        style,
      )}
    />
  );
}

export const HoloCard = Object.assign(HoloCardRoot, {
  Rotator: HoloCardRotator,
  Frame: HoloCardFrame,
  Surface: HoloCardSurface,
  Image: HoloCardImage,
  Inset: HoloCardInset,
  Pattern: HoloCardInset,
  Content: HoloCardContent,
  Shine: HoloCardShine,
  ShinePattern: HoloCardShine,
});
