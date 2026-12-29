/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { KgxIcon, Pressable, Row } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';

/** One of the tabs of a window, with a button that closes it. */
export function TabButton({
  active,
  onChoose,
  onClose,
  children,
}: {
  readonly active: boolean;
  readonly onChoose: () => void;
  readonly onClose: () => void;
  /** The name of the tab. */
  readonly children: React.ReactNode;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Row
      gapPx={2}
      style={{
        layout: {
          flexGrow: 1,
          flexShrink: 1,
          minWidth: px(56),
          maxWidth: px(220),
          height: px(28),
          padding: insets(0, 4, 0, 10),
        },
        corners: corners(8),
        material: new SolidMaterial(active ? colorToken('textPrimary', 0.12) : transparentColor),
      }}
    >
      <Pressable
        role="tab"
        ariaSelected={active}
        onActivate={onChoose}
        style={{ layout: { flexGrow: 1, flexShrink: 1, minWidth: px(0) } }}
      >
        {children}
      </Pressable>
      <Pressable
        ariaLabel={t('Close Tab')}
        onActivate={onClose}
        style={{
          layout: {
            width: px(20),
            height: px(20),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          },
          corners: corners(6),
          opacity: active ? 0.8 : 0.45,
        }}
      >
        <KgxIcon name="close" size={12} />
      </Pressable>
    </Row>
  );
}
