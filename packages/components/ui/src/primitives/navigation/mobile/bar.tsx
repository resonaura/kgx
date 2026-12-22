/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  transparentColor,
  type PersistentBarGlassConfig,
  type UiMotionSpec,
} from '@kgx/ir';
import { useAdaptive } from '../../../adaptive/context.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable } from '../../elements.js';
import { GlassRim } from '../../glass-rim.js';
import { KgxIcon } from '../../icons/lucide.js';
import { ProgressiveBlur } from '../../media.js';
import { drop, floatingMaterial } from '../../kit/rail/track.js';
import { SegmentsEngine } from '../../kit/segments.js';
import type { TabBarItem } from '../../kit/tabbar.js';

/** Height of the capsule itself. */
export const FLOATING_TAB_BAR_HEIGHT_PX = 60;
/** How far above the capsule the page starts to blur. */
const FADE_PX = 34;
/** The same slide a sidebar makes when it opens the pages of one thing. */
const SLIDE_MS = 320;
const SLIDE_EASE = [0.22, 1, 0.36, 1] as const;

/** Room under the capsule. The home indicator may overlap it a little, as system bars allow. */
export function floatingTabBarMargin(safeBottom: number): number {
  return safeBottom > 0 ? Math.max(10, safeBottom - 12) : 12;
}

/** The pages of one thing inside the app. They take the place of the main places while it is open. */
export interface NestedTabs {
  /** Names the pages, such as the thing they belong to. */
  readonly 'aria-label': string;
  readonly items: readonly TabBarItem[];
  readonly value: string | null;
  readonly backLabel: string;
  readonly onValueChange: (value: string) => void;
  readonly onBack: () => void;
}

export interface FloatingTabBarProps<T extends string = string> {
  readonly id?: string;
  readonly items: readonly TabBarItem<T>[];
  readonly value?: T | null;
  readonly defaultValue?: T | null;
  readonly 'aria-label'?: string;
  /** Slides in over the main places, with a button that leads back to them. */
  readonly nested?: NestedTabs;
  /** Steps back to give the page the attention. It stays readable and keeps its touch size. */
  readonly minimized?: boolean;
  readonly liquidGlass?: PersistentBarGlassConfig;
  readonly onValueChange?: (value: T) => void;
}

function BackButton({
  id,
  label,
  liquidGlass,
  onPress,
}: {
  readonly id?: string;
  readonly label: string;
  readonly liquidGlass?: PersistentBarGlassConfig;
  readonly onPress: () => void;
}): React.ReactElement {
  const ctx = useKgxUi();
  const dark = ctx.theme.mode === 'dark';
  return (
    <Pressable
      id={id}
      ariaLabel={label}
      dataKind="floating-tab-bar-back"
      onActivate={onPress}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(FLOATING_TAB_BAR_HEIGHT_PX),
          height: px(FLOATING_TAB_BAR_HEIGHT_PX),
          flexShrink: 0,
        },
        corners: corners(999, 'round'),
        transitionMs: 180,
        states: { pressed: { transform: { scale: 0.92 } } },
      }}
    >
      {/* Glass is a sibling of what lies on it, never its parent. */}
      <Box
        ariaHidden
        style={{
          layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
          material: floatingMaterial(ctx, liquidGlass ?? ctx.liquidGlass),
          border: { width: 1, style: 'solid', color: colorToken('materialEdge') },
          corners: corners(999, 'round'),
          shadows: [...drop(dark ? 0.34 : 0.14, 10, 30), ...drop(dark ? 0.22 : 0.08, 2, 6)],
          pointerEvents: 'none',
        }}
      >
        <GlassRim preset="circle" radiusPx={30} opacity={0.76} />
      </Box>
      <Box style={{ layout: { position: 'relative', zIndex: 1 }, pointerEvents: 'none' }}>
        <KgxIcon name="chevron-left" size={24} color={colorToken('textPrimary')} />
      </Box>
    </Pressable>
  );
}

/** One row of the bar, moved a whole width to a side while another row has its place. */
function Level({
  offsetPx,
  children,
}: {
  readonly offsetPx: number;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const away = offsetPx !== 0;
  return (
    <Box
      inert={away}
      ariaHidden={away || undefined}
      motion={{
        initial: false,
        animate: { x: offsetPx },
        durationMs: viewport.reducedMotion ? 1 : SLIDE_MS,
        ease: SLIDE_EASE,
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(8),
        },
        pointerEvents: away ? 'none' : 'auto',
      }}
    >
      {children}
    </Box>
  );
}

/**
 * What the page dissolves in on its way under the bar: blur that grows towards the edge of the
 * screen, and the colour of the canvas behind it. A top bar has the same, the other way up.
 */
function Curtain(): React.ReactElement {
  const { viewport } = useKgxUi();
  return (
    <Box
      ariaHidden
      dataKind="floating-tab-bar-curtain"
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 0 },
        pointerEvents: 'none',
      }}
    >
      {!viewport.reducedTransparency && (
        <ProgressiveBlur
          edge="bottom"
          maxRadius={18}
          start={0}
          style={{ layout: { position: 'absolute', inset: insets(0) } }}
        />
      )}
      <Box
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          material: new GradientMaterial(
            [
              { offset: 0, color: transparentColor },
              { offset: 0.5, color: colorToken('canvas', 0.5) },
              { offset: 1, color: colorToken('canvas', 0.94) },
            ],
            180,
            'linear',
          ),
        }}
      />
    </Box>
  );
}

const capsule = { layout: { flexGrow: 1, width: px(0), minWidth: px(0), maxWidth: px(420) } };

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
  nested,
  minimized = false,
  liquidGlass,
  onValueChange,
}: FloatingTabBarProps<T>): React.ReactElement {
  const { viewport } = useKgxUi();
  const width = useAdaptive((environment) => environment.container.width);
  const bottom = useAdaptive((environment) => environment.safeArea.bottom);
  const left = useAdaptive((environment) => environment.safeArea.left);
  const right = useAdaptive((environment) => environment.safeArea.right);
  // The pages that are leaving stay drawn until they are out of sight.
  const [leaving, setLeaving] = React.useState(nested);
  const [entered, setEntered] = React.useState(nested !== undefined);
  const open = nested !== undefined;
  React.useEffect(() => {
    if (nested) setLeaving(nested);
  }, [nested]);
  React.useEffect(() => {
    if (open) {
      // Drawn at the side first, so there is somewhere to slide in from.
      const frame = setTimeout(() => setEntered(true), 0);
      return () => clearTimeout(frame);
    }
    setEntered(false);
    const timer = setTimeout(() => setLeaving(undefined), viewport.reducedMotion ? 0 : SLIDE_MS);
    return () => clearTimeout(timer);
  }, [open, viewport.reducedMotion]);
  const shown = nested ?? leaving;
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
          padding: insets(FADE_PX, 16 + right, floatingTabBarMargin(bottom), 16 + left),
        },
        pointerEvents: 'none',
      }}
    >
      <Curtain />
      <Box
        motion={motion}
        style={{
          layout: {
            position: 'relative',
            width: pct(100),
            height: px(FLOATING_TAB_BAR_HEIGHT_PX),
          },
        }}
      >
        <Level offsetPx={open && entered ? -width : 0}>
          <Box style={capsule}>
            <SegmentsEngine<T>
              id={id}
              kind="tab-bar"
              variant="floating"
              items={items}
              value={value}
              defaultValue={defaultValue}
              aria-label={ariaLabel}
              liquidGlass={liquidGlass}
              onValueChange={onValueChange}
            />
          </Box>
        </Level>
        {shown && (
          <Level offsetPx={open && entered ? 0 : width}>
            <BackButton
              id={id && `${id}-back`}
              label={shown.backLabel}
              liquidGlass={liquidGlass}
              onPress={shown.onBack}
            />
            <Box style={capsule}>
              <SegmentsEngine
                id={id && `${id}-nested`}
                kind="tab-bar"
                variant="floating"
                items={shown.items}
                value={shown.value}
                aria-label={shown['aria-label']}
                liquidGlass={liquidGlass}
                onValueChange={shown.onValueChange}
              />
            </Box>
          </Level>
        )}
      </Box>
    </Box>
  );
}
