/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { insets } from '@kgx/ir';
import { Box } from '@kgx/ui';
import type { VoiceOver } from '../engine.js';

/** Within this time and distance a touch is a tap. */
const TAP = 260;
const NEAR = 10;
const TWICE = 380;
/** A flick is over before this, and goes this far. */
const FLICK = 320;
const FAR = 46;

export type Touch = 'tap' | 'twice' | 'left' | 'right' | 'up' | 'down' | 'drag';

/** What a finger did, from where it came down and went up, and how long that took. */
export function touchOf(x: number, y: number, took: number, since: number): Touch {
  const far = Math.hypot(x, y);
  if (far < NEAR && took < TAP) return since < TWICE ? 'twice' : 'tap';
  if (took > FLICK || far < FAR) return 'drag';
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}

/**
 * The whole screen as a trackpad of the reader: a finger that moves slowly hears what is below it,
 * a flick goes on, and two taps press.
 */
export function TouchLayer({ reader }: { readonly reader: VoiceOver }): React.ReactElement {
  const down = React.useRef<{ x: number; y: number; at: number } | null>(null);
  const tapped = React.useRef(-Infinity);
  const explore = (event: HostSurfacePointerEvent): void => {
    const from = down.current;
    if (!from || performance.now() - from.at < FLICK) return;
    reader.point(event.clientX, event.clientY);
  };
  const up = (event: HostSurfacePointerEvent): void => {
    const from = down.current;
    down.current = null;
    if (!from) return;
    const now = performance.now();
    const did = touchOf(
      event.clientX - from.x,
      event.clientY - from.y,
      now - from.at,
      now - tapped.current,
    );
    tapped.current = did === 'tap' ? now : -Infinity;
    if (did === 'tap') reader.point(event.clientX, event.clientY);
    else if (did === 'twice') reader.hear('press');
    else if (did === 'left') reader.hear('previous');
    else if (did === 'right') reader.hear('next');
    else if (did === 'up') reader.hear('rotor-previous');
    else if (did === 'down') reader.hear('rotor-next');
  };
  return (
    <Box
      ariaHidden
      dataKind="voiceover-touch"
      onPointerDownEvent={(event) => {
        down.current = { x: event.clientX, y: event.clientY, at: performance.now() };
        event.setPointerCapture();
      }}
      onPointerMoveEvent={explore}
      onPointerUpEvent={up}
      onPointerCancel={() => {
        down.current = null;
      }}
      style={{ layout: { position: 'absolute', inset: insets(0) } }}
    />
  );
}
