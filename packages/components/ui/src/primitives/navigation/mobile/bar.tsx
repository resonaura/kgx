/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, GradientMaterial, insets, pct, px, transparentColor } from '@kgx/ir';
import type { PersistentBarGlassConfig, UiMotionSpec } from '@kgx/ir';
import { useAdaptive } from '../../../adaptive/context.js';
import { useKgxUi } from '../../context.js';
import { Box } from '../../elements.js';
import { SegmentsEngine } from '../../kit/segments.js';
import type { TabBarItem } from '../../kit/tabbar.js';

/** Height of the capsule itself. */
export const FLOATING_TAB_BAR_HEIGHT_PX = 60;
const FADE_PX = 22;

/** Room under the capsule. The home indicator may overlap it a little, as system bars allow. */
export function floatingTabBarMargin(safeBottom: number): number {
  return safeBottom > 0 ? Math.max(10, safeBottom - 12) : 12;
}

export interface FloatingTabBarProps<T extends string = string> {
  readonly id?: string;
  readonly items: readonly TabBarItem<T>[];
  readonly value?: T | null;
  readonly defaultValue?: T | null;
  readonly 'aria-label'?: string;
  /** Steps back to give the page the attention. It stays readable and keeps its touch size. */
  readonly minimized?: boolean;
  readonly liquidGlass?: PersistentBarGlassConfig;
  readonly onValueChange?: (value: T) => void;
}

/**
 * The main places of an app in a glass capsule over the bottom of the page. The chosen place has a
 * pill; under a finger it lifts into a lens that slides over the others.
 */
export function FloatingTabBar<T extends string = string>({
  id,
  items,
  value,
  defaultValue,
  'aria-label': ariaLabel,
  minimized = false,
  liquidGlass,
  onValueChange,
}: FloatingTabBarProps<T>): React.ReactElement {
  const { viewport } = useKgxUi();
  const bottom = useAdaptive((environment) => environment.safeArea.bottom);
  const left = useAdaptive((environment) => environment.safeArea.left);
  const right = useAdaptive((environment) => environment.safeArea.right);
  const motion = React.useMemo<UiMotionSpec>(
    () => ({
      initial: false,
      animate: minimized && !viewport.reducedMotion ? { scale: 0.86, y: 5 } : { scale: 1, y: 0 },
      durationMs: viewport.reducedMotion ? 1 : 360,
      ease: [0.22, 1, 0.36, 1],
      originX: 0.5,
      originY: 1,
    }),
    [minimized, viewport.reducedMotion],
  );
  return (
    <Box
      dataKind="floating-tab-bar"
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), right: px(0), bottom: px(0) },
          zIndex: 40,
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          padding: insets(FADE_PX, 16 + right, floatingTabBarMargin(bottom), 16 + left),
        },
        pointerEvents: 'none',
      }}
    >
      {/* Text that passes the gap under the capsule fades instead of ending at the screen edge. */}
      <Box
        ariaHidden
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          material: new GradientMaterial(
            [
              { offset: 0, color: transparentColor },
              { offset: 1, color: colorToken('canvas', 0.82) },
            ],
            180,
            'linear',
          ),
          pointerEvents: 'none',
        }}
      />
      <Box
        motion={motion}
        style={{
          layout: { position: 'relative', width: pct(100), maxWidth: px(420) },
          pointerEvents: 'auto',
        }}
      >
        <SegmentsEngine<T>
          id={id}
          kind="tab-bar"
          variant="floating"
          items={items}
          value={value}
          defaultValue={defaultValue}
          aria-label={ariaLabel}
          liquidGlass={liquidGlass}
          style={{ layout: { width: pct(100) } }}
          onValueChange={onValueChange}
        />
      </Box>
    </Box>
  );
}
