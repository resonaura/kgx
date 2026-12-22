/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { BACK_STACK } from './back.js';

/**
 * Puts a dialog over the whole app wherever in the page it was opened. The system's own window for
 * that keeps React contexts, hides the page behind it from a screen reader, and takes Back. What
 * only informs, such as a toast, stays in the page so that the page can still be touched.
 */
export function nativePortal(
  node: ReactNode,
  { modal = true }: { readonly modal?: boolean } = {},
): ReactNode {
  if (!modal) return node;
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
        style={StyleSheet.absoluteFill}
      >
        {node}
      </View>
    </Modal>
  );
}
