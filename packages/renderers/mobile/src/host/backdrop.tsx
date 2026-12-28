/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { View, type ViewStyle } from 'react-native';
import type { HostProgressiveBlurProps, HostVariableBlurProps, RenderContext } from '@kgx/host';
import {
  colorToken,
  GradientMaterial,
  normalizeMaterialIR,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { gradient } from './paint/gradient.js';
import { useNativePorts } from './ports.js';
import { nativeStyle } from './style.js';

const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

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

/** Whether a view here can blur what is behind it. A view cannot see a picture it is part of. */
function useSight(): { readonly inside: boolean; readonly page: boolean } {
  const { BackdropSource: Source } = useNativePorts();
  const inside = useContext(InsideSource);
  const found = useSyncExternalStore(subscribe, hasSource, hasSource);
  return { inside, page: !Source || (found && !inside) };
}

export interface Glass {
  /** The context to compile the style in: without a blur to put behind it, glass is solid. */
  readonly surface: RenderContext;
  /** A compiled box without the tint, which `backdrop` draws over the blur. */
  clear(box: ViewStyle): ViewStyle;
  /** The blur of the surface. `box` is the compiled style that has the tint. */
  backdrop(box: ViewStyle): ReactNode;
}

/** The blur a surface asks for behind itself, when the app supplied a view that can do it. */
export function useGlass(style: UiStyleSpec | undefined, context: RenderContext): Glass {
  const { Backdrop: Outer, InnerBackdrop: Inner } = useNativePorts();
  const { inside, page } = useSight();
  const { reducedTransparency } = context.viewport;
  const material = normalizeMaterialIR(style?.material);
  const lens = material?.kind === 'shader';
  const radius = (lens || material?.kind === 'backdrop' ? material.backdrop?.blurRadius : 0) ?? 0;
  const Backdrop = page ? Outer : inside && lens ? Inner : undefined;
  const solid = !Backdrop && !reducedTransparency;
  const surface = useMemo(
    () =>
      solid
        ? { ...context, viewport: { ...context.viewport, reducedTransparency: true } }
        : context,
    [context, solid],
  );
  if (!Backdrop || radius <= 0 || reducedTransparency)
    return { surface, clear: (box) => box, backdrop: () => null };
  const { corners } = style ?? {};
  return {
    surface,
    clear: (box) => ({ ...box, backgroundColor: undefined }),
    backdrop: ({ backgroundColor }) => (
      <View
        aria-hidden
        style={{
          ...FILL,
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
          glass={lens}
          cornerRadius={corners?.topLeft ?? 0}
          dark={context.theme.mode === 'dark'}
          tint={typeof backgroundColor === 'string' ? backgroundColor : 'transparent'}
          style={FILL}
        />
      </View>
    ),
  };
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
  const { Backdrop, ProgressiveBlur } = useNativePorts();
  const { inside, page } = useSight();
  const { reducedTransparency } = context.viewport;
  const start = Math.max(0, Math.min(1, props.start));
  const box = nativeStyle(props.style, context);
  if (ProgressiveBlur && (page || inside) && !reducedTransparency)
    return (
      <View aria-hidden style={[box, { pointerEvents: 'none' }]}>
        <ProgressiveBlur
          radius={props.maxRadius}
          start={start}
          edge={props.edge === 'top' ? 'top' : 'bottom'}
          dark={context.theme.mode === 'dark'}
          style={FILL}
        />
      </View>
    );
  if (Backdrop && page && !reducedTransparency)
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
              tint="transparent"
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
  const fade = new GradientMaterial(
    [
      { offset: start, color: transparentColor },
      { offset: 1, color: colorToken('backdropFallback') },
    ],
    props.edge === 'top' ? 0 : 180,
  );
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[
        box,
        {
          pointerEvents: 'none',
          backgroundImage: gradient(fade.toIR(), context),
        },
      ]}
    />
  );
}

/**
 * React Native fallback for `VariableBlur` (React Native views do not expose arbitrary SDF
 * variable-radius backdrop masks; renders a soft blurred backdrop inset to the core box when
 * `Backdrop` is registered, or a subtle translucent scrim otherwise).
 */
export function NativeVariableBlur({
  props,
  context,
}: {
  readonly props: HostVariableBlurProps;
  readonly context: RenderContext;
}): ReactNode {
  const { Backdrop } = useNativePorts();
  const { page } = useSight();
  const { reducedTransparency } = context.viewport;
  const box = nativeStyle(props.style, context);
  const left = props.bleed?.left ?? props.spread;
  const top = props.bleed?.top ?? props.spread;
  const right = props.bleed?.right ?? props.spread;
  const bottom = props.bleed?.bottom ?? props.spread;
  const dark = context.theme.mode === 'dark';
  const scrim = props.scrimOpacity ?? 0.1;
  const tint = dark ? `rgba(10,10,14,${scrim})` : `rgba(248,248,252,${scrim})`;
  const inner = {
    position: 'absolute' as const,
    left,
    top,
    right,
    bottom,
    borderRadius: props.cornerRadius ?? 28,
    overflow: 'hidden' as const,
  };
  if (Backdrop && page && !reducedTransparency) {
    return (
      <View aria-hidden style={[box, { pointerEvents: 'none' }]}>
        <View style={inner}>
          <Backdrop
            radius={props.maxRadius}
            glass={false}
            cornerRadius={props.cornerRadius ?? 28}
            dark={dark}
            tint={tint}
            style={FILL}
          />
        </View>
      </View>
    );
  }
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[box, { pointerEvents: 'none' }]}
    >
      <View style={[inner, { backgroundColor: tint }]} />
    </View>
  );
}
