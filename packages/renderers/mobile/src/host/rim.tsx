/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useMemo, useState, type ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { getGlassRimPreset, renderGlassRimNineSlice } from '@kgx/ir';
import type { HostGlassRimProps, RenderContext } from '@kgx/host';
import { encodePng } from './png.js';

interface RimTexture {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
  readonly sliceX: number;
  readonly sliceY: number;
}

const PILL_RADIUS = 100;
const CACHE_LIMIT = 64;
const cache = new Map<string, RimTexture>();

/** The rim every renderer draws, from the same analytical light model, as a nine-slice texture. */
function rimTexture(
  props: HostGlassRimProps,
  radius: number,
  capsule: boolean,
  dark: boolean,
  scale: number,
): RimTexture {
  const preset = getGlassRimPreset(props.preset ?? 'card');
  const key = `${preset.name}:${radius}:${capsule}:${dark}:${scale}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const raster = renderGlassRimNineSlice({
    radius,
    scale,
    isDark: dark,
    roundCorner: capsule,
    continuousSuperellipse: !capsule && props.continuous !== false,
    maxSliceYPts: radius,
    refPlateDark: capsule ? 0.15 : preset.refPlateDark,
    refPlateLight: capsule ? 0.74 : preset.refPlateLight,
    strength: capsule ? 0.94 : preset.strength,
  });
  const texture = {
    uri: encodePng(raster.width, raster.height, raster.pixels),
    width: raster.totalWidthPts,
    height: raster.totalHeightPts,
    sliceX: raster.sliceXPts,
    sliceY: raster.sliceYPts,
  };
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value ?? '');
  cache.set(key, texture);
  return texture;
}

/** One cell of the nine: a window onto the texture, stretched along the straight edges. */
function Slice({
  texture,
  source,
  target,
}: {
  readonly texture: RimTexture;
  readonly source: readonly [x: number, y: number, width: number, height: number];
  readonly target: readonly [x: number, y: number, width: number, height: number];
}) {
  const [sx, sy, sw, sh] = source;
  const [x, y, width, height] = target;
  if (width <= 0 || height <= 0 || sw <= 0 || sh <= 0) return null;
  const scaleX = width / sw;
  const scaleY = height / sh;
  return (
    <View style={{ position: 'absolute', left: x, top: y, width, height, overflow: 'hidden' }}>
      <Image
        source={{ uri: texture.uri }}
        resizeMode="stretch"
        fadeDuration={0}
        style={{
          position: 'absolute',
          left: -sx * scaleX,
          top: -sy * scaleY,
          width: texture.width * scaleX,
          height: texture.height * scaleY,
        }}
      />
    </View>
  );
}

export function NativeGlassRim({
  props,
  context,
}: {
  readonly props: HostGlassRimProps;
  readonly context: RenderContext;
}): ReactNode {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const dark = context.theme.mode === 'dark';
  const wanted = props.radiusPx ?? getGlassRimPreset(props.preset ?? 'card').radius;
  const half = Math.min(size.width, size.height) / 2;
  const capsule = wanted >= PILL_RADIUS || (half > 0 && wanted >= half);
  const radius = Math.max(4, Math.round(half > 0 ? Math.min(wanted, half) : wanted));
  const scale = Math.min(3, Math.max(1, Math.round(context.viewport.dpr)));
  const texture = useMemo(
    () => (half > 0 ? rimTexture(props, radius, capsule, dark, scale) : undefined),
    [half, props, radius, capsule, dark, scale],
  );
  if (context.viewport.reducedTransparency || context.viewport.highContrast) return null;
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ width: layout.width, height: layout.height })
      }
      style={[
        StyleSheet.absoluteFill,
        { pointerEvents: 'none', opacity: props.opacity ?? 1, zIndex: props.zIndex ?? 1 },
      ]}
    >
      {texture ? <Slices texture={texture} width={size.width} height={size.height} /> : null}
    </View>
  );
}

function Slices({
  texture,
  width,
  height,
}: {
  readonly texture: RimTexture;
  readonly width: number;
  readonly height: number;
}) {
  const cornerX = Math.min(texture.sliceX, width / 2);
  const cornerY = Math.min(texture.sliceY, height / 2);
  const column = [
    [0, texture.sliceX, 0, cornerX],
    [texture.sliceX, texture.width - 2 * texture.sliceX, cornerX, width - 2 * cornerX],
    [texture.width - texture.sliceX, texture.sliceX, width - cornerX, cornerX],
  ] as const;
  const row = [
    [0, texture.sliceY, 0, cornerY],
    [texture.sliceY, texture.height - 2 * texture.sliceY, cornerY, height - 2 * cornerY],
    [texture.height - texture.sliceY, texture.sliceY, height - cornerY, cornerY],
  ] as const;
  return row.flatMap(([sy, sh, y, h], line) =>
    column.map(([sx, sw, x, w], index) =>
      // The middle cell is empty by definition: a rim has no fill.
      line === 1 && index === 1 ? null : (
        <Slice
          key={`${line}:${index}`}
          texture={texture}
          source={[sx, sy, sw, sh]}
          target={[x, y, w, h]}
        />
      ),
    ),
  );
}
