/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostMotionLayerHandle, ImperativeLayerValues } from '@kgx/host';
import { resolveWindowColors } from '../../tokens/window.js';
import { useKgxUi } from '../context.js';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Row, Stack, Pressable, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useControllable } from '../kit/controllable.js';
import { createSpring, type Spring } from '../kit/spring.js';
import { NavigationSidebar, type NavigationSidebarProps, type SidebarBackdrop } from './sidebar.js';
import { useSay } from '../provider/language.js';

const SIDEBAR_SPRING_STIFFNESS = 440;
const SIDEBAR_SPRING_DAMPING = 42;

const INACTIVE_BACKDROP: SidebarBackdrop = {
  subscribe: () => () => {},
  getSnapshot: () => false,
  update: () => {},
  dispose: () => {},
};

function computeTrackLayer(progress: number, width: number): ImperativeLayerValues {
  const clamped = Math.max(0, Math.min(1, progress));
  return {
    width: clamped * width,
    opacity: clamped <= 0 ? 0 : Math.min(1, clamped / 0.35),
  };
}

export interface SidebarLayoutProps {
  readonly sidebar?: NavigationSidebarProps;
  /** Controls whether the sidebar column is expanded (defaults to `true` when `sidebar` is provided). */
  readonly sidebarOpen?: boolean;
  readonly defaultSidebarOpen?: boolean;
  readonly onSidebarOpenChange?: (open: boolean) => void;
  /**
   * Whether a narrow layout shows either the sidebar or the content, with its own button between
   * them. False for a program that decides itself when its sidebar is there.
   */
  readonly collapses?: boolean;
  readonly height?: number;
  readonly style?: UiStyleSpec;
  readonly toolbar?: (toggle: React.ReactNode) => React.ReactNode;
  readonly children?: React.ReactNode;
}

/** A window split with a transparent sidebar region and a separately painted detail pane. */
export function SidebarLayout({
  sidebar,
  sidebarOpen,
  defaultSidebarOpen = true,
  onSidebarOpenChange,
  collapses = true,
  toolbar,
  children,
  height,
  style,
}: SidebarLayoutProps) {
  const t = useSay();
  const { theme, design, viewport } = useKgxUi();
  const framed = design?.resolved.component('window').slot('frame').state === 'bound';
  const colors = resolveWindowColors(theme);
  const [width, setWidth] = React.useState(830);
  const [reveal, toggle] = React.useState(false);
  const [open] = useControllable(sidebarOpen, defaultSidebarOpen, onSidebarOpenChange);

  const lastSidebarRef = React.useRef<NavigationSidebarProps | undefined>(sidebar);
  if (sidebar) lastSidebarRef.current = sidebar;

  const compact = collapses && width < 620;
  const desiredOpen = Boolean(sidebar) && (compact ? reveal : open);
  const [mounted, setMounted] = React.useState(desiredOpen);
  if (desiredOpen && !mounted) setMounted(true);

  const activeSidebar = sidebar ?? (mounted ? lastSidebarRef.current : undefined);
  const targetWidth = activeSidebar
    ? compact
      ? width
      : (activeSidebar.width ?? (width < 840 ? 166 : 224))
    : 0;

  const rawBackdrop = sidebar?.backdrop ?? lastSidebarRef.current?.backdrop;
  const backdropHost = typeof rawBackdrop === 'object' ? rawBackdrop : undefined;
  const subscribeBackdrop = React.useCallback(
    (fn: () => void) => backdropHost?.subscribe(fn) ?? (() => {}),
    [backdropHost],
  );
  const snapshotBackdrop = React.useCallback(
    () => backdropHost?.getSnapshot() ?? activeSidebar?.backdrop === true,
    [backdropHost, activeSidebar?.backdrop],
  );
  const backdropReady = React.useSyncExternalStore(
    subscribeBackdrop,
    snapshotBackdrop,
    () => false,
  );
  const dark = theme.mode === 'dark';
  const enabled = !viewport.reducedTransparency;
  const systemBackdrop = enabled && mounted && targetWidth > 0 && backdropReady;

  const darkRef = React.useRef(dark);
  darkRef.current = dark;
  const enabledRef = React.useRef(enabled);
  enabledRef.current = enabled;
  const hostRef = React.useRef(backdropHost);
  hostRef.current = backdropHost;
  const lastSyncRef = React.useRef<{
    host: SidebarBackdrop | undefined;
    w: number;
    dark: boolean;
  }>({ host: undefined, w: -1, dark: false });

  const syncBackdrop = React.useCallback((pxWidth: number) => {
    const host = hostRef.current;
    if (!host) return;
    const w = enabledRef.current ? Math.max(0, Math.round(pxWidth)) : 0;
    const d = darkRef.current;
    if (
      lastSyncRef.current.host === host &&
      lastSyncRef.current.w === w &&
      lastSyncRef.current.dark === d
    ) {
      return;
    }
    lastSyncRef.current = { host, w, dark: d };
    host.update(w, d);
  }, []);

  React.useEffect(() => () => backdropHost?.dispose(), [backdropHost]);

  const reducedMotionRef = React.useRef(viewport.reducedMotion);
  reducedMotionRef.current = viewport.reducedMotion;
  const desiredOpenRef = React.useRef(desiredOpen);
  desiredOpenRef.current = desiredOpen;
  const targetWidthRef = React.useRef(targetWidth);
  targetWidthRef.current = targetWidth;
  const compactRef = React.useRef(compact);
  compactRef.current = compact;
  const trackLayerRef = React.useRef<HostMotionLayerHandle | null>(null);

  const springRef = React.useRef<Spring | null>(null);
  if (!springRef.current) {
    springRef.current = createSpring(
      desiredOpen ? 1 : 0,
      SIDEBAR_SPRING_STIFFNESS,
      SIDEBAR_SPRING_DAMPING,
      (value) => {
        const w = targetWidthRef.current;
        const clamped = Math.max(0, Math.min(1, value));
        if (!compactRef.current) {
          trackLayerRef.current?.set(computeTrackLayer(clamped, w));
        }
        const bw = desiredOpenRef.current && w > 0 ? Math.max(1, clamped * w) : clamped * w;
        syncBackdrop(bw);
        if (!desiredOpenRef.current && value <= 1e-4) {
          syncBackdrop(0);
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
    if (compact || viewport.reducedMotion) {
      spring.set(desiredOpen ? 1 : 0, true);
      syncBackdrop(desiredOpen ? targetWidth : 0);
      if (!desiredOpen) setMounted(false);
      return;
    }
    if (!mounted && !desiredOpen) {
      syncBackdrop(0);
      return;
    }
    spring.paint();
    spring.set(desiredOpen ? 1 : 0, false);
  }, [
    desiredOpen,
    targetWidth,
    mounted,
    compact,
    dark,
    enabled,
    viewport.reducedMotion,
    syncBackdrop,
  ]);

  const trigger =
    compact && sidebar ? (
      <Pressable
        ariaLabel={t('Show sidebar')}
        onActivate={() => toggle(true)}
        style={{
          // A browser lets a picture shrink to nothing in a row that is short of room.
          layout: { padding: insets(4), width: px(25), flexShrink: 0 },
          material: new SolidMaterial(transparentColor),
        }}
      >
        <KgxIcon name="panel-left" size={17} />
      </Pressable>
    ) : null;

  const sidebarBackdropProp = backdropHost
    ? systemBackdrop
      ? true
      : INACTIVE_BACKDROP
    : activeSidebar?.backdrop;
  const initialLayer = computeTrackLayer(springRef.current.value, targetWidth);
  const showingSidebar = Boolean(activeSidebar && mounted);

  const sidebarElement =
    showingSidebar && activeSidebar ? (
      <NavigationSidebar
        {...activeSidebar}
        backdrop={sidebarBackdropProp}
        width={targetWidth}
        onSelectionChange={(id) => {
          activeSidebar.onSelectionChange?.(id);
          toggle(false);
        }}
        header={
          compact ? (
            <Row>
              {activeSidebar.header}
              <Pressable ariaLabel={t('Hide sidebar')} onActivate={() => toggle(false)}>
                <Text>{t('Done')}</Text>
              </Pressable>
            </Row>
          ) : (
            activeSidebar.header
          )
        }
      />
    ) : null;

  return (
    <Row
      align="stretch"
      gapPx={0}
      onLayout={(size) => {
        if (size.width > 0) setWidth(size.width);
      }}
      style={composeStyles(
        {
          layout: {
            width: pct(100),
            minWidth: px(0),
            height: height === undefined ? pct(100) : px(height),
            overflow: 'hidden',
          },
          material: new SolidMaterial(
            showingSidebar && activeSidebar?.backdrop ? transparentColor : colors.content,
          ),
          corners: framed ? corners(theme.palette.radii.panel) : corners(17, 'superellipse', 1.4),
          border: { width: 1, style: 'solid', color: colors.windowBorder },
        },
        style,
      )}
    >
      {sidebarElement &&
        (compact ? (
          sidebarElement
        ) : (
          <Box
            ariaHidden={!desiredOpen}
            dataAttrs={{ slot: 'sidebar-layout-track' }}
            motionLayer={initialLayer}
            motionLayerRef={trackLayerRef}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                justifyContent: 'end',
                alignItems: 'stretch',
                width: px(initialLayer.width ?? targetWidth),
                height: pct(100),
                flexShrink: 0,
                minHeight: px(0),
                overflow: 'hidden',
              },
              ...(desiredOpen ? {} : { pointerEvents: 'none' }),
            }}
          >
            {sidebarElement}
          </Box>
        ))}
      <Stack
        gapPx={0}
        style={{
          layout: {
            display: compact && showingSidebar ? 'none' : 'flex',
            flexGrow: 1,
            minWidth: px(0),
            width: px(0),
            minHeight: px(0),
          },
          material: activeSidebar?.backdrop ? new SolidMaterial(colors.content) : undefined,
          ...(showingSidebar && !compact
            ? {
                border: {
                  width: 0,
                  style: 'solid',
                  color: colors.sidebarBorder,
                  sides: { left: { width: 1, color: colors.sidebarBorder } },
                },
              }
            : {}),
        }}
      >
        {toolbar ? toolbar(trigger) : trigger}
        {children}
      </Stack>
    </Row>
  );
}
