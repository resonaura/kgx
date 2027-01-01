/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Box, KgxIcon, useKgxUi } from '@kgx/ui';
import { corners, px, rgba, SolidMaterial } from '@kgx/ir';
import { useTranslation } from '../../../locale/i18n.js';

export function dial(progress: number, playing: boolean, failed = false) {
  const fraction = Math.max(0, Math.min(0.999, Math.round(progress * 120) / 120));
  const theta = 2 * Math.PI * fraction;
  const end = [24 + 21 * Math.sin(theta), 24 - 21 * Math.cos(theta)]
    .map((x) => x.toFixed(2))
    .join(' ');
  const ring =
    fraction > 0
      ? '<path d="M24 3A21 21 0 ' +
        (fraction > 0.5 ? 1 : 0) +
        ' 1 ' +
        end +
        '" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/>'
      : '';
  const glyph = failed
    ? '<path d="M22 12h4v15h-4zM22 31h4v4h-4z"/>'
    : playing
      ? '<rect x="18" y="16" width="4.8" height="16" rx="1.4"/><rect x="25.2" y="16" width="4.8" height="16" rx="1.4"/>'
      : '<path d="M20 16Q18 15 18 17.5V30.5Q18 33 20 32L32 25.5Q34 24 32 22.5Z"/>';
  return { width: 48, height: 48, body: ring + '<g fill="currentColor">' + glyph + '</g>' };
}

export function AudioButton({
  size,
  playing = false,
  progress = 0,
  toggle,
  failed = false,
}: {
  readonly size: number;
  readonly playing?: boolean;
  readonly progress?: number;
  readonly toggle: () => void;
  readonly failed?: boolean;
}) {
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const edge = Math.min(size, Math.max(20, Math.round(size * (playing ? 0.56 : 0.4))));
  const at = px((size - edge) / 2);
  return (
    <Box
      role="button"
      tabIndex={0}
      dataKind="file-listen"
      ariaLabel={failed ? t('There is no preview of this file.') : playing ? t('Pause') : t('Play')}
      stopPropagation
      onPress={toggle}
      onPointerDownEvent={(event) => {
        event.stopPropagation?.();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          toggle();
        }
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { top: at, left: at },
          width: px(edge),
          height: px(edge),
          alignItems: 'center',
          justifyContent: 'center',
          display: 'flex',
        },
        corners: corners(edge / 2, 'round'),
        pointerEvents: 'auto',
        material: new SolidMaterial(rgba(139, 142, 150, viewport.reducedTransparency ? 1 : 0.51)),
        border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.77) },
        shadows: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: rgba(0, 0, 0, 0.22) }],
      }}
    >
      <KgxIcon
        size={Math.max(10, edge - 2)}
        icon={dial(progress, playing, failed)}
        color={rgba(255, 255, 255)}
      />
    </Box>
  );
}
