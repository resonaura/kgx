/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useState, type ReactNode } from 'react';
import { Image, View, type ImageStyle } from 'react-native';
import {
  resolveColorToCss,
  type HostImageProps,
  type HostProgressiveBlurProps,
  type HostVideoProps,
  type RenderContext,
} from '@kgx/host';
import { colorToken, normalizeMaterialIR, type UiStyleSpec } from '@kgx/ir';
import { useNativePorts } from './ports.js';
import { nativeStyle } from './style.js';

const FIT = { cover: 'cover', contain: 'contain', fill: 'stretch' } as const;

export function NativeImage({
  props,
  context,
}: {
  readonly props: HostImageProps;
  readonly context: RenderContext;
}): ReactNode {
  const { dropShadow } = props;
  const shadow = dropShadow
    ? `drop-shadow(${dropShadow.offsetX}px ${dropShadow.offsetY}px ${dropShadow.blurRadius}px ${dropShadow.color})`
    : undefined;
  const { onVisualSample } = props;
  // Pixels are not readable here. Saying so once lets a component use its own fallback colours.
  useEffect(() => onVisualSample?.(null), [onVisualSample, props.src]);
  return (
    <Image
      nativeID={props.id}
      source={{ uri: props.src }}
      resizeMode={FIT[props.objectFit ?? 'cover']}
      fadeDuration={context.viewport.reducedMotion ? 0 : (props.transitionMs ?? 0)}
      accessible={!props.ariaHidden && Boolean(props.alt)}
      aria-hidden={props.ariaHidden || !props.alt}
      alt={props.alt}
      onLoad={({ nativeEvent }) => {
        // Declared as always there; the web implementation leaves it out.
        const source = nativeEvent.source as { width: number; height: number } | undefined;
        props.onLoad?.({ width: source?.width ?? 0, height: source?.height ?? 0 });
      }}
      style={[
        nativeStyle(props.style, context) as ImageStyle,
        shadow ? { filter: shadow } : undefined,
      ]}
    />
  );
}

/** The blur a surface asks for behind itself, when the app supplied a view that can do it. */
export function NativeBackdrop({
  style,
  context,
}: {
  readonly style: UiStyleSpec | undefined;
  readonly context: RenderContext;
}): ReactNode {
  const { Backdrop } = useNativePorts();
  const material = normalizeMaterialIR(style?.material);
  const radius = !material
    ? 0
    : material.kind === 'blur'
      ? material.blur.radius
      : material.kind === 'backdrop' || material.kind === 'shader'
        ? (material.backdrop?.blurRadius ?? 0)
        : 0;
  if (!Backdrop || radius <= 0 || context.viewport.reducedTransparency) return null;
  const { corners } = style ?? {};
  return (
    <View
      aria-hidden
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: -1,
        overflow: 'hidden',
        pointerEvents: 'none',
        borderTopLeftRadius: corners?.topLeft,
        borderTopRightRadius: corners?.topRight,
        borderBottomRightRadius: corners?.bottomRight,
        borderBottomLeftRadius: corners?.bottomLeft,
      }}
    >
      <Backdrop
        radius={radius}
        glass={material?.kind === 'shader'}
        cornerRadius={corners?.topLeft ?? 0}
        dark={context.theme.mode === 'dark'}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      />
    </View>
  );
}

/**
 * Every layer has an edge where it begins. The first one hardly blurs and each next one blurs
 * twice as much, so an edge is only ever drawn across what is already soft.
 */
const BLUR_LAYERS = 6;

/**
 * A blur that grows towards an edge: layers of blur, each starting closer to it. Where the app
 * supplied no blur, content fades into the backdrop colour over the same distance instead, which
 * keeps text over it as readable.
 */
export function NativeProgressiveBlur({
  props,
  context,
}: {
  readonly props: HostProgressiveBlurProps;
  readonly context: RenderContext;
}): ReactNode {
  const { Backdrop } = useNativePorts();
  const start = Math.max(0, Math.min(1, props.start));
  const box = nativeStyle(props.style, context);
  if (Backdrop && !context.viewport.reducedTransparency)
    return (
      <View aria-hidden style={[box, { pointerEvents: 'none', overflow: 'hidden' }]}>
        {Array.from({ length: BLUR_LAYERS }, (_, layer) => {
          const from = `${(start + ((1 - start) * layer) / BLUR_LAYERS) * 100}%` as const;
          return (
            <Backdrop
              key={layer}
              // Radii of stacked blurs add up as the root of their squares: here, to the maximum.
              radius={props.maxRadius * Math.sqrt(3 / 4) * 2 ** (layer + 1 - BLUR_LAYERS)}
              glass={false}
              cornerRadius={0}
              dark={context.theme.mode === 'dark'}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: props.edge === 'top' ? 0 : from,
                bottom: props.edge === 'top' ? from : 0,
              }}
            />
          );
        })}
      </View>
    );
  const solid = resolveColorToCss(colorToken('backdropFallback'), context.theme, false);
  const direction = props.edge === 'top' ? 'to top' : 'to bottom';
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[
        box,
        {
          pointerEvents: 'none',
          backgroundImage: `linear-gradient(${direction}, transparent ${Math.round(start * 100)}%, ${solid} 100%)`,
        },
      ]}
    />
  );
}

export function NativeVideo({
  props,
  context,
}: {
  readonly props: HostVideoProps;
  readonly context: RenderContext;
}): ReactNode {
  const { Video } = useNativePorts();
  const [failed, setFailed] = useState(false);
  const { onError, src, videoRef } = props;
  const missing = !Video;
  useEffect(() => {
    if (!missing || !src) return;
    // The app has no player. Components show their own error state instead of a black box.
    setFailed(true);
    onError?.({ currentTime: 0, duration: 0, errorCode: 4, target: null });
  }, [missing, onError, src]);
  const style = nativeStyle(props.style, context);
  const picture = (fit: 'cover' | 'contain' | 'fill' = props.objectFit ?? 'cover') =>
    Video ? (
      <Video
        source={{ ...props, objectFit: fit }}
        videoRef={videoRef}
        style={{ width: '100%', height: '100%' }}
      />
    ) : props.poster ? (
      <Image
        source={{ uri: props.poster }}
        resizeMode={FIT[fit]}
        style={{ width: '100%', height: '100%', opacity: failed ? 0.6 : 1 }}
      />
    ) : null;
  if (props.composer && props.composition) {
    return props.composer({
      id: props.id,
      dataAttrs: props.dataAttrs,
      objectFit: props.objectFit,
      ambilight: props.ambilight,
      options: props.composition,
      style: props.style,
      picture,
      onPictureBounds: props.onPictureBounds,
    });
  }
  return (
    <View nativeID={props.id} style={[{ overflow: 'hidden' }, style]}>
      {picture()}
    </View>
  );
}
