/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, SolidMaterial, type ColorValue } from '@kgx/ir';
import { Box, useKgxUi } from '@kgx/ui';
import { useClock } from '../bar/menubar.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
/** A computer that slept, or whose time was set, is this far off before the hands start anew. */
const DRIFT_MS = 250;

/** The time on the wall, as milliseconds since midnight in the time zone of the person. */
export function wallTime(now: Date): number {
  return (
    now.getHours() * HOUR +
    now.getMinutes() * MINUTE +
    now.getSeconds() * SECOND +
    now.getMilliseconds()
  );
}

/** How far a hand has turned that goes round once in `period`, in degrees. */
export const turnOf = (wall: number, period: number): number => ((wall % period) / period) * 360;

const isDocHidden = (): boolean => typeof document !== 'undefined' && Boolean(document.hidden);

const driftListeners = new Set<() => void>();
let driftEpoch = 0;
let driftBase = 0;
let driftTimer: ReturnType<typeof setInterval> | undefined;

const wallOffset = (): number => wallTime(new Date()) - performance.now();

function checkDrift(): void {
  const off = Math.abs(wallOffset() - driftBase) % (24 * HOUR);
  if (Math.min(off, 24 * HOUR - off) < DRIFT_MS) return;
  driftBase = wallOffset();
  driftEpoch += 1;
  for (const listener of driftListeners) listener();
}

function stopDriftTimer(): void {
  if (driftTimer !== undefined) {
    clearInterval(driftTimer);
    driftTimer = undefined;
  }
}

function startDriftTimer(): void {
  if (driftTimer !== undefined || driftListeners.size === 0 || isDocHidden()) return;
  driftTimer = setInterval(checkDrift, SECOND);
}

function onDriftVisibility(): void {
  if (isDocHidden()) {
    stopDriftTimer();
  } else if (driftListeners.size > 0) {
    checkDrift();
    startDriftTimer();
  }
}

function subscribeDrift(listener: () => void): () => void {
  const first = driftListeners.size === 0;
  driftListeners.add(listener);
  if (first) {
    driftBase = wallOffset();
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onDriftVisibility);
    }
    startDriftTimer();
  }
  return () => {
    driftListeners.delete(listener);
    if (driftListeners.size > 0) return;
    stopDriftTimer();
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onDriftVisibility);
    }
  };
}

const noopSub = (): (() => void) => () => undefined;
const readEpoch = (): number => driftEpoch;
const readZero = (): number => 0;

/**
 * Shared epoch counter that increments after system sleep, clock jumps, or timezone changes.
 * Runs a single shared timer only while at least one sweeping clock is mounted and visible.
 */
export function useClockEpoch(enabled = true): number {
  return React.useSyncExternalStore(
    enabled ? subscribeDrift : noopSub,
    enabled ? readEpoch : readZero,
    readZero,
  );
}

/** Everything of the length of a hand's radius: 1 is half of the dial. */
export interface ClockHand {
  readonly length: number;
  readonly width: number;
  /** How far it goes on behind the middle. */
  readonly tail?: number;
  readonly color: ColorValue;
}

export interface ClockHandsProps {
  readonly hour: ClockHand;
  readonly minute: ClockHand;
  readonly second?: ClockHand;
  /** The side of the dial in points. A small one that says so moves its hands for much less. */
  readonly size?: number;
}

function Shape({ length, width, tail = 0, color }: ClockHand) {
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: pct(50 - width * 25), top: pct(50 - length * 50) },
          width: pct(width * 50),
          height: pct((length + tail) * 50),
        },
        corners: corners(99, 'round'),
        material: new SolidMaterial(color),
      }}
    />
  );
}

/** Turns without a stop: one animation goes round for ever, and nothing is drawn anew. */
const Sweep = React.memo(function Sweep({
  period,
  hand,
}: {
  readonly period: number;
  readonly hand: ClockHand;
}) {
  const [motion] = React.useState(() => {
    const from = turnOf(wallTime(new Date()), period);
    return {
      animate: { rotate: [from, from + 360] },
      durationMs: period,
      ease: 'linear' as const,
      repeat: 'Infinity' as const,
    };
  });
  return (
    <Box
      dataKind="clock-hand"
      motion={motion}
      style={{ layout: { position: 'absolute', inset: insets(0) } }}
    >
      <Shape {...hand} />
    </Box>
  );
});

/** The part of a point that the end of a hand may jump without anyone seeing a step. */
const UNSEEN = 1 / 8;
/** How often the hands of all small dials move, together: one frame draws them all. */
const BEATS = 16;

/** Parts of a degree that a small dial shows. The slow hands stand still in between. */
const FINE = 8;

/** How often the hand of a dial this large has to move to look as if it never stood still. */
function movesPerSecond(size: number, { length }: ClockHand): number {
  return (Math.PI * size * length) / (MINUTE / SECOND) / UNSEEN;
}

class BeatChannel {
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly intervalMs: number) {}

  private readonly fire = (): void => {
    for (const each of this.listeners) each();
  };

  private stop(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private start(): void {
    if (this.timer !== undefined || this.listeners.size === 0 || isDocHidden()) return;
    this.timer = setInterval(this.fire, this.intervalMs);
  }

  private readonly onVisibility = (): void => {
    if (isDocHidden()) {
      this.stop();
    } else if (this.listeners.size > 0) {
      this.fire();
      this.start();
    }
  };

  subscribe(listener: () => void): () => void {
    const first = this.listeners.size === 0;
    this.listeners.add(listener);
    if (first) {
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', this.onVisibility);
      }
      this.start();
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size > 0) return;
      this.stop();
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', this.onVisibility);
      }
    };
  }
}

const fastBeat = new BeatChannel(SECOND / BEATS);
const slowBeat = new BeatChannel(SECOND);

const isDomElement = (value: unknown): value is HTMLElement =>
  typeof HTMLElement !== 'undefined' && value instanceof HTMLElement;

/**
 * The hands of a small dial. An animation would draw a whole screen in every frame for them.
 * On DOM, each beat mutates `transform` directly on the hand node with zero React re-renders;
 * dials without a second hand tick at 1 Hz instead of 16 Hz since minute hands move 0.1 deg/s.
 */
function Creep({
  hands,
  hasSecond,
}: {
  readonly hands: readonly (readonly [number, ClockHand])[];
  readonly hasSecond: boolean;
}) {
  const [wall, setWall] = React.useState(() => wallTime(new Date()));
  const nodes = React.useRef<readonly unknown[]>([]);
  const latestHands = React.useRef(hands);
  latestHands.current = hands;
  const lastTurns = React.useRef<number[]>([]);
  const refs = React.useMemo(
    () =>
      Array.from({ length: 3 }, (_, index) => (node: unknown) => {
        // Only the second hand moves on every beat. Keep its tiny repaint separate
        // from the glass over a clock icon in a background window.
        if (latestHands.current[index]?.[0] === MINUTE && isDomElement(node)) {
          node.style.willChange = 'transform';
        }
        const next = [...nodes.current];
        next[index] = node;
        nodes.current = next;
      }),
    [],
  );

  React.useEffect(() => {
    const channel = hasSecond ? fastBeat : slowBeat;
    return channel.subscribe(() => {
      const current = wallTime(new Date());
      const list = latestHands.current;
      let allDom = list.length > 0;
      for (let i = 0; i < list.length; i += 1) {
        if (!isDomElement(nodes.current[i])) {
          allDom = false;
          break;
        }
      }
      let changed = false;
      for (let i = 0; i < list.length; i += 1) {
        const entry = list[i];
        if (!entry) continue;
        const turn = Math.round(turnOf(current, entry[0]) * FINE) / FINE;
        if (lastTurns.current[i] !== turn) {
          changed = true;
          if (allDom) {
            lastTurns.current[i] = turn;
            const el = nodes.current[i];
            if (isDomElement(el)) el.style.transform = `rotate(${turn}deg)`;
          }
        }
      }
      if (!allDom && changed) setWall(current);
    });
  }, [hasSecond]);

  const liveWall = wallTime(new Date());
  return hands.map(([period, hand], index) => {
    const turn =
      Math.round(turnOf(isDomElement(nodes.current[index]) ? liveWall : wall, period) * FINE) /
      FINE;
    lastTurns.current[index] = turn;
    return <Placed key={period} turn={turn} hand={hand} boxRef={refs[index]} />;
  });
}

const Placed = React.memo(function Placed({
  turn,
  hand,
  boxRef,
}: {
  readonly turn: number;
  readonly hand: ClockHand;
  readonly boxRef?: (node: unknown) => void;
}) {
  return (
    <Box
      boxRef={boxRef}
      dataKind="clock-hand"
      style={{
        layout: { position: 'absolute', inset: insets(0) },
        transform: { rotateDeg: turn },
      }}
    >
      <Shape {...hand} />
    </Box>
  );
});

/** For people who want no movement: the hands take their place once a second. */
function Steps({ hands }: { readonly hands: readonly (readonly [number, ClockHand])[] }) {
  const wall = wallTime(useClock(true));
  return hands.map(([period, hand]) => (
    <Placed key={period} turn={turnOf(Math.floor(wall / SECOND) * SECOND, period)} hand={hand} />
  ));
}

function SweepingHands({ hands }: { readonly hands: readonly (readonly [number, ClockHand])[] }) {
  const run = useClockEpoch(true);
  return hands.map(([period, hand]) => (
    <Sweep key={`${run} ${period}`} period={period} hand={hand} />
  ));
}

/** The hands of a clock that shows the time now. They fill the square they are in. */
export const ClockHands = React.memo(function ClockHands({
  hour,
  minute,
  second,
  size,
}: ClockHandsProps): React.ReactElement {
  const still = useKgxUi().viewport.reducedMotion;
  const hands: readonly (readonly [number, ClockHand])[] = [
    [12 * HOUR, hour],
    [HOUR, minute],
    ...(second ? [[MINUTE, second] as const] : []),
  ];
  const small = size !== undefined && movesPerSecond(size, second ?? minute) <= BEATS * 1.5;
  return (
    <Box ariaHidden style={{ layout: { position: 'absolute', inset: insets(0) } }}>
      {still ? (
        <Steps hands={hands} />
      ) : small ? (
        <Creep hands={hands} hasSecond={second !== undefined} />
      ) : (
        <SweepingHands hands={hands} />
      )}
    </Box>
  );
});
