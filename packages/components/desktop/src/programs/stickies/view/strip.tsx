/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Text } from '@kgx/ui';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { useTranslation } from '../../../locale/i18n.js';
import type { Sticky } from '../library/types.js';
import { STRIP } from '../library/types.js';
import { tintOf } from './paper.js';

const sign = (path: string) => ({
  body: `<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" d="${path}"/>`,
  width: 24,
  height: 24,
});
const SIGNS = {
  close: sign('M4 4H20V20H4Z'),
  fit: sign('M4 4H20V20H4ZM4 13H13V20'),
  roll: sign('M4 17L12 7L20 17Z'),
  open: sign('M4 7L12 17L20 7Z'),
};

function Sign({
  label,
  icon,
  active,
  onPress,
}: {
  readonly label: string;
  readonly icon: (typeof SIGNS)[keyof typeof SIGNS];
  readonly active: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(20),
          height: px(20),
          flexShrink: 0,
        },
        corners: corners(6, 'round'),
        opacity: active ? 0.7 : 0.35,
        material: new SolidMaterial(transparentColor),
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.1)) } },
      }}
    >
      <KgxIcon icon={icon} size={11} color={colorToken('textPrimary')} />
    </Pressable>
  );
}

const AGAIN = 420;

/** The top of a note. Two presses on it roll the note up, or open it again. */
export function Strip({
  sticky,
  title,
  active,
  onClose,
  onRoll,
  onFit,
}: {
  readonly sticky: Sticky;
  readonly title: string;
  readonly active: boolean;
  readonly onClose: () => void;
  readonly onRoll: () => void;
  readonly onFit: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const last = React.useRef({ at: 0, x: 0, y: 0 });
  const press = ({ button, clientX: x, clientY: y }: HostSurfacePointerEvent): void => {
    if (button !== 0) return;
    const { at, x: beforeX, y: beforeY } = last.current;
    const now = Date.now();
    const again = now - at < AGAIN && Math.abs(x - beforeX) < 5 && Math.abs(y - beforeY) < 5;
    last.current = { at: again ? 0 : now, x, y };
    if (again) onRoll();
  };
  return (
    <Box
      dataKind="sticky-title"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(2),
          width: pct(100),
          height: px(STRIP),
          padding: insets(0, 8),
          flexShrink: 0,
        },
        material: new SolidMaterial(tintOf(sticky.paper, sticky.rolled ? 0.4 : 0.7)),
      }}
    >
      <Sign label={t('Delete Note')} icon={SIGNS.close} active={active} onPress={onClose} />
      <Box
        onPointerDownEvent={press}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            flexGrow: 1,
            minWidth: px(0),
            height: pct(100),
          },
        }}
      >
        {sticky.rolled && (
          <Text
            size={11.5}
            weight={500}
            tone="primary"
            style={{ layout: { minWidth: px(0) }, typography: { truncate: true } }}
          >
            {title}
          </Text>
        )}
      </Box>
      {!sticky.rolled && (
        <Sign label={t('Fit to Text')} icon={SIGNS.fit} active={active} onPress={onFit} />
      )}
      <Sign
        label={t(sticky.rolled ? 'Expand' : 'Collapse')}
        icon={sticky.rolled ? SIGNS.open : SIGNS.roll}
        active={active}
        onPress={onRoll}
      />
    </Box>
  );
}
