/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useState, type ReactNode } from 'react';
import { Image, View, type ImageStyle } from 'react-native';
import { toSrgbCss, type HostImageProps, type HostVideoProps, type RenderContext } from '@kgx/host';
import { SvgXml } from 'react-native-svg';
import { useNativePorts } from './ports.js';
import { nativeStyle } from './style.js';

const ASPECT = { cover: 'xMidYMid slice', contain: 'xMidYMid meet', fill: 'none' } as const;
const SVG = /^data:image\/svg\+xml((?:;[\w=-]+)*),/i;

/** A drawing scales as a picture does only when it says what its own size is. */
function withViewBox(xml: string): string {
  const root = /<svg\b[^>]*>/i.exec(xml)?.[0];
  if (!root || /\sviewBox=/i.test(root)) return xml;
  const [width, height] = ['width', 'height'].map(
    (name) => new RegExp(`\\s${name}=["']([\\d.]+)(?:px)?["']`, 'i').exec(root)?.[1],
  );
  return width && height
    ? xml.replace(root, root.replace(/^<svg/i, `<svg viewBox="0 0 ${width} ${height}"`))
    : xml;
}

/** The drawing inside a data address. The platforms' own image views do not read SVG. */
function svgOf(src: string | undefined): string | undefined {
  const head = src && SVG.exec(src);
  if (!head) return undefined;
  const body = src.slice(head[0].length);
  try {
    return withViewBox(
      head[1]?.endsWith(';base64') ? globalThis.atob(body) : decodeURIComponent(body),
    );
  } catch {
    return undefined;
  }
}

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
    ? `drop-shadow(${dropShadow.offsetX}px ${dropShadow.offsetY}px ${dropShadow.blurRadius}px ${toSrgbCss(dropShadow.color)})`
    : undefined;
  const { onVisualSample } = props;
  // Pixels are not readable here. Saying so once lets a component use its own fallback colours.
  useEffect(() => onVisualSample?.(null), [onVisualSample, props.src]);
  const vector = svgOf(props.src);
  if (vector)
    return (
      <SvgXml
        xml={vector}
        width="100%"
        height="100%"
        preserveAspectRatio={ASPECT[props.objectFit ?? 'cover']}
        accessible={!props.ariaHidden && Boolean(props.alt)}
        accessibilityLabel={props.alt}
        role={props.alt ? 'img' : undefined}
        importantForAccessibility={props.ariaHidden || !props.alt ? 'no-hide-descendants' : 'auto'}
        style={[{ overflow: 'hidden' }, nativeStyle(props.style, context)]}
      />
    );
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
