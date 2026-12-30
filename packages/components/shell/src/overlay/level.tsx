/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Glass, KgxIcon, Text, useKgxUi, useSay } from '@kgx/ui';
import { VolumeIcon } from '../symbols.js';

export interface LevelDisplayProps {
  readonly kind: 'volume' | 'brightness' | 'keyboard-brightness';
  /** 0 to 100. */
  readonly value: number;
  readonly muted?: boolean;
  /** Where the sound goes, or which screen it is. */
  readonly detail?: string;
  readonly open: boolean;
}

/** What shows for a moment when a key changes the volume or the brightness. */
export function LevelDisplay({
  kind,
  value,
  muted = false,
  detail,
  open,
}: LevelDisplayProps): React.ReactElement {
  const t = useSay();
  const still = useKgxUi().viewport.reducedMotion;
  const level = muted ? 0 : Math.max(0, Math.min(100, value));
  const name = t(
    kind === 'volume'
      ? 'Volume'
      : kind === 'keyboard-brightness'
        ? 'Keyboard Brightness'
        : 'Brightness',
  );
  return (
    <Box
      role="status"
      ariaLive="polite"
      ariaLabel={open ? `${name}, ${muted ? t('muted') : `${Math.round(level)}%`}` : undefined}
      motion={{
        initial: false,
        animate: { opacity: open ? 1 : 0, y: open || still ? 0 : -8 },
        durationMs: open ? 120 : 260,
      }}
      style={{ layout: { width: px(290) }, pointerEvents: 'none' }}
    >
      <Glass
        ariaHidden
        paddingPx={0}
        radiusPx={18}
        style={{
          layout: { padding: insets(10, 14, 14, 14), gap: px(8) },
          shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 30, color: colorToken('shadow') }],
        }}
      >
        <Text tone="primary" size={13} weight={600}>
          {detail ?? name}
        </Text>
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(10) },
            typography: { color: colorToken('textPrimary') },
          }}
        >
          {kind === 'volume' ? (
            <VolumeIcon level={level} size={18} />
          ) : (
            <KgxIcon name={kind === 'keyboard-brightness' ? 'keyboard' : 'sun'} size={17} />
          )}
          <Box
            style={{
              layout: {
                flexGrow: 1,
                minWidth: px(0),
                height: px(6),
                position: 'relative',
                overflow: 'hidden',
              },
              corners: corners(999, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.18)),
            }}
          >
            <Box
              motion={{
                initial: false,
                animate: { scaleX: level / 100 },
                durationMs: still ? 0 : 90,
                originX: 0,
              }}
              style={{
                layout: { position: 'absolute', inset: insets(0) },
                material: new SolidMaterial(colorToken('textPrimary', 0.92)),
              }}
            />
          </Box>
        </Box>
      </Glass>
    </Box>
  );
}
