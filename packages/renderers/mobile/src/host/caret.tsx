/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import {
  assignRef,
  resolveCaretCssColor,
  type HostCaretProps,
  type RenderContext,
} from '@kgx/host';
import { fitCaret, mergeCaretStyle } from '@kgx/ir';

/** The caret of the app as a view: its size, colour and motion, without the halo of the others. */
export function NativeCaret({
  props: { fontSize, lineHeight, beat = 0, caretRef },
  context,
}: {
  readonly props: HostCaretProps;
  readonly context: RenderContext;
}) {
  const caret = mergeCaretStyle(context.caret);
  const { animation, periodMs, minOpacity } = caret;
  const { scale, rise, height } = fitCaret(caret.fit, fontSize, lineHeight);
  const width = caret.width * scale;
  const opacity = useRef(new Animated.Value(1)).current;
  const still = context.viewport.reducedMotion || animation === 'steady';
  useEffect(() => {
    opacity.setValue(1);
    if (still) return undefined;
    const half = periodMs / 2;
    const to = (toValue: number) =>
      Animated.timing(opacity, {
        toValue,
        ...(animation === 'pulse'
          ? { duration: half, easing: Easing.inOut(Easing.ease) }
          : { duration: 0, delay: half }),
        useNativeDriver: true,
      });
    const loop = Animated.loop(
      Animated.sequence([to(animation === 'pulse' ? minOpacity : 0), to(1)]),
    );
    loop.start();
    return () => loop.stop();
  }, [animation, beat, minOpacity, opacity, periodMs, still]);
  return (
    <View
      ref={(node) => assignRef(caretRef, node)}
      style={{ width: 0, height: lineHeight, flexShrink: 0 }}
    >
      <Animated.View
        style={{
          position: 'absolute',
          left: -width / 2,
          top: rise,
          width,
          height,
          borderRadius: (caret.radius ?? caret.width / 2) * scale,
          backgroundColor: resolveCaretCssColor(context.caret, context.theme, false),
          opacity,
        }}
      />
    </View>
  );
}
