/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { HostMotionLayerHandle, ImperativeLayerValues } from '@kgx/host';
import { useKgxUi } from '../context.js';
import { Box, ScrollView, Stack } from '../elements.js';
import { GlassWithinContext } from '../kit/controllable.js';
import { createSpring, type Spring } from '../kit/spring.js';

const SIDEBAR_SPRING_STIFFNESS = 440;
const SIDEBAR_SPRING_DAMPING = 42;

function computeSidebarTrackLayer(progress: number, width: number): ImperativeLayerValues {
  const clamped = Math.max(0, Math.min(1, progress));
  return {
    width: clamped * width,
    opacity: clamped <= 0 ? 0 : Math.min(1, clamped / 0.35),
  };
}

/**
 * Spring-animated leading sidebar column for `NavigationSplitView`.
 * Clips smoothly along a spring width trajectory while keeping inner sidebar width fixed so text never reflows mid-transition.
 */
export function SplitSidebarColumn({
  open,
  width,
  header,
  side = 'leading',
  children,
}: {
  readonly open: boolean;
  readonly width: number;
  readonly header?: React.ReactNode;
  readonly side?: 'leading' | 'trailing';
  readonly children: React.ReactNode;
}): React.ReactElement | null {
  const { viewport } = useKgxUi();
  const [mounted, setMounted] = React.useState(open);
  if (open && !mounted) {
    setMounted(true);
  }

  const reducedMotionRef = React.useRef(viewport.reducedMotion);
  reducedMotionRef.current = viewport.reducedMotion;
  const targetOpenRef = React.useRef(open);
  targetOpenRef.current = open;
  const widthRef = React.useRef(width);
  widthRef.current = width;
  const trackLayerRef = React.useRef<HostMotionLayerHandle | null>(null);

  const springRef = React.useRef<Spring | null>(null);
  if (!springRef.current) {
    springRef.current = createSpring(
      open ? 1 : 0,
      SIDEBAR_SPRING_STIFFNESS,
      SIDEBAR_SPRING_DAMPING,
      (value) => {
        trackLayerRef.current?.set(computeSidebarTrackLayer(value, widthRef.current));
        if (!targetOpenRef.current && value <= 1e-4) {
          setMounted(false);
        }
      },
      () => reducedMotionRef.current,
    );
  }

  React.useEffect(() => () => springRef.current?.stop(), []);

  React.useLayoutEffect(() => {
    const spring = springRef.current;
    if (!spring) return;
    if (viewport.reducedMotion) {
      spring.set(open ? 1 : 0, true);
      if (!open) setMounted(false);
      return;
    }
    if (!mounted && !open) return;
    spring.paint();
    spring.set(open ? 1 : 0, false);
  }, [open, width, mounted, viewport.reducedMotion]);

  if (!mounted) return null;

  const currentProgress = springRef.current.value;
  const initialLayer = computeSidebarTrackLayer(currentProgress, width);

  return (
    <Box
      ariaHidden={!open}
      dataAttrs={{ slot: 'navigation-split-sidebar-track' }}
      motionLayer={initialLayer}
      motionLayerRef={trackLayerRef}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          justifyContent: side === 'trailing' ? 'start' : 'end',
          alignItems: 'stretch',
          width: px(initialLayer.width ?? width),
          flexShrink: 0,
          minHeight: px(0),
          overflow: 'hidden',
        },
        ...(open ? {} : { pointerEvents: 'none' }),
      }}
    >
      <GlassWithinContext.Provider value={true}>
        <Stack
          gapPx={0}
          dataAttrs={{ slot: 'navigation-split-sidebar' }}
          style={{
            layout: {
              width: px(width),
              flexShrink: 0,
              minHeight: px(0),
              overflow: 'hidden',
            },
            material: new SolidMaterial(
              colorToken(viewport.reducedTransparency ? 'surfaceSecondary' : 'glassSidebar'),
            ),
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides:
                side === 'trailing'
                  ? { left: { width: 1, color: colorToken('borderSubtle') } }
                  : { right: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          {header !== undefined && (
            <Box
              dataAttrs={{ slot: 'navigation-split-sidebar-header' }}
              style={{
                layout: {
                  width: pct(100),
                  flexShrink: 0,
                  padding: insets(10, 10, 4, 10),
                },
              }}
            >
              {header}
            </Box>
          )}
          <ScrollView
            style={{
              layout: {
                width: pct(100),
                flexGrow: 1,
                minHeight: px(0),
                padding: header !== undefined ? insets(8, 10, 10, 10) : insets(10),
              },
            }}
          >
            {children}
          </ScrollView>
        </Stack>
      </GlassWithinContext.Provider>
    </Box>
  );
}
