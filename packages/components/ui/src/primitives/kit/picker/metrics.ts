/* SPDX-License-Identifier: Apache-2.0. */
import { useKgxUi } from '../../context.js';
import { usePlatformControlSize } from '../controllable.js';
export function useMenuMetrics() {
  const size = usePlatformControlSize();
  const { design } = useKgxUi();
  const compact = size === 'sm' && (!design || design.resolved.theme.family === 'mizu');
  return { compact, radius: compact ? 13 : 20, row: compact ? 24 : 32, width: compact ? 156 : 200 };
}
