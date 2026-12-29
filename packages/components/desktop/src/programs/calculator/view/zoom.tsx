/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { px } from '@kgx/ir';
import { Box, Button, KgxIcon } from '@kgx/ui';
import { useLocalize } from '../../../locale/i18n.js';

/** What a wheel says, within bounds: a mouse sends much at once and a touchpad little. */
export const wheelBy = ({
  deltaY,
  zooms,
}: {
  readonly deltaY: number;
  readonly zooms?: boolean;
}): number => Math.exp(Math.max(-60, Math.min(60, deltaY)) * (zooms ? 0.012 : 0.004));

/** For who has no wheel, and for who is lost. */
export function ZoomButtons({
  zoom,
  home,
}: {
  readonly zoom: (by: number) => void;
  readonly home: () => void;
}) {
  const localize = useLocalize();
  const buttons = [
    ['minus', 'Zoom Out', () => zoom(1.5)],
    ['home', 'Back to the Middle', home],
    ['plus', 'Zoom In', () => zoom(1 / 1.5)],
  ] as const;
  return (
    <Box
      dataKind="calculator-zoom"
      onPointerDownEvent={(event) => event.stopPropagation?.()}
      onWheelEvent={(event) => {
        event.preventDefault();
        event.stopPropagation?.();
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { right: px(8), bottom: px(8) },
          display: 'flex',
          direction: 'row',
          gap: px(6),
        },
        pointerEvents: 'auto',
      }}
    >
      {buttons.map(([icon, label, press]) => (
        <Button
          key={icon}
          size="sm"
          isIconOnly
          icon={<KgxIcon icon={icon} size={14} />}
          aria-label={localize(label)}
          title={localize(label)}
          onPress={press}
        />
      ))}
    </Box>
  );
}
