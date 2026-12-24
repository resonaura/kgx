/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * The native views of `@kgx/glass` over those of Expo: glass that bends, blur that grows, and lists
 * that fade at their ends. An app calls `registerGlassPorts()` once before it renders, and leaves
 * out `registerExpoPorts()`.
 */

import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { FadeView, ProgressiveView, SheetView, SourceView } from '@kgx/glass';
import { DEFAULT_LIQUID_GLASS_SETTINGS } from '@kgx/ir';
import { registerExpoPorts } from './expo.js';
import {
  registerReactNativePorts,
  type NativeBackdropProps,
  type NativeProgressiveBlurProps,
} from './host/ports.js';

/** What bends has to stay recognizable. The clear glass of iOS hardly blurs either. */
const LENS_BLUR_PX = 6;

function Sheet({ radius, glass, cornerRadius, tint, style }: NativeBackdropProps): ReactNode {
  if (!SheetView) return null;
  const { edgeWidth, refractionStrength, dispersion, saturation } = DEFAULT_LIQUID_GLASS_SETTINGS;
  return (
    <View style={style}>
      {glass ? (
        <SheetView
          sigma={Math.min(LENS_BLUR_PX, radius)}
          cornerRadius={cornerRadius}
          bevel={edgeWidth}
          refraction={refractionStrength}
          dispersion={dispersion}
          saturation={saturation}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <SheetView sigma={radius} style={StyleSheet.absoluteFill} />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />
    </View>
  );
}

function Progressive({ radius, start, edge, dark, style }: NativeProgressiveBlurProps): ReactNode {
  return (
    ProgressiveView && (
      <ProgressiveView
        sigma={radius}
        start={start}
        fromTop={edge === 'top'}
        {...(Platform.OS === 'ios' ? { dark } : {})}
        style={style}
      />
    )
  );
}

/** A TV, whose graphics are slow, keeps the plain blur. */
export function registerGlassPorts(): void {
  registerExpoPorts();
  if (FadeView) registerReactNativePorts({ ScrollFade: FadeView });
  if (Platform.isTV) return;
  if (ProgressiveView) registerReactNativePorts({ ProgressiveBlur: Progressive });
  if (SheetView && SourceView)
    registerReactNativePorts({ Backdrop: Sheet, InnerBackdrop: Sheet, BackdropSource: SourceView });
}
