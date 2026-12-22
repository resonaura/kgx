/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from 'react';
import { View } from 'react-native';
import { resolveColorToCss, type HostProgressiveBlurProps, type RenderContext } from '@kgx/host';
import { colorToken, normalizeMaterialIR, type UiStyleSpec } from '@kgx/ir';
import { useNativePorts, type NativeBackdropProps } from './ports.js';
import { nativeStyle } from './style.js';

const InsideSource = createContext(false);

let sources = 0;
const listeners = new Set<() => void>();
const count = (by: 1 | -1) => {
  sources += by;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const hasSource = () => sources > 0;

/** The page that glass beside it blurs, on a platform that has to be told which view that is. */
export function BackdropSource({ children }: { readonly children: ReactNode }): ReactNode {
  const { BackdropSource: Source } = useNativePorts();
  useEffect(() => {
    if (!Source) return;
    count(1);
    return () => count(-1);
  }, [Source]);
  if (!Source) return children;
  return (
    <InsideSource.Provider value={true}>
      <Source style={{ flex: 1 }}>{children}</Source>
    </InsideSource.Provider>
  );
}

/** The app's blur, if it can show anything here. A view cannot blur a picture that it is part of. */
function useBackdrop(): ComponentType<NativeBackdropProps> | undefined {
  const { Backdrop, BackdropSource: Source } = useNativePorts();
  const inside = useContext(InsideSource);
  const found = useSyncExternalStore(subscribe, hasSource, hasSource);
  return Source && (inside || !found) ? undefined : Backdrop;
}

/** The context to compile a surface's style in: without a blur to put behind it, glass is solid. */
export function useSurfaceContext(context: RenderContext): RenderContext {
  const blurred = useBackdrop() !== undefined || context.viewport.reducedTransparency;
  return useMemo(
    () =>
      blurred
        ? context
        : { ...context, viewport: { ...context.viewport, reducedTransparency: true } },
    [blurred, context],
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
  const Backdrop = useBackdrop();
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
  const Backdrop = useBackdrop();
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
