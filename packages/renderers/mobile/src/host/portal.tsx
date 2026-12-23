/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BACK_STACK } from './back.js';
import { PressBubble, type PortalPort } from '@kgx/host';

/**
 * Puts a dialog over the whole app wherever in the page it was opened. The system's own window for
 * that keeps React contexts, hides the page behind it from a screen reader, and takes Back. What
 * only informs, such as a toast, stays in the page so that the page can still be touched.
 */
export function nativePortal(
  node: ReactNode,
  { modal = true, direction }: NonNullable<Parameters<PortalPort>[1]> = {},
): ReactNode {
  if (!modal) return <Floating>{node}</Floating>;
  return (
    <Modal
      transparent
      visible
      animationType="none"
      statusBarTranslucent
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape']}
      onRequestClose={() => void BACK_STACK.fire()}
    >
      <View
        accessibilityViewIsModal
        onAccessibilityEscape={BACK_STACK.fire}
        style={[StyleSheet.absoluteFill, direction && { direction }]}
      >
        <PressBubble.Provider value={null}>{node}</PressBubble.Provider>
      </View>
    </Modal>
  );
}

/**
 * Covers the window from wherever in the page this is, so that what is fixed to an edge of the
 * window is there and not at an edge of its parent. It lets touches through.
 *
 * iOS gives no touches to what is outside of its parent. An app whose notices have buttons puts
 * their provider at the root, where this moves nothing.
 */
function Floating({ children }: { readonly children: ReactNode }): ReactNode {
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const window = useWindowDimensions();
  const [at, setAt] = useState({ x: 0, y: 0 });
  const measure = () =>
    anchor.current?.measureInWindow((x, y) =>
      setAt((last) => (last.x === x && last.y === y ? last : { x, y })),
    );
  return (
    <View
      ref={anchor}
      collapsable={false}
      pointerEvents="box-none"
      onLayout={measure}
      style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, zIndex: 800 }}
    >
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: -at.x,
          top: -at.y,
          width: window.width,
          height: window.height,
        }}
      >
        {children}
      </View>
    </View>
  );
}
