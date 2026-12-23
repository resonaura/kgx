/* SPDX-License-Identifier: Apache-2.0. */
import { useKgxUi } from '../../context.js';
import { useRetroLook } from '../../../tokens/retro.js';
import { usePlatformControlSize } from '../controllable.js';
export function useMenuMetrics() {
  const size = usePlatformControlSize();
  const { design } = useKgxUi();
  const retro = useRetroLook();
  if (retro) {
    return {
      compact: true,
      radius: retro.radii.panel,
      row:
        retro.kind === 'classic'
          ? 20
          : retro.kind === 'luna'
            ? 22
            : retro.kind === 'aero'
              ? 24
              : 30,
      width: retro.kind === 'classic' ? 164 : 188,
    };
  }
  const compact = size === 'sm' && (!design || design.resolved.theme.family === 'mizu');
  return { compact, radius: compact ? 13 : 20, row: compact ? 24 : 32, width: compact ? 156 : 200 };
}
