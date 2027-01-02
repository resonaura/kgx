/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMotionLayerHandle } from '@kgx/host';
import { insets, px } from '@kgx/ir';
import { WindowFrame, type DockSide, type FrameDrag, type FrameResize } from '@kgx/shell';
import {
  focusWindow,
  spaceById,
  zoomWindow,
  type ClientWindowState,
  type ModelWindow,
  type Rect,
  type Spread,
} from '@kgx/spaces';
import { Box, useKgxUi } from '@kgx/ui';
import type { WindowsPort } from '../core/ports.js';
import { phoneRegion } from '../programs/phone-mirror/geometry.js';
import { isShapedWindowApp } from '../core/bridge.js';
import { usePlacement, usePose } from '../gestures/motion.js';
import { mirrorOf } from './backstage.js';
import { useClientLook, useLiveWindow, useShell, useShellSelector } from './context.js';
import { useWindowControls } from './controls.js';
import { useLocalize } from '../locale/i18n.js';
import { useFrameMaterial } from './material.js';
import { WindowVisibleContext } from './occlusion.js';
import { windowMark } from '../voiceover/read/walk.js';

export interface DesktopWindowProps {
  readonly window: ModelWindow;
  /** The screen, whose corner is the origin of what is drawn. */
  readonly frame: Rect;
  readonly z: number;
  /** Moves it with its desktop while that comes or goes. */
  readonly layer: (handle: HostMotionLayerHandle | null) => void;
  readonly spread?: Spread;
  /** Out of the way: in another view, closing, or aside to show the desktop. */
  readonly away?: 'faded' | 'left' | 'right' | 'dock' | 'closing';
  /** Where the dock is that a minimised window flies to. */
  readonly dockSide?: DockSide;
  /** The screen that has the dock, when it is another one. */
  readonly dockFrame?: Rect;
  /** True on the mount render when restoring a previously minimised window from the Dock. */
  readonly fromDock?: boolean;
  readonly inert: boolean;
  readonly occluded?: boolean;
}

const sameSize = ({ rect: a }: ModelWindow, { rect: b }: ModelWindow): boolean =>
  a.width === b.width && a.height === b.height;

/** What the program draws. It is asked for again when its frame changes, not when it moves. */
const Content = React.memo(function Content({
  id,
  windows,
}: Pick<Partial<ClientWindowState>, 'wantsFrame' | 'fullscreen'> & {
  readonly id: number;
  readonly windows: WindowsPort;
}) {
  return <>{windows.content(id)}</>;
});

/** Raising a window changes the stack index of its neighbours, but not their frames. */
export const DesktopWindow = React.memo(function DesktopWindow({
  z,
  ...props
}: DesktopWindowProps): React.ReactElement {
  const { frame, window } = props;
  const mine = useShellSelector((state) => state.held?.window === window.id);
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(frame.x), top: px(frame.y) },
          width: px(frame.width),
          height: px(frame.height),
          zIndex: z,
          // Screens lie side by side: a window that comes or goes must not pass over another one.
          ...(mine ? {} : { overflow: 'hidden' as const }),
        },
        pointerEvents: 'none',
      }}
    >
      <FramedWindow {...props} mine={mine} />
    </Box>
  );
});

const FramedWindow = React.memo(function FramedWindow({
  window: resting,
  frame,
  layer,
  spread,
  away,
  dockSide = 'bottom',
  dockFrame = frame,
  fromDock = false,
  inert,
  occluded = false,
  mine,
}: Omit<DesktopWindowProps, 'z'> & { readonly mine: boolean }): React.ReactElement {
  const localize = useLocalize();
  const shell = useShell();
  const still = useKgxUi().viewport.reducedMotion;
  const { id } = resting;
  // While it is only moved, `mover` takes it along and nothing is rendered. A window that leaves
  // its zone has another size than at rest, and keeps it for the rest of the way.
  const drawn = React.useRef(resting);
  const window =
    useLiveWindow(id, (now) => {
      if (!now || sameSize(now, resting)) return now && resting;
      const last = drawn.current;
      return sameSize(now, last) && now.zone === last.zone && now.title === last.title ? last : now;
    }) ?? resting;
  React.useLayoutEffect(() => {
    drawn.current = window;
  }, [window]);
  const { rect } = window;
  const { windows } = shell.ports;
  const liveClient = useClientLook(id);
  const lastClientRef = React.useRef(liveClient);
  if (liveClient !== undefined) lastClientRef.current = liveClient;
  // While closing, keep the last frame metadata so `Content` stays memoized instead of blanking.
  const client = away === 'closing' ? (liveClient ?? lastClientRef.current) : liveClient;
  const focused = useShellSelector((state) => state.desktop.focused === id);
  const full = useShellSelector(
    (state) =>
      spaceById(state.desktop, state.desktop.windows[id]?.space ?? window.space)?.kind === 'full',
  );
  const materialWish = useShellSelector((state) => state.wishes.material);
  const mover = React.useRef<HostMotionLayerHandle>(null);
  const baseRef = React.useRef({ x: rect.x, y: rect.y });
  baseRef.current = { x: rect.x, y: rect.y };
  React.useLayoutEffect(() => {
    if (!mine) {
      mover.current?.set({ x: 0, y: 0 });
      return undefined;
    }
    const follow = (): void => {
      const at = shell.state().desktop.windows[id]?.rect;
      if (at) {
        mover.current?.set({ x: at.x - baseRef.current.x, y: at.y - baseRef.current.y });
      }
    };
    follow();
    const stop = shell.subscribeWindow(id, follow);
    return () => {
      stop();
      if (shell.state().held?.window !== id) mover.current?.set({ x: 0, y: 0 });
    };
  }, [mine, shell, id, rect.x, rect.y]);

  const { x: rectX, y: rectY, width: rectW, height: rectH } = rect;
  const { x: frameX, y: frameY, width: frameW, height: frameH } = frame;
  const spreadScale = spread?.scale;
  const spreadX = spread?.rect.x;
  const spreadY = spread?.rect.y;
  const { width: dockW, height: dockH } = dockFrame;
  const dockX =
    dockFrame.x -
    frameX +
    (dockSide === 'bottom'
      ? Math.min(dockW - 64, dockW * 0.68)
      : dockSide === 'left'
        ? 36
        : dockW - 36);
  const dockY =
    dockFrame.y -
    frameY +
    (dockSide === 'bottom' ? dockH - 36 : Math.min(dockH - 64, dockH * 0.68));
  const windowMotion = React.useMemo(() => {
    // All transforms count from the corner of the screen, which is where this box is.
    const about = (scale: number, x: number, y: number) => ({
      x: x - rectX * scale + frameX * scale,
      y: y - rectY * scale + frameY * scale,
      scale,
    });
    const centreX = rectX - frameX + rectW / 2;
    const centreY = rectY - frameY + rectH / 2;
    const smaller = (scale: number, x = centreX, y = centreY) =>
      about(scale, x - (rectW * scale) / 2, y - (rectH * scale) / 2);
    const place =
      spreadScale !== undefined && spreadX !== undefined && spreadY !== undefined
        ? { ...about(spreadScale, spreadX, spreadY), opacity: 1 }
        : away === 'dock'
          ? { ...smaller(still ? 1 : 0.08, dockX, dockY), opacity: 0 }
          : away === 'closing'
            ? { ...smaller(still ? 1 : 0.92), opacity: 0 }
            : away === 'faded'
              ? { ...smaller(still ? 1 : 0.94), opacity: 0 }
              : away === undefined
                ? { x: 0, y: 0, scale: 1, opacity: 1 }
                : {
                    x: away === 'left' ? -rectX + frameX - rectW + 6 : frameX + frameW - rectX - 6,
                    y: 0,
                    scale: 1,
                    opacity: still ? 0 : 1,
                  };
    return {
      initial: fromDock
        ? { ...smaller(still ? 1 : 0.08, dockX, dockY), opacity: 0 }
        : { ...smaller(still ? 1 : 0.92), opacity: 0 },
      animate: place,
    };
  }, [
    rectX,
    rectY,
    rectW,
    rectH,
    frameX,
    frameY,
    frameW,
    frameH,
    spreadScale,
    spreadX,
    spreadY,
    away,
    dockX,
    dockY,
    fromDock,
    still,
  ]);

  const pose = usePose(
    windowMotion.initial,
    windowMotion.animate,
    undefined,
    away !== 'dock' && away !== 'closing',
  );
  const held = mine;
  const grip = React.useMemo(
    () => windows.gripOf?.(id),
    [windows, id, focused, client?.wantsFrame, full],
  );
  const bare = client?.wantsFrame === false;
  const placement = usePlacement(
    rect,
    !held && !away && !spread && !(bare && window.zone === undefined),
    mine ? id : undefined,
  );
  const controls = useWindowControls(id);
  const shaped = isShapedWindowApp(window.app);
  const material = useFrameMaterial(
    shaped ? 'vibrancy' : (client?.backdropLook ?? materialWish),
    mine || focused,
    window.space,
  );
  // A Wayland surface may commit new geometry before its blur region arrives.
  // While moving without resizing, keep the region that matches the painted client.
  const regions = React.useRef({ width: rectW, height: rectH, parts: client?.backdrop });
  const keep =
    (mine || shaped) &&
    !!regions.current.parts?.length &&
    !client?.backdrop?.length &&
    regions.current.width === rectW &&
    regions.current.height === rectH;
  const fallback = React.useMemo(
    () => (shaped ? [phoneRegion(rectW, rectH)] : undefined),
    [shaped, rectW, rectH],
  );
  const backdrop = keep
    ? regions.current.parts
    : client?.backdrop?.length
      ? client.backdrop
      : fallback;
  React.useLayoutEffect(() => {
    regions.current = { width: rectW, height: rectH, parts: backdrop };
  }, [rectW, rectH, backdrop]);

  const onFocus = React.useCallback(() => {
    if (shell.state().desktop.focused !== id) shell.act((state) => focusWindow(state, id));
  }, [shell, id]);
  const onDrag = React.useCallback((drag: FrameDrag) => shell.drag(id, drag), [shell, id]);
  const onResize = React.useCallback(
    (resize: FrameResize) => shell.resize(id, resize),
    [shell, id],
  );
  const note = client?.note === true;
  const onTitleDoublePress = React.useCallback(() => {
    if (!note && !shaped) shell.act((state) => zoomWindow(state, id));
  }, [shell, id, note, shaped]);

  return (
    <Box
      id={windowMark(id)}
      motionLayer={{ x: 0 }}
      motionLayerRef={layer}
      style={{ layout: { position: 'absolute', inset: { left: px(0), top: px(0) } } }}
    >
      <Box
        dataKind="desktop-window"
        dataAttrs={{ 'data-window': String(id), 'data-app': window.app }}
        {...pose}
        inert={inert}
        style={{
          layout: { position: 'absolute', inset: { left: px(0), top: px(0) } },
          pointerEvents: inert ? 'none' : 'auto',
        }}
      >
        <Box
          {...placement}
          style={{
            layout: { position: 'absolute', inset: { left: px(-frame.x), top: px(-frame.y) } },
          }}
        >
          <WindowFrame
            title={localize(window.title)}
            rect={rect}
            mover={mover}
            active={focused}
            mirrorName={mirrorOf(id)}
            snapped={window.zone === 'fill'}
            resizable={window.resizable}
            bare={client?.wantsFrame === false}
            chromeless={shaped}
            full={full}
            inert={inert}
            occluded={occluded}
            backdrop={backdrop}
            material={material}
            grip={grip}
            onFocus={onFocus}
            onDrag={onDrag}
            onResize={onResize}
            onTitleDoublePress={onTitleDoublePress}
            onClose={controls.onClose}
            onMinimize={controls.onMinimize}
            onZoom={controls.onZoom}
            zoomMenu={controls.zoomMenu}
          >
            <WindowVisibleContext.Provider value={!occluded}>
              <Content
                id={id}
                windows={windows}
                wantsFrame={client?.wantsFrame}
                fullscreen={client?.fullscreen}
              />
            </WindowVisibleContext.Provider>
            {mine && (
              // What is inside must not take the pointer from a window in the hand.
              <Box style={{ layout: { position: 'absolute', inset: insets(0) } }} />
            )}
          </WindowFrame>
        </Box>
      </Box>
    </Box>
  );
});
