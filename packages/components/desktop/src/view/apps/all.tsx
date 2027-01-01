/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import type { Screen } from '@kgx/spaces';
import { Box } from '@kgx/ui';
import { useLaunchpadLayer } from '../../gestures/motion.js';
import { travelOf } from '../../gestures/travel.js';
import { useShell, useShellSelector } from '../context.js';
import { ScreenLaunchpad } from '../launchpad.js';
import { AppsPanel } from './index.js';

/** How much larger the panel is where it comes from: it is small, so it comes from nearer. */
const FAR = 1.32;
const GONE_MS = 420;
/** Brief click-guard while Launchpad / Apps animates open so trailing clicks cannot launch an app. */
const SETTLE_MS = 260;
/** The start of the session has gone by then. */
const READY_MS = 4000;

interface AllProps {
  readonly screen: Screen;
  readonly open: boolean;
}

/** All programs of the computer, in the view that the person likes. */
export function AllPrograms(props: AllProps): React.ReactElement {
  const view = useShellSelector((state) => state.wishes.desk.appsView);
  return view === 'apps' ? <Panel {...props} /> : <Whole {...props} />;
}

/** Over everything while the fingers, or what they have let go, still move it: nothing is pressed. */
function Shield(): React.ReactElement {
  return (
    <Box
      ariaHidden
      dataKind="apps-shield"
      stopPropagation
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 9000 },
        pointerEvents: 'auto',
      }}
    />
  );
}

/** Whether a gesture leads it now. */
function useLed(): boolean {
  const travel = travelOf(useShell());
  return React.useSyncExternalStore(travel.subscribe, travel.panel, travel.panel) === 'launchpad';
}

/** True during the brief transition window right after `open` flips true, preventing false clicks. */
function useSettling(open: boolean): boolean {
  const prevRef = React.useRef(open);
  const [settling, setSettling] = React.useState(false);
  if (open && !prevRef.current && !settling) {
    setSettling(true);
  }
  prevRef.current = open;
  React.useEffect(() => {
    if (!open) {
      setSettling(false);
      return undefined;
    }
    setSettling(true);
    const timer = setTimeout(() => setSettling(false), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [open]);
  return open && settling;
}

function Whole({ screen: { frame }, open }: AllProps): React.ReactElement {
  const led = useLed();
  const settling = useSettling(open);
  const interactive = open && !led && !settling;
  return (
    <Box
      {...useLaunchpadLayer(open)}
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 5500 },
        pointerEvents: open || led ? 'auto' : 'none',
      }}
    >
      <ScreenLaunchpad
        controlled
        open={open}
        width={frame.width}
        height={frame.height}
        bottom={0}
      />
      {(led || settling || !open) && !interactive && (open || led) && <Shield />}
    </Box>
  );
}

/**
 * Drawing all programs takes longer than one step of their way in, so it is done beforehand, when
 * nothing else happens, and they stay.
 */
function useThere(open: boolean): boolean {
  const [there, setThere] = React.useState(open);
  if (open && !there) setThere(true);
  React.useEffect(() => {
    if (there) return undefined;
    const timer = setTimeout(() => React.startTransition(() => setThere(true)), READY_MS);
    return () => clearTimeout(timer);
  }, [there]);
  return open || there;
}

/** Whether it is closed, and its way out is over. */
function useGone(open: boolean): boolean {
  const [gone, setGone] = React.useState(!open);
  if (open && gone) setGone(false);
  React.useEffect(() => {
    if (open) return undefined;
    const timer = setTimeout(() => setGone(true), GONE_MS);
    return () => clearTimeout(timer);
  }, [open]);
  return !open && gone;
}

/** Under the dock, which stays as the menu bar does. */
function Panel({ screen: { frame, insets: taken }, open }: AllProps): React.ReactElement {
  const led = useLed();
  const settling = useSettling(open);
  const shown = open || led;
  const there = useThere(shown);
  const gone = useGone(shown);
  return (
    <Box
      {...useLaunchpadLayer(open, FAR)}
      style={{
        layout: {
          position: 'absolute',
          // It costs nothing then, and the pointer does not find it.
          display: gone ? 'none' : 'block',
          inset: { left: px(0), top: px(0) },
          width: px(frame.width),
          height: px(frame.height),
          zIndex: 4900,
        },
        pointerEvents: open || led ? 'auto' : 'none',
      }}
    >
      {there && (
        <AppsPanel
          open={open}
          width={frame.width}
          height={frame.height}
          top={taken.top}
          bottom={taken.bottom}
        />
      )}
      {!gone && (led || settling || !open) && <Shield />}
    </Box>
  );
}
