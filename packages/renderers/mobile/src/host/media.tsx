/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useState, type ReactNode } from 'react';
import { Image, View, type ImageStyle } from 'react-native';
import type { HostImageProps, HostVideoProps, RenderContext } from '@kgx/host';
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
